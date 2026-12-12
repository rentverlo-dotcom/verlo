import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase/admin"
import { hashChallenge, webhookSignatureValid } from "@/lib/notifications/whatsapp-cloud"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const verify = process.env.WHATSAPP_VERIFY_TOKEN
  if (verify && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === verify &&
      q.has("hub.challenge")) return new Response(q.get("hub.challenge"), { status: 200 })
  return new Response("Forbidden", { status: 403 })
}
export async function POST(req: NextRequest) {
  const raw = await req.text()
  if (!webhookSignatureValid(raw, req.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET || "")) {
    return new Response("Forbidden", { status: 403 })
  }
  let body
  try { body = JSON.parse(raw) } catch { return new Response("Invalid JSON", { status: 400 }) }
  if (body?.object !== "whatsapp_business_account" || !process.env.WHATSAPP_PHONE_NUMBER_ID) return NextResponse.json({ ok: true })
  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value
      if (change.field !== "messages" || value?.metadata?.phone_number_id !== process.env.WHATSAPP_PHONE_NUMBER_ID) continue
      for (const message of value.messages || []) {
        const from = message.from
        if (typeof from !== "string" || !/^\d{8,15}$/.test(from) || message.type !== "text") continue
        const text = String(message.text?.body || "").trim()
        if (/^(BAJA|STOP|CANCELAR)$/i.test(text)) {
          const { error } = await supabaseAdmin.from("verlo_whatsapp_consents")
            .update({ revoked_at: new Date().toISOString(), wa_id: null, challenge_hash: null, challenge_expires_at: null })
            .eq("wa_id", from)
          if (error) return new Response("Retry", { status: 503 })
          continue
        }
        const code = /^ALTA ([0-9a-f]{48})$/i.exec(text)?.[1]
        if (!code) continue
        const { error } = await supabaseAdmin.from("verlo_whatsapp_consents")
          .update({ wa_id: from, enabled_at: new Date().toISOString(), revoked_at: null,
            challenge_hash: null, challenge_expires_at: null })
          .eq("challenge_hash", hashChallenge(code.toLowerCase())).gt("challenge_expires_at", new Date().toISOString())
          .is("enabled_at", null).is("revoked_at", null)
        if (error && error.code !== "23505") return new Response("Retry", { status: 503 })
      }
      for (const receipt of value.statuses || []) {
        if (typeof receipt.id !== "string") continue
        const prior: Record<string, string[]> = {
          sent: ["accepted"], delivered: ["accepted", "sent"], read: ["accepted","sent","delivered"],
          failed: ["accepted","sent"],
        }
        const allowed = prior[receipt.status]
        if (!allowed) continue
        const { error } = await supabaseAdmin.from("verlo_whatsapp_deliveries")
          .update({ status: receipt.status, updated_at: new Date().toISOString() })
          .eq("provider_id", receipt.id).in("status", allowed)
        if (error) return new Response("Retry", { status: 503 })
      }
    }
  }
  return NextResponse.json({ ok: true })
}
