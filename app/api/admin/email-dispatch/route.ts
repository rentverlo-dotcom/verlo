import { createClient } from "@supabase/supabase-js"
import { NextRequest, NextResponse, after } from "next/server"
import { recordOperationalIncident } from "@/lib/monitoring/operational-incidents"
import { supabaseAdmin } from "@/lib/supabase/admin"
import { renderVerloEmail, VERLO_EMAIL_EVENT_TYPES, type VerloEmailArea, type VerloEmailRole } from "@/lib/notifications/verlo-email-templates"
import { sendWithZeptoMail } from "@/lib/notifications/zeptomail"
import { isDigestEmail } from "@/lib/notifications/verlo-email-priority"
import { canSendMatchEmail, matchUnsubscribeUrl } from "@/lib/notifications/match-email-preferences"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

type QueueItem = {
  id: string
  event_key: string
  event_type: string
  area: VerloEmailArea
  recipient_email: string
  recipient_role: VerloEmailRole
  status: "pending" | "failed" | "processing"
  attempts: number
  destination_url: string | null
  notification_title: string | null
  notification_body: string | null
}

const json = (status: number, data: Record<string, unknown>) => {
  if (status >= 500) after(() => recordOperationalIncident("email_dispatch_failure"))
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })
}

function authenticated(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  return !!secret && req.headers.get("authorization") === `Bearer ${secret}`
}

