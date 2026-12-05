import { createHash } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { enqueueVerloEmail } from "@/lib/notifications/verlo-email-outbox"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const reply = (value: object, status = 200) => NextResponse.json(value, {
  status, headers: { "Cache-Control": "no-store" },
})

/**
 * The invitation is verified before any access link is generated.
 * Production authentication links are sent through VERLO's transactional email,
 * never returned to the caller or sent via the Supabase default mailer.
 */
export async function POST(req: NextRequest) {
  const qa = process.env.VERCEL_ENV === "preview" &&
    process.env.VERCEL_GIT_COMMIT_REF === "feature/signatura-qa-integration" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === "https://anptswspguyotnasoacq.supabase.co"
  const prod = process.env.VERCEL_ENV === "production" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === "https://bmgrpcqrdvwculrisasi.supabase.co" &&
    process.env.VERLO_GUARANTOR_INVITES_LIVE === "true"
  if (!qa && !prod) return reply({ ok: false, error: "Unavailable" }, 404)

  const body = await req.json().catch(() => null)
  const invitation = String(body?.invitation || "")
  const email = String(body?.email || "").trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(invitation) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return reply({ ok: false, error: "Invitación inválida" }, 400)

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return reply({ ok: false, error: "Unavailable" }, 503)
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const digest = createHash("sha256").update(invitation).digest("hex")
  const { data: g, error } = await db.from("contract_guarantors")
    .select("id,status,invitation_expires_at,email")
    .eq("invitation_token_hash", digest).maybeSingle()
  if (error || !g || g.email.toLowerCase() !== email || !g.invitation_expires_at ||
    Date.parse(g.invitation_expires_at) < Date.now() ||
    !["invited", "accepted"].includes(g.status))
    return reply({ ok: false, error: "Invitación no disponible o vencida" }, 404)

  if (process.env.VERLO_GUARANTOR_AUTH_MAIL_READY !== "true")
    return reply({ ok: false, error: "El correo de acceso del garante todavía no está habilitado desde VERLO" }, 503)
  if (qa) return reply({ ok: true, action: "request_account_email_link" })

  if (process.env.VERLO_EMAIL_QUEUE_CAPTURE_ENABLED !== "true" ||
    process.env.VERLO_EMAIL_CUTOVER_APPROVED !== "true" ||
    process.env.VERLO_EMAIL_DISPATCH_ENABLED !== "true" ||
    process.env.VERLO_ZEPTO_EMAIL_LIVE !== "true")
    return reply({ ok: false, error: "Servicio de correo no disponible" }, 503)

  // Prevent repeat clicks from consuming fresh one-time Auth tokens.
  const eventKey = "guarantor_auth_link:" + g.id + ":" + Math.floor(Date.now() / 600000)
  const { data: previous, error: previousError } = await db.from("verlo_email_outbox")
    .select("status").eq("event_key", eventKey).maybeSingle()
  if (previousError) return reply({ ok: false, error: "No pudimos revisar el envío" }, 503)
  if (previous) return reply({ ok: true, queued: true, alreadyRequested: true })

  const { data: link, error: authError } = await db.auth.admin.generateLink({
    type: "magiclink", email, options: { redirectTo: "https://verlo.lat/mi-verlo" },
  })
  const tokenHash = link?.properties?.hashed_token
  if (authError || !tokenHash || !/^[0-9a-f]{40,128}$/i.test(tokenHash)) {
    console.error("Guarantor Auth link generation failed", authError?.code)
    return reply({ ok: false, error: "No pudimos preparar el acceso seguro" }, 503)
  }

  // Keep the one-use code as an explicit path segment. Email link wrappers
  // sometimes strip query strings; the browser confirms OTP on user click.
  const destination = "https://verlo.lat/garante/confirmar/" +
    encodeURIComponent(tokenHash)
  try {
    const state = await enqueueVerloEmail({
      area: "tradicionales", eventType: "guarantor_auth_link",
      eventKey, recipientEmail: email, recipientRole: "guarantor", url: destination,
    })
    if (state === "queued" || state === "duplicate")
      return reply({ ok: true, queued: true })
  } catch (queueError) {
    console.error("Guarantor access email enqueue failed", queueError)
  }
  return reply({ ok: false, error: "No pudimos enviar el acceso" }, 503)
}
