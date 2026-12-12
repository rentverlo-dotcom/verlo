import { NextRequest, NextResponse } from "next/server"
import { randomBytes } from "node:crypto"
import { supabaseAdmin } from "@/lib/supabase/admin"
import { hashChallenge, whatsappEnabled } from "@/lib/notifications/whatsapp-cloud"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })

async function actor(req: NextRequest) {
  const bearer = req.headers.get("authorization") || ""
  if (!bearer.startsWith("Bearer ")) return null
  const { data, error } = await supabaseAdmin.auth.getUser(bearer.slice(7))
  if (error || !data.user?.email || !data.user.email_confirmed_at) return null
  return { id: data.user.id, email: data.user.email.trim().toLowerCase() }
}
export async function GET(req: NextRequest) {
  const user = await actor(req)
  if (!user) return reply({ error: "Sesión inválida" }, 401)
  const enabled = whatsappEnabled()
  const { data, error } = await supabaseAdmin.from("verlo_whatsapp_consents")
    .select("enabled_at,revoked_at,challenge_expires_at").eq("user_id", user.id).maybeSingle()
  if (error) return enabled ? reply({ error: "No pudimos consultar el estado" }, 503) : reply({ available: false })
  const active = !!data?.enabled_at && !data.revoked_at
  return reply({ available: enabled || active, active,
    pending: !!data?.challenge_expires_at && Date.parse(data.challenge_expires_at) > Date.now() })
}
export async function POST(req: NextRequest) {
  const user = await actor(req)
  if (!user) return reply({ error: "Sesión inválida" }, 401)
  const body = await req.json().catch(() => null)
  if (body?.action === "disable") {
    const { error } = await supabaseAdmin.from("verlo_whatsapp_consents")
      .update({ revoked_at: new Date().toISOString(), wa_id: null, challenge_hash: null, challenge_expires_at: null })
      .eq("user_id", user.id)
    return error ? reply({ error: "No pudimos desactivar WhatsApp" }, 503) : reply({ active: false })
  }
  if (!whatsappEnabled()) return reply({ error: "Canal no disponible" }, 503)
  if (body?.action !== "enable" || body?.consent !== true || typeof body?.leadId !== "string") return reply({ error: "Consentimiento requerido" }, 400)
  const { data: lead } = await supabaseAdmin.from("lead_intake").select("email,role")
    .eq("id", body.leadId).maybeSingle()
  if (!lead || lead.email?.trim().toLowerCase() !== user.email || !["owner","tenant"].includes(lead.role)) return reply({ error: "No autorizado" }, 403)
  const { data: existing } = await supabaseAdmin.from("verlo_whatsapp_consents")
    .select("enabled_at,revoked_at").eq("user_id", user.id).maybeSingle()
  if (existing?.enabled_at && !existing.revoked_at) return reply({ active: true })
  const code = randomBytes(24).toString("hex")
  const { error } = await supabaseAdmin.from("verlo_whatsapp_consents").upsert({
    user_id: user.id, email: user.email, wa_id: null, enabled_at: null, revoked_at: null,
    challenge_hash: hashChallenge(code), challenge_expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    consent_version: "verlo-wa-v1",
  }, { onConflict: "user_id" })
  if (error) return reply({ error: "No pudimos preparar la activación" }, 503)
  return reply({ url: "https://wa.me/" + process.env.WHATSAPP_BUSINESS_NUMBER +
    "?text=" + encodeURIComponent("ALTA " + code), active: false })
}
