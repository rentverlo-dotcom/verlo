import { NextRequest, NextResponse } from "next/server"
import { readMatchUnsubscribeToken, unsubscribeMatchEmail } from "@/lib/notifications/match-email-preferences"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const headers = { "Cache-Control": "no-store" }

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin")
  if (origin && origin !== "https://verlo.lat" && origin !== "https://www.verlo.lat") {
    return NextResponse.json({ ok: false }, { status: 403, headers })
  }
  const body = await request.json().catch(() => ({}))
  const token = typeof body?.token === "string" ? body.token : ""
  const email = readMatchUnsubscribeToken(token)
  if (!email) return NextResponse.json({ ok: false, message: "Enlace inválido." }, { status: 400, headers })
  try {
    await unsubscribeMatchEmail(email)
    // No email or token returned to public callers.
    return NextResponse.json({ ok: true, message: "Tu baja quedó confirmada." }, { headers })
  } catch {
    return NextResponse.json({ ok: false, message: "No pudimos guardar tu preferencia." }, { status: 503, headers })
  }
}
