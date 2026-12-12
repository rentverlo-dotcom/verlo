import { createHash, createHmac, timingSafeEqual } from "node:crypto"

export const WA_PORTAL = "https://verlo.lat/mi-verlo"

export function hashChallenge(code: string) {
  return createHash("sha256").update(code).digest("hex")
}
export function webhookSignatureValid(raw: string, signature: string | null, secret: string) {
  if (!secret || !signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false
  const expected = createHmac("sha256", secret).update(raw).digest()
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex"))
}
export function whatsappEnabled(env = process.env) {
  return env.VERCEL_ENV === "production" &&
    env.NEXT_PUBLIC_SUPABASE_URL === "https://bmgrpcqrdvwculrisasi.supabase.co" &&
    env.VERLO_WHATSAPP_ENABLED === "true" &&
    /^v\d+\.\d+$/.test(env.WHATSAPP_GRAPH_VERSION || "") &&
    /^\d+$/.test(env.WHATSAPP_PHONE_NUMBER_ID || "") &&
    /^\d{8,15}$/.test(env.WHATSAPP_BUSINESS_NUMBER || "") &&
    !!env.WHATSAPP_ACCESS_TOKEN && !!env.WHATSAPP_APP_SECRET && !!env.WHATSAPP_VERIFY_TOKEN
}
const traditional = new Set([
  "owner_match_digest", "match_digest_tenant", "owner_interest_waiting_tenant",
  "double_ok_1", "post_visit_waiting", "double_ok_2", "owner_conditions_completed",
  "tenant_legal_completed", "contract_generated", "powermarket_operation_approved",
  "signature_ready", "contract_signed", "payment_confirmed",
])
const caucion = new Set([
  "application_submitted", "application_prequalified", "application_more_info_required",
  "application_alternative_offered", "quote_offered", "review_changes_requested",
  "review_approved", "policy_payment_pending", "policy_payment_confirmed", "policy_issued",
])
export function whatsappTemplate(area: string, eventType: string) {
  if (area === "tradicionales" && traditional.has(eventType)) {
    return eventType.endsWith("digest") || eventType === "match_digest_tenant"
      ? "verlo_coincidencias" : "verlo_novedad"
  }
  if (area === "powermarket" && caucion.has(eventType)) return "verlo_novedad"
  return null
}
type SendResult = { status: "accepted" | "failed" | "unknown"; providerId?: string; error?: string }

/** Fixed approved templates only: no names, financial details, access tokens or personal links. */
export async function sendCloudTemplate(phone: string, template: string, env = process.env, request = fetch): Promise<SendResult> {
  if (!whatsappEnabled(env) || !/^\d{8,15}$/.test(phone) ||
      !["verlo_coincidencias", "verlo_novedad"].includes(template)) {
    return { status: "failed", error: "not_configured_or_invalid" }
  }
  try {
    const response = await request("https://graph.facebook.com/" + env.WHATSAPP_GRAPH_VERSION + "/" +
      env.WHATSAPP_PHONE_NUMBER_ID + "/messages", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(12000),
      headers: { Authorization: "Bearer " + env.WHATSAPP_ACCESS_TOKEN, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: phone, type: "template",
        template: { name: template, language: { code: "es_AR" } } }),
    })
    const body = await response.json().catch(() => null)
    if (response.ok && typeof body?.messages?.[0]?.id === "string") {
      return { status: "accepted", providerId: body.messages[0].id }
    }
    return { status: response.status >= 400 && response.status < 500 ? "failed" : "unknown",
      error: "meta_http_" + response.status }
  } catch {
    // A timeout may have occurred after Meta accepted the message. No auto-retry.
    return { status: "unknown", error: "uncertain_transport" }
  }
}
