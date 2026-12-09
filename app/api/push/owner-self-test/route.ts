import { randomUUID } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import webpush from "web-push"
import { supabaseAdmin } from "@/lib/supabase/admin"
import { qaProvidersDisabled } from "@/lib/qa/provider-guard"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const OWNER_TEST_TITLE = "VERLO · Prueba técnica de notificaciones"
const OWNER_TEST_BODY = "Esta prueba confirma el canal de notificaciones de este dispositivo. Tu alquiler no cambió."

function response(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store" } })
}

/**
 * Opt-in diagnostic tied to the current Auth account, role and EXACT browser
 * push endpoint. No caller-specified message, recipient or business event.
 * Never sends email or replays the match; at most one test per device / 3 min.
 */
export async function POST(req: NextRequest) {
  if (qaProvidersDisabled() || process.env.VERCEL_ENV !== "production") {
    return response(404, "Prueba técnica disponible solamente en producción.")
  }
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim()
  if (!token) return response(401, "Iniciá sesión en Mi VERLO.")
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY
  const vapidSubject = process.env.VAPID_SUBJECT
  if (!url || !anon || !vapidPublic || !vapidPrivate || !vapidSubject) {
    return response(503, "No se pudo preparar la prueba técnica.")
  }

  const input = await req.json().catch(() => ({}))
  const leadId = typeof input?.lead_id === "string" ? input.lead_id.trim() : ""
  const endpoint = typeof input?.endpoint === "string" ? input.endpoint.trim() : ""
  if (!/^[0-9a-f-]{36}$/i.test(leadId) || !/^https:\/\//i.test(endpoint)) {
    return response(400, "Suscripción de dispositivo inválida.")
  }

  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: { user }, error: authError } = await auth.auth.getUser(token)
  if (authError || !user?.id || !user.email || !user.email_confirmed_at) {
    return response(401, "Tu sesión debe estar verificada.")
  }

  // Match the same verified email and owner lead that Mi VERLO uses.
  const { data: lead, error: leadError } = await supabaseAdmin.from("lead_intake")
    .select("id,role").eq("id", leadId)
    .ilike("email", user.email.trim())
    .in("role", ["owner", "both"]).maybeSingle()
  if (leadError || !lead) return response(403, "Este propietario no pertenece a tu cuenta.")

  const { data: subscription, error: subError } = await supabaseAdmin.from("push_subscriptions")
    .select("id,lead_id,role,endpoint,p256dh,auth,revoked_at")
    .eq("endpoint", endpoint).eq("lead_id", lead.id).eq("role", "owner")
    .is("revoked_at", null).maybeSingle()
  if (subError || !subscription) return response(409, "El dispositivo todavía no tiene una suscripción activa.")

  const { data: recent, error: recentError } = await supabaseAdmin.from("push_delivery_receipts")
    .select("delivery_id")
    .eq("subscription_id", subscription.id).eq("title", OWNER_TEST_TITLE)
    .gte("created_at", new Date(Date.now() - 180000).toISOString())
    .limit(1)
  if (recentError) return response(503, "No se pudo comprobar el intervalo entre pruebas.")
  if (recent?.length) return response(429, "Ya solicitaste una prueba. Podés repetirla dentro de tres minutos.")

  const deliveryId = randomUUID()
  const now = new Date().toISOString()
  const { error: receiptError } = await supabaseAdmin.from("push_delivery_receipts").insert({
    delivery_id: deliveryId, lead_id: lead.id, subscription_id: subscription.id,
    title: OWNER_TEST_TITLE, url: "/mi-verlo",
    created_at: now, updated_at: now,
  })
  if (receiptError) return response(503, "No se pudo registrar la prueba de forma segura.")

  try {
    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate)
    await webpush.sendNotification({
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth },
    }, JSON.stringify({
      title: OWNER_TEST_TITLE, body: OWNER_TEST_BODY,
      url: "/mi-verlo", delivery_id: deliveryId,
      lead_id: lead.id, subscription_id: subscription.id,
    }))
    await supabaseAdmin.from("push_delivery_receipts")
      .update({ provider_accepted_at: new Date().toISOString(), last_error: null, updated_at: new Date().toISOString() })
      .eq("delivery_id", deliveryId)
    return NextResponse.json({
      ok: true, accepted_by_push_service: true, delivered_to_phone: false,
      delivery_id: deliveryId,
      message: "El servicio push aceptó el envío. Verificando recepción en este dispositivo.",
    }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    const statusCode = Number((error as {statusCode?:number})?.statusCode || 0)
    const detail = error instanceof Error ? error.message.slice(0, 280) : "Push failed"
    await supabaseAdmin.from("push_delivery_receipts")
      .update({ last_error: detail, updated_at: new Date().toISOString() })
      .eq("delivery_id", deliveryId)
    if (statusCode === 404 || statusCode === 410) {
      await supabaseAdmin.from("push_subscriptions")
        .update({ revoked_at: new Date().toISOString() }).eq("id", subscription.id)
    }
    return response(502, "El servicio push rechazó esta suscripción. Entrá nuevamente a Mi VERLO para recuperarla.")
  }
}
