import { scheduleWhatsApp } from "@/lib/notifications/whatsapp-dispatch"
import { after } from "next/server"
import { supabaseAdmin } from "@/lib/supabase/admin"
import { sendPushToLead } from "@/lib/push"
import { enqueueVerloEmailSafely } from "@/lib/notifications/verlo-email-outbox"
import {
  renderVerloEmail,
  VERLO_EMAIL_EVENT_TYPES,
  type VerloEmailRole,
} from "@/lib/notifications/verlo-email-templates"

/**
 * A specific committed Caucion database transition is the ONLY source for
 * these messages. The existing DB trigger writes its stable event key and
 * creates recipient-specific push deliveries in the same transaction.
 * This routine never changes an application, payment, quote, or policy.
 */
type SourceTable =
  | "caucion_applications"
  | "caucion_quotes"
  | "caucion_contract_reviews"
  | "caucion_policies"

type DispatchInput = { table: SourceTable; id: string; status: string }
const sourcePrefix: Record<SourceTable, string> = {
  caucion_applications: "application",
  caucion_quotes: "quote",
  caucion_contract_reviews: "review",
  caucion_policies: "policy",
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const CUTOFF = Date.parse("2026-11-03T12:00:00Z")
type Delivery = {
  id: string
  recipient_lead_id: string
  recipient_role: "owner" | "tenant"
}

/**
 * Call once after a successfully committed status transition. Email is
 * enqueued immediately and dispatched through the operational ZeptoMail
 * sender; push is delivered after the HTTP response. Both are idempotent.
 * No historical scan, no cross-application recipients, no business rollback.
 */
export async function dispatchPowerMarketNotifications(input: DispatchInput): Promise<void> {
  if (!UUID.test(input.id)) return
  try {
    const type = sourcePrefix[input.table] + "_" + input.status
    const key = "push:" + input.table + ":" + input.id + ":" + type + ":" + input.status
    const { data: event, error: eventError } = await supabaseAdmin
      .from("caucion_events")
      .select("id,event_key,event_type,application_id,created_at")
      .eq("event_key", key)
      .maybeSingle()
    if (eventError || !event) {
      console.error("Caucion notification event missing", { type })
      return
    }
    if (!(VERLO_EMAIL_EVENT_TYPES.powermarket as readonly string[]).includes(event.event_type)) return

    const { data: application, error: appError } = await supabaseAdmin
      .from("caucion_applications")
      .select("tenant_lead_id,submitted_at")
      .eq("id", event.application_id)
      .maybeSingle()
    if (appError || !application?.tenant_lead_id ||
        !application.submitted_at ||
        Date.parse(application.submitted_at) < CUTOFF) return

    // Global fan-out: every matched owner, even before accepting the tenant.
    // Owner IDs are derived server-side from authorized matching records.
    // Each (event, owner) is uniquely stored and is safe to replay.
    if (input.table === "caucion_applications" && event.event_type === "application_prequalified") {
      const { data: matchedOwners, error: ownersError } = await supabaseAdmin
        .from("lead_matches")
        .select("owner_lead_id")
        .eq("tenant_lead_id", application.tenant_lead_id)
        .neq("status", "discarded")
        .gte("score", 80)
      if (ownersError) throw ownersError
      const ownerIds = [...new Set((matchedOwners || []).map(row => row.owner_lead_id).filter(Boolean))]
      if (ownerIds.length) {
        const { error: insertError } = await supabaseAdmin.from("caucion_push_deliveries")
          .upsert(ownerIds.map(ownerId => ({
            event_id: event.id, recipient_lead_id: ownerId,
            recipient_role: "owner" as const, status: "pending" as const,
          })), { onConflict: "event_id,recipient_lead_id", ignoreDuplicates: true })
        if (insertError) throw insertError
      }
    }

    const { data: rows, error: rowsError } = await supabaseAdmin
      .from("caucion_push_deliveries")
      .select("id,recipient_lead_id,recipient_role")
      .eq("event_id", event.id)
    if (rowsError || !rows?.length) {
      console.error("Caucion notification recipients missing", { type })
      return
    }
    // Trust only the trigger-created recipients, which already checks the
    // application and tenant/owner contractual relationship.
    const deliveries = (rows as Delivery[]).filter(row =>
      row.recipient_role === "tenant" || (row.recipient_role === "owner" &&
        (!event.event_type.startsWith("application_") || event.event_type === "application_prequalified"))
    )
    const ids = [...new Set(deliveries.map(d => d.recipient_lead_id))]
    const { data: leads, error: leadsError } = await supabaseAdmin
      .from("lead_intake")
      .select("id,email")
      .in("id", ids)
    if (leadsError) throw leadsError
    const emails = new Map((leads || []).map(lead => [
      lead.id,
      typeof lead.email === "string" ? lead.email.trim() : "",
    ]))

    // Queue authenticated, deduplicated operational mail in the original
    // request context; the existing outbox immediately dispatches via ZeptoMail.
    for (const d of deliveries) {
      const email = emails.get(d.recipient_lead_id)
      if (!email) continue
      // Existing confirmed-payment email capture uses this exact event key.
      const uniqueMailKey = d.recipient_role === "owner"
        ? "powermarket:" + event.event_key + ":owner:" + d.recipient_lead_id
        : event.event_type === "policy_payment_confirmed"
          ? "powermarket:policy_payment_confirmed:" + input.id + ":tenant"
          : "powermarket:" + event.event_key + ":tenant"
      await scheduleWhatsApp({ area: "powermarket", eventType: event.event_type,
        eventKey: uniqueMailKey, recipientEmail: email, recipientRole: d.recipient_role, occurredAt: event.created_at })
      await enqueueVerloEmailSafely({
        area: "powermarket",
        eventType: event.event_type,
        eventKey: uniqueMailKey,
        recipientEmail: email,
        recipientRole: d.recipient_role,
        url: "/mi-verlo",
      })
    }

    // Push is a separate durable delivery. One failed device or channel must
    // never invalidate a valid change of state or a queued email.
    after(async () => {
      if (process.env.POWERMARKET_PUSH_ENABLED !== "true" ||
          process.env.POWERMARKET_PUSH_LIVE_ENABLED !== "true") {
        console.error("Caucion push delivery disabled in production configuration")
        return
      }
      for (const d of deliveries) {
        const { data: claimed, error: claimError } = await supabaseAdmin
          .from("caucion_push_deliveries")
          .update({ status: "processing", updated_at: new Date().toISOString() })
          .eq("id", d.id)
          .in("status", ["pending", "failed"])
          .select("id")
          .maybeSingle()
        if (claimError || !claimed) continue
        let status: "sent" | "failed" | "unavailable" = "failed"
        let sent = 0
        let failed = 0
        let lastError: string | null = null
        try {
          const message = renderVerloEmail({
            area: "powermarket",
            role: d.recipient_role as VerloEmailRole,
            type: event.event_type,
            url: "/mi-verlo",
          })
          const body = message.text.split("\n\n")[1] || "Hay novedades sobre tu caución. Revisá Mi VERLO."
          const result = await sendPushToLead(d.recipient_lead_id, {
            title: message.subject,
            body,
            url: "/mi-verlo",
          })
          sent = result.sent
          failed = result.failed
          status = sent > 0 ? "sent" : failed > 0 ? "failed" : "unavailable"
          if (failed > 0) lastError = "One or more device deliveries failed"
        } catch (error) {
          lastError = error instanceof Error ? error.message.slice(0, 200) : "Push unavailable"
        }
        const { error: saveError } = await supabaseAdmin
          .from("caucion_push_deliveries")
          .update({ status, sent_devices: sent, failed_devices: failed,
            last_error: lastError, updated_at: new Date().toISOString() })
          .eq("id", d.id)
          .eq("status", "processing")
        if (saveError) console.error("Caucion push receipt update failed", { type })
      }
    })
  } catch (error) {
    // Retry queues remain durable. Never roll back a business mutation here.
    console.error("Caucion immediate notification failed", {
      type: input.status,
      reason: error instanceof Error ? error.name : "unknown",
    })
  }
}
