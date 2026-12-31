import { DIRECT_CONTACT_ENABLED } from "@/lib/direct-contact/flow"
import { NextRequest, NextResponse } from "next/server"
import type { SupabaseClient } from "@supabase/supabase-js"
import { requireSignaturaTenant, getSignaturaBearer } from "@/lib/signatura/tenant-auth"
import { getSignaturaDocument } from "@/lib/signatura/client"
import { signaturaEnvironment } from "@/lib/signatura/availability"
import { notifyDirectReady } from "@/lib/direct-contact/notify-ready"
import { notifyLeadOnce } from "@/lib/lead-notifications"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } })
}

// Propagate ONLY provider-verified biometric identity to interested rental matches.
// This is global: it applies to every authenticated tenant email and every active lead.
async function presentVerifiedTenant(db: SupabaseClient, email: string, verifiedAt: string) {
  const { data: leads, error: leadError } = await db.from("lead_intake")
    .select("id").eq("role", "tenant").eq("intent", "tenant_search")
    .ilike("email", email)
  if (leadError) throw leadError
  const ids = (leads || []).map((lead) => lead.id as string)
  if (!ids.length) return
  const matchQuery = db.from("lead_matches")
    .select("id,tenant_lead_id,owner_lead_id,tenant_verified_at")
    .in("tenant_lead_id", ids)
    .in("status", ["new", "reviewed", "contacted"])
  const {data:matches,error:matchesError}=await (DIRECT_CONTACT_ENABLED ? matchQuery : matchQuery.not("tenant_interest_at","is",null))
  if (matchesError) throw matchesError
  for (const match of matches || []) {
    if (!match.tenant_verified_at) {
      const { error: updateError } = await db.from("lead_matches")
        .update({ tenant_verified_at: verifiedAt })
        .eq("id", match.id).eq("tenant_lead_id", match.tenant_lead_id)
        .is("tenant_verified_at", null)
      if (updateError) throw updateError
    }
    if (DIRECT_CONTACT_ENABLED) {
      try { await notifyDirectReady(db,{matchId:match.id}) } catch { console.error("direct_ready_check_failed",match.id) }
      continue
    }
    try {
      await notifyLeadOnce({
        eventKey: "signatura_tenant_verified:owner:" + match.id,
        eventType: "tenant_verification_submitted",
        leadId: match.owner_lead_id,
        entityType: "match", entityId: match.id,
        title: "VERLO · Tenés un candidato validado",
        body: DIRECT_CONTACT_ENABLED ? "Un inquilino compatible validó su identidad. Entrá a Mi VERLO para ver el estado del contacto por WhatsApp." : "Un inquilino manifestó interés y validó su identidad con Signatura. Entrá a Mi VERLO para responder.",
        url: "https://verlo.lat/mi-verlo",
      })
    } catch (error) {
      // The match stays verified. The idempotent notification event can be recovered.
      console.error("Signatura owner notification failed for match", match.id, error)
    }
  }
}

export async function POST(request: NextRequest) {
  if (!signaturaEnvironment()) {
    return reply({ ok: false }, 404)
  }
  const token = getSignaturaBearer(request)
  const tenant = token ? await requireSignaturaTenant(token) : null
  if (!tenant) return reply({ ok: false }, 403)
  const { user, db } = tenant

  const { data: binding, error } = await db.from("signatura_tenant_identity_bindings")
    .select("signatura_document_id,signatura_signature_id,verification_status")
    .eq("tenant_user_id", user.id).maybeSingle()
  if (error) return reply({ ok: false }, 503)
  if (!binding?.signatura_document_id || !binding?.signatura_signature_id) {
    return reply({ ok: true, status: "not_started" })
  }
  if (binding.verification_status === "verified") {
    try {
      await presentVerifiedTenant(db, user.email!.trim().toLowerCase(), new Date().toISOString())
    } catch (error) {
      console.error("Signatura verified match sync failed", error)
      return reply({ ok: false, error: "match_sync_failed" }, 503)
    }
    return reply({ ok: true, status: "verified" })
  }

  // A provider webhook alone never proves identity. It must already have
  // arrived through the independently HMAC-verified and durable inbox.
  const { data: event, error: eventError } = await db
    .from("signatura_webhook_events").select("id")
    .eq("document_id", binding.signatura_document_id)
    .eq("signature_id", binding.signatura_signature_id)
    .eq("notification_action", "DS").limit(1).maybeSingle()
  if (eventError) return reply({ ok: false }, 503)
  if (!event) return reply({ ok: true, status: "pending" })

  try {
    const document = await getSignaturaDocument(binding.signatura_document_id)
    if (document.id !== binding.signatura_document_id || document.status !== "CO") {
      return reply({ ok: true, status: "pending" })
    }
    const signature = document.signatures?.find((s) => s.id === binding.signatura_signature_id)
    if (!signature || signature.status !== "CO") return reply({ ok: true, status: "pending" })

    // Signatura's documented response includes validations.BI.validated.
    // Never infer biometric approval from a PDF, status alone, or photo URLs.
    const rawSignature = signature as typeof signature & {
      validations?: { BI?: { validated?: boolean } }
    }
    if (rawSignature.validations?.BI?.validated !== true) {
      return reply({ ok: true, status: "pending", document_signed: true,
        biometric_verification: "unconfirmed" })
    }

    const now = new Date().toISOString()
    const { data: updated, error: updateError } = await db
      .from("signatura_tenant_identity_bindings")
      .update({ verification_status: "verified", verified_at: now, updated_at: now })
      .eq("tenant_user_id", user.id)
      .eq("signatura_document_id", binding.signatura_document_id)
      .eq("signatura_signature_id", binding.signatura_signature_id)
      .eq("verification_status", "pending")
      .select("verification_status").maybeSingle()
    if (updateError) return reply({ ok: false }, 503)
    if (updated) {
      try {
        await presentVerifiedTenant(db, user.email!.trim().toLowerCase(), now)
      } catch (error) {
        console.error("Signatura verified match sync failed", error)
        return reply({ ok: false, error: "match_sync_failed" }, 503)
      }
      return reply({ ok: true, status: "verified" })
    }

    // Idempotency: another request may have completed the same transition.
    const { data: latest, error: latestError } = await db
      .from("signatura_tenant_identity_bindings")
      .select("verification_status").eq("tenant_user_id", user.id).maybeSingle()
    if (latestError) return reply({ ok: false }, 503)
    return reply({ ok: true, status: latest?.verification_status === "verified"
      ? "verified" : "pending" })
  } catch {
    // Do not leak provider response bodies, photo URLs or ID numbers.
    return reply({ ok: false, error: "provider_unavailable" }, 502)
  }
}
