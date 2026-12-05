import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { enqueueVerloEmail } from "@/lib/notifications/verlo-email-outbox"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Never disclose whether an address is registered, invited, or associated
// with a specific rental. Even invalid addresses receive this same reply.
const generic = () => NextResponse.json({
  ok: true,
  message: "Si el correo tiene una invitación vigente, recibirás un enlace de acceso.",
}, {headers: {"Cache-Control":"no-store"}})

/**
 * Recovery for ALL invited guarantors, new or existing accounts.
 * Does not re-invite, accept guarantee, expose a token, or create a contract.
 * A single email is queued at most once per invitation per 10-minute window.
 * Even when the original invitation URL has expired, recovery is allowed
 * after the invited mailbox is verified, provided the contract is still active.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null)
    const email = typeof body?.email === "string"
      ? body.email.trim().toLowerCase() : ""
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 255) {
      return generic()
    }
    const prod = process.env.VERCEL_ENV === "production" &&
      process.env.NEXT_PUBLIC_SUPABASE_URL ===
        "https://bmgrpcqrdvwculrisasi.supabase.co" &&
      process.env.VERLO_GUARANTOR_INVITES_LIVE === "true" &&
      process.env.VERLO_GUARANTOR_AUTH_MAIL_READY === "true" &&
      process.env.VERLO_EMAIL_QUEUE_CAPTURE_ENABLED === "true" &&
      process.env.VERLO_EMAIL_CUTOVER_APPROVED === "true" &&
      process.env.VERLO_EMAIL_DISPATCH_ENABLED === "true" &&
      process.env.VERLO_ZEPTO_EMAIL_LIVE === "true"
    if (!prod) return generic()

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return generic()
    const db = createClient(url, key, {
      auth:{persistSession:false,autoRefreshToken:false},
    })
    const {data:guarantors, error:lookupError} = await db
      .from("contract_guarantors")
      .select("id,email,lead_contract_id")
      .eq("email",email)
      .in("status",["invited","accepted"])
      .order("invited_at",{ascending:false})
      .limit(1)
    if (lookupError || !guarantors?.length) return generic()
    const guarantor = guarantors[0]

    // Recovery must not resume a terminated or already signed contract.
    const {data:contract,error:contractError} = await db
      .from("lead_contracts")
      .select("status,tenant_agreed_at,owner_agreed_at")
      .eq("id",guarantor.lead_contract_id).maybeSingle()
    if (contractError || !contract || !["draft","generated"].includes(contract.status) ||
        contract.tenant_agreed_at || contract.owner_agreed_at) return generic()

    const eventKey = "guarantor_auth_link:" + guarantor.id +
      ":recovery:" + Math.floor(Date.now() / 600000)
    const {data:previous,error:previousError} = await db
      .from("verlo_email_outbox").select("id")
      .eq("event_key",eventKey).maybeSingle()
    if (previousError || previous) return generic()

    const {data:auth,error:authError} = await db.auth.admin.generateLink({
      type:"magiclink",
      email,
      options:{redirectTo:"https://verlo.lat/mi-verlo"},
    })
    const tokenHash=auth?.properties?.hashed_token
    if (authError || !tokenHash || !/^[0-9a-f]{40,128}$/i.test(tokenHash)) {
      console.error("guarantor recovery token generation failed", authError?.code)
      return generic()
    }

    // Path-based transport survives email link decoration that drops queries.
    // Verification still requires a deliberate button press.
    const destination = "https://verlo.lat/garante/confirmar/" +
      encodeURIComponent(tokenHash)
    const status=await enqueueVerloEmail({
      area:"tradicionales",eventType:"guarantor_auth_link",
      eventKey,recipientEmail:email,recipientRole:"guarantor",
      url:destination,
    })
    if (status !== "queued" && status !== "duplicate") {
      console.error("guarantor recovery mail not queued")
    }
    return generic()
  } catch (error) {
    console.error("guarantor access recovery unavailable",
      error instanceof Error ? error.name : "unknown")
    return generic()
  }
}
