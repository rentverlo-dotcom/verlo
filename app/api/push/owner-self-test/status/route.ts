import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { supabaseAdmin } from "@/lib/supabase/admin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function result(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } })
}

// Authentication and exact subscription ownership are required even though
// a delivery UUID is unguessable. No message, endpoint or contact data leaks.
export async function POST(req: NextRequest) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim()
  if (!token) return result(401, { ok: false, error: "Sesión requerida" })
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return result(503, { ok: false, error: "Servicio no disponible" })
  const { data: { user }, error: authError } = await createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.getUser(token)
  if (authError || !user?.email || !user.email_confirmed_at) {
    return result(401, { ok: false, error: "Sesión no verificada" })
  }
  const payload = await req.json().catch(() => ({}))
  const leadId = typeof payload.lead_id === "string" ? payload.lead_id : ""
  const deliveryId = typeof payload.delivery_id === "string" ? payload.delivery_id : ""
  if (!/^[0-9a-f-]{36}$/i.test(leadId) || !/^[0-9a-f-]{36}$/i.test(deliveryId)) {
    return result(400, { ok: false, error: "Solicitud inválida" })
  }
  const { data: lead } = await supabaseAdmin.from("lead_intake")
    .select("id").eq("id", leadId).ilike("email", user.email.trim())
    .in("role", ["owner", "both"]).maybeSingle()
  if (!lead) return result(403, { ok: false, error: "Sin acceso a este dispositivo" })
  const { data: receipt, error } = await supabaseAdmin.from("push_delivery_receipts")
    .select("subscription_id,provider_accepted_at,delivered_at,displayed_at,clicked_at,last_error,title")
    .eq("delivery_id", deliveryId).eq("lead_id", leadId).maybeSingle()
  if (error || !receipt || receipt.title !== "VERLO · Prueba técnica de notificaciones") {
    return result(404, { ok: false, error: "Prueba inexistente" })
  }
  const { data: subscription } = await supabaseAdmin.from("push_subscriptions")
    .select("id").eq("id", receipt.subscription_id).eq("lead_id", leadId)
    .eq("role", "owner").maybeSingle()
  if (!subscription) return result(403, { ok: false, error: "Sin acceso a esta suscripción" })
  return result(200, {
    ok: true,
    provider_accepted: Boolean(receipt.provider_accepted_at),
    displayed: Boolean(receipt.displayed_at),
    clicked: Boolean(receipt.clicked_at),
    failed: Boolean(receipt.last_error),
  })
}