/** This route is deliberately NOT added to vercel.json crons. */
async function handle(request: NextRequest, requestedLive: boolean) {
  if (!authenticated(request)) return json(401, { ok: false, error: "Unauthorized" })

  // Fail closed: even with a key, no emails can leave unless both switches
  // are intentionally enabled after Zoho sender verification and cutover.
  const live = requestedLive
    && process.env.VERCEL_ENV === "production"
    && process.env.VERLO_EMAIL_DISPATCH_ENABLED === "true"
    && process.env.VERLO_ZEPTO_EMAIL_LIVE === "true"
    && process.env.VERLO_EMAIL_CUTOVER_APPROVED === "true"

  if (!live) {
    // No claims, writes, retries, enqueues, or external email calls in dry-run.
    const { data, error } = await supabaseAdmin
      .from("verlo_email_outbox")
      .select("id,area,event_type,recipient_role,status,attempts")
      .in("status", ["pending", "failed", "unknown", "processing"])
      .order("created_at", { ascending: true })
      .limit(20)
    if (error) return json(503, {
      ok: false, dry_run: true,
      error: "Email outbox unavailable. SQL migration may be pending.",
    })
    return json(200, {
      ok: true, dry_run: true, live_enabled: false, queued: data?.length || 0,
      // Never leak customer addresses in diagnostic output.
      events: (data || []).map(item => ({
        id: item.id, area: item.area, event_type: item.event_type,
        recipient_role: item.recipient_role, status: item.status, attempts: item.attempts,
      })),
    })
  }

  // After eventual cutover: only new, intentionally enqueued records.
  // Zero backfill, no automatic triggers in this change.
  const { data, error: claimError } = await supabaseAdmin.rpc("verlo_email_claim", { p_limit: 10 })
  if (claimError) return json(503, { ok: false, error: "Cannot claim email outbox" })

  const results: Array<{ id: string; status: string }> = []
  for (const item of (data || []) as QueueItem[]) {
    let state: "accepted" | "failed" | "unknown" | "cancelled" = "unknown"
    let providerId: string | null = null
    let reason: string | null = null

    try {
      const supported = VERLO_EMAIL_EVENT_TYPES[item.area] as readonly string[] | undefined
      if (item.event_type === "reactivation_match") {
        // CPaaS terms prohibit bulk/re-engagement campaigns. Use a compliant
        // campaign provider for the historical batch; do not mix with transactional IPs.
        state = "cancelled"
        reason = "campaign_provider_required"
      } else if (!supported?.includes(item.event_type) ||
        !["tenant", "owner", "guarantor"].includes(item.recipient_role)) {
        state = "cancelled"
        reason = "Unsupported area/role/event type"
      } else if (isDigestEmail(item.area, item.event_type) && !(await canSendMatchEmail(item.recipient_email))) {
        state = "cancelled"
        reason = "recipient_unsubscribed"
      } else {
        const rendered = renderVerloEmail({
          area: item.area, role: item.recipient_role, type: item.event_type,
          url: item.destination_url || undefined,
          title: item.notification_title || undefined,
          body: item.notification_body || undefined,
        })
        const unsubscribe = isDigestEmail(item.area, item.event_type)
          ? matchUnsubscribeUrl(item.recipient_email)
          : null
        const footer = unsubscribe
          ? '<p style="margin:22px 0 0;font-size:12px;color:#777">Recibís este correo porque tenés coincidencias en VERLO. Agregá notificaciones@verlo.lat a tus contactos para no perderte nuestras novedades.</p><p style="font-size:12px"><a href="' + unsubscribe + '" style="color:#555;text-decoration:underline">Dejar de recibir avisos de coincidencias</a></p>'
          : ""
        const result = await sendWithZeptoMail({
          to: item.recipient_email, subject: rendered.subject,
          html: unsubscribe ? rendered.html.replace("</body>", footer + "</body>") : rendered.html,
          text: unsubscribe ? rendered.text + "\n\nDejar de recibir avisos de coincidencias: " + unsubscribe : rendered.text,
          eventKey: item.event_key,
        })
        providerId = result.providerId
        if (result.accepted) state = "accepted"
        else if (result.reason === "invalid_recipient" || result.reason === "provider_rejected") {
          state = "cancelled"
          reason = result.reason
        } else if (result.reason === "retryable_http" && result.status === 429) {
          state = "failed"
          reason = result.reason
        } else {
          // 5xx/timeout/network failure may happen after acceptance:
          // quarantine instead of an unsafe replay.
          state = "unknown"
          reason = result.reason || "Uncertain outcome"
        }
      }
    } catch (error) {
      state = "unknown"
      reason = error instanceof Error ? error.message : "Unexpected send error"
    }

    const { data: finished, error: finishError } = await supabaseAdmin.rpc(
      "verlo_email_finish", {
        p_id: item.id, p_status: state, p_provider_id: providerId,
        p_error: reason,
      },
    )
    if (finishError || finished !== true) {
      // Do not silently re-send a potentially accepted email.
      return json(503, {
        ok: false, error: "Unable to finalize claimed email",
        processed: results.length,
      })
    }
    results.push({ id: item.id, status: state })
  }

  return json(200, {
    ok: true, dry_run: false, processed: results.length,
    accepted_by_provider: results.filter(r => r.status === "accepted").length,
    uncertain_or_blocked: results.filter(r => r.status !== "accepted").length,
    // Provider acceptance != recipient inbox delivery.
    results,
  })
}


const TEST_EVENT_KEY = "release:zeptomail:api-inbox-check:20261130"
const TEST_RECIPIENT = "hola@verlo.lat"

/**
 * One-shot production API smoke. Independent of customer dispatch switches.
 * Requires a real admin Supabase Auth session, always sends to VERLO's inbox,
 * reserves a unique outbox key before contacting provider, and never retries.
 */
