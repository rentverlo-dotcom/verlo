import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { supabaseAdmin } from "@/lib/supabase/admin"
import { readPersonalizedMatchAccessToken } from "@/lib/notifications/personalized-match-access"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
const STATUSES = ["new", "reviewed", "contacted", "converted"]

export async function POST(request: NextRequest) {
  if (process.env.VERCEL_ENV !== "production" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "main" ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://bmgrpcqrdvwculrisasi.supabase.co") {
    return NextResponse.json({ ok: false }, { status: 404, headers: HEADERS })
  }
  const origin = request.headers.get("origin")
  if (origin && origin !== "https://verlo.lat" && origin !== "https://www.verlo.lat") {
    return NextResponse.json({ ok: false }, { status: 403, headers: HEADERS })
  }
  const length = Number(request.headers.get("content-length") || 0)
  if (length > 2048) return NextResponse.json({ ok: false }, { status: 413, headers: HEADERS })
  const body = await request.json().catch(() => ({}))
  const email = readPersonalizedMatchAccessToken(typeof body?.token === "string" ? body.token : "")
  if (!email) return NextResponse.json({ ok: false, message: "Este acceso ya no es válido. Contactanos para recuperar tus coincidencias." }, { status: 400, headers: HEADERS })

  try {
    const { data: leads, error: leadError } = await supabaseAdmin
      .from("lead_intake").select("id").ilike("email", email).limit(100)
    if (leadError || !leads || leads.length === 100) throw new Error("lead_lookup")
    const ids = leads.map(l => String(l.id))
    if (!ids.length) return NextResponse.json({ ok: false, message: "No encontramos coincidencias vinculadas a este acceso." }, { status: 404, headers: HEADERS })
    const filter = `tenant_lead_id.in.(${ids.join(",")}),owner_lead_id.in.(${ids.join(",")})`
    const { data: matches, error: matchError } = await supabaseAdmin
      .from("lead_matches")
      .select("id").or(filter).in("status", STATUSES).gte("score", 80).limit(1)
    if (matchError) throw new Error("match_lookup")
    if (!matches?.length) return NextResponse.json({ ok: false, message: "No encontramos coincidencias vinculadas a este acceso." }, { status: 404, headers: HEADERS })

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !anon) throw new Error("auth_configuration")
    // Auth server mails the one-time verification link to the *actual* address.
    // No login link/token is given to whoever merely opens the campaign URL.
    // Both existing Auth users and historical leads without Auth can sign in.
    const auth = createClient(url, anon, { auth: { autoRefreshToken: false, persistSession: false } })
    const { error: otpError } = await auth.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: "https://verlo.lat/login?next=%2Fmi-verlo",
      },
    })
    if (otpError) {
      if (otpError.status === 429 || otpError.code === "over_email_send_rate_limit" ||
          otpError.code === "over_request_rate_limit") {
        return NextResponse.json({
          ok: false,
          message: "Ya se solicitó un acceso recientemente. Revisá tu correo e intentá nuevamente más tarde.",
        }, { status: 429, headers: HEADERS })
      }
      throw new Error("auth_send")
    }
    return NextResponse.json({ ok: true, message: "Te enviamos un acceso seguro al correo con el que te registraste." }, { headers: HEADERS })
  } catch {
    return NextResponse.json({ ok: false, message: "No pudimos preparar tu acceso. Contactanos en hola@verlo.lat." }, { status: 503, headers: HEADERS })
  }
}
