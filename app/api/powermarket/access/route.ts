import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PRODUCTION_URL = "https://bmgrpcqrdvwculrisasi.supabase.co"
const APPROVED_EMAILS = ["juanoddone29@gmail.com", "mpagoto@pmb.com.ar"]
const reply = (status: number, body: object) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } })

// Dedicated production partner access. Never depend on a browser's old session,
// never create a user or membership, and never return an access token to callers.
export async function POST(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (process.env.VERCEL_ENV !== "production" || url !== PRODUCTION_URL)
    return reply(404, { ok: false })
  if (!service || !anon)
    return reply(503, { ok: false, error: "Acceso temporalmente no disponible." })
  const body = await request.json().catch(() => null)
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : ""
  if (!APPROVED_EMAILS.includes(email))
    return reply(403, { ok: false, error: "Este correo no está autorizado para PowerMarket." })

  try {
    const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: members, error: memberError } = await db.from("caucion_partner_users")
      .select("user_id").eq("partner", "powermarket").eq("active", true)
    if (memberError) return reply(503, { ok: false, error: "No pudimos verificar el acceso." })

    let authorized = false
    for (const member of members || []) {
      const { data, error } = await db.auth.admin.getUserById(member.user_id)
      if (error) return reply(503, { ok: false, error: "No pudimos verificar el acceso." })
      const user = data.user
      if (user && !user.is_anonymous && user.email_confirmed_at &&
          user.email?.trim().toLowerCase() === email) {
        authorized = true
        break
      }
    }
    if (!authorized) return reply(403, { ok: false, error: "El acceso al panel no está habilitado." })

    // Use the existing Supabase mail provider and its OTP throttling. The
    // verified partner is routed by identity, even on another device.
    const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
    const { error } = await auth.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: "https://verlo.lat/auth/callback" },
    })
    if (error) {
      console.error("PowerMarket access email failed:", error.code || "unknown")
      if (error.status === 429)
        return reply(429, { ok: false, error: "Ya solicitaste un acceso recientemente. Revisá tu correo y Spam antes de pedir otro." })
      return reply(502, { ok: false, error: "No pudimos enviar el acceso. Intentá nuevamente en unos minutos." })
    }
    return reply(200, { ok: true, sent: true })
  } catch {
    return reply(503, { ok: false, error: "No pudimos preparar tu acceso. Intentá nuevamente." })
  }
}