async function sendOneShotAdminTest(req: NextRequest, kind: "transport" | "reactivation" = "transport") {
  if (process.env.VERCEL_ENV !== "production" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "main" ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://bmgrpcqrdvwculrisasi.supabase.co") {
    return json(404, { ok: false, error: "Not available" })
  }
  const bearer = req.headers.get("authorization") || ""
  if (!bearer.startsWith("Bearer ")) return json(401, { ok: false, error: "Unauthorized" })
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!url || !anonKey) return json(503, { ok: false, error: "Auth unavailable" })
  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await auth.auth.getUser(bearer.slice(7).trim())
  const adminEmail = (data?.user?.email || "").toLowerCase()
  if (error || !data?.user) return json(401, { ok: false, error: "Unauthorized" })
  if (!["juanoddone29@gmail.com", "juanmanueloddone74@gmail.com"].includes(adminEmail)) {
    return json(403, { ok: false, error: "Forbidden" })
  }
  if (!process.env.ZOHO_CPAAS_EMAIL_API_KEY) {
    return json(503, { ok: false, error: "ZeptoMail API not configured" })
  }
  const eventKey = kind === "reactivation" ? "release:zeptomail:reactivation-optout-test:20261130" : TEST_EVENT_KEY
  const { data: reserved, error: reserveError } = await supabaseAdmin
    .from("verlo_email_outbox")
    .insert({
      event_key: eventKey, area: "tradicionales",
      event_type: kind === "reactivation" ? "reactivation_match" : "match_digest_tenant", recipient_email: TEST_RECIPIENT,
      recipient_role: "tenant", status: "processing",
    })
    .select("id")
    .single()
  if (reserveError?.code === "23505") {
    return json(409, { ok: false, error: "One-time test already attempted. Check inbox and dashboard." })
  }
  if (reserveError || !reserved) {
    return json(503, { ok: false, error: "Unable to reserve one-time test" })
  }
  const template = kind === "reactivation"
    ? renderVerloEmail({ area: "tradicionales", role: "tenant", type: "reactivation_match", url: "https://verlo.lat/" })
    : null
  const unsubscribe = template ? matchUnsubscribeUrl(TEST_RECIPIENT) : null
  const footer = unsubscribe
    ? '<p style="font-size:12px"><a href="' + unsubscribe + '">Dejar de recibir avisos de coincidencias</a></p>'
    : ""
  const sent = await sendWithZeptoMail({
    to: TEST_RECIPIENT,
    subject: template ? "[PRUEBA] " + template.subject : "VERLO | Prueba real de envío por API",
    html: template
      ? template.html.replace("VER MIS COINCIDENCIAS", "VER VERLO (PRUEBA)").replace("<h1 ", '<p style="background:#fff4dd;padding:12px;border-radius:8px;margin:0 0 12px">Este es un correo de prueba administrativa. Esta cuenta no tiene coincidencias asociadas.</p><h1 ').replace("</body>", footer + "</body>")
      : "<p>El sistema VERLO envió este mensaje mediante la API de ZeptoMail.</p><p>Este correo es una prueba administrativa, sin notificaciones a usuarios.</p>",
    text: template
      ? "PRUEBA ADMINISTRATIVA: esta cuenta no tiene coincidencias asociadas.\n\n" + template.text + "\n\nDejar de recibir avisos de coincidencias: " + unsubscribe
      : "El sistema VERLO envió este mensaje mediante la API de ZeptoMail. Este correo es una prueba administrativa, sin notificaciones a usuarios.",
    eventKey,
  }, { enabled: true })
  const status = sent.accepted ? "accepted" : "unknown"
  const { error: writeError } = await supabaseAdmin
    .from("verlo_email_outbox")
    .update({
      status,
      attempts: 1,
      provider: "zeptomail",
      provider_id: sent.providerId,
      accepted_at: sent.accepted ? new Date().toISOString() : null,
      last_error: sent.accepted ? null : (sent.reason || "unconfirmed"),
      updated_at: new Date().toISOString(),
    })
    .eq("id", reserved.id)
    .eq("status", "processing")
  if (writeError) return json(503, { ok: false, error: "Provider response recorded incompletely; do not retry", accepted_by_provider: sent.accepted })
  return json(sent.accepted ? 200 : 502, {
    ok: sent.accepted,
    accepted_by_provider: sent.accepted,
    delivered_to_inbox: false,
    recipient: TEST_RECIPIENT,
    provider_status: sent.status,
    reason: sent.accepted ? null : sent.reason,
    no_other_recipients: true,
  })
}

export async function GET(req: NextRequest) { return handle(req, false) }
export async function POST(req: NextRequest) {
  // Dedicated exact test switch; the usual dispatch endpoint is unchanged.
  const mode = req.headers.get("x-verlo-admin-test")
  if (mode === "one-shot-zeptomail-20261130") return sendOneShotAdminTest(req)
  if (mode === "one-shot-reactivation-optout-20261130") return sendOneShotAdminTest(req, "reactivation")
  return handle(req, true)
}
