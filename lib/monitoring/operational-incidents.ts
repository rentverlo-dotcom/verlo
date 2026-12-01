import { supabaseAdmin } from "@/lib/supabase/admin"
import { sendWithZeptoMail } from "@/lib/notifications/zeptomail"

export type OperationalIncidentCategory =
  | "mercadopago_webhook_failure"
  | "signatura_webhook_storage_failure"
  | "signatura_reconcile_failure"
  | "email_dispatch_failure"
  | "email_recovery_failure"
  | "email_outbox_stalled"
  | "signature_evidence_stalled"
  | "temporary_outbox_stalled"

const labels: Record<OperationalIncidentCategory, string> = {
  mercadopago_webhook_failure: "Mercado Pago: error procesando pago",
  signatura_webhook_storage_failure: "Signatura: webhook no persistido",
  signatura_reconcile_failure: "Signatura: no se pudo completar/archivar firma",
  email_dispatch_failure: "ZeptoMail: fallo de despacho",
  email_recovery_failure: "ZeptoMail: recuperacion de correos fallida",
  email_outbox_stalled: "Correos transaccionales pendientes",
  signature_evidence_stalled: "Firma/evidencia pendiente de conciliacion",
  temporary_outbox_stalled: "Notificaciones temporarias pendientes",
}

function enabled() {
  return process.env.VERCEL_ENV === "production" &&
    process.env.VERCEL_GIT_COMMIT_REF === "main"
}
function fingerprint(category: OperationalIncidentCategory, at = new Date()) {
  // One critical alert per category/hour. Never include IDs, emails,
  // tokens, provider payloads or personal details.
  return `verlo:incident:v1:${category}:${at.toISOString().slice(0, 13)}`
}
const adminAlertEmail = "hola@verlo.lat"

/** Fail-open: monitoring must never alter payment, signature or webhook state. */
export async function recordOperationalIncident(category: OperationalIncidentCategory): Promise<void> {
  if (!enabled()) return
  console.error("VERLO operational incident:", category)
  try {
    const { data, error } = await supabaseAdmin.from("verlo_operational_incidents")
      .insert({ fingerprint: fingerprint(category), category, severity: "critical" })
      .select("id,category,fingerprint,notification_attempts").maybeSingle()
    if (error?.code === "23505") return // durable deduplication
    if (error || !data) {
      console.error("VERLO incident persistence unavailable", { category, code: error?.code || "unknown" })
      return
    }
    await sendIncidentAlert(data)
  } catch {
    console.error("VERLO incident recording failed", { category })
  }
}

type Incident = {
  id: string
  category: OperationalIncidentCategory
  fingerprint: string
  notification_attempts: number
}

/** Re-run this from the recovery job for unsent alerts without exposing PII. */
async function sendIncidentAlert(incident: Incident): Promise<void> {
  // Use the existing verified VERLO transactional provider and flags.
  if (process.env.VERLO_ZEPTO_EMAIL_LIVE !== "true" ||
    process.env.VERLO_EMAIL_DISPATCH_ENABLED !== "true") return

  const text = `Incidente de producción en VERLO.

Tipo: ${labels[incident.category]}
Hora UTC: ${new Date().toISOString()}
Revisar: https://vercel.com/verlos-projects-b9e9c595/verlo_punto_0/logs

El sistema registró el problema. Verificar el estado de la operación antes de reintentar pagos, firmas o correos.
Este aviso no contiene datos personales ni secretos.`
  const result = await sendWithZeptoMail({
    to: adminAlertEmail,
    subject: `[VERLO] Alerta operativa: ${labels[incident.category]}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:620px"><h2>VERLO · alerta operativa</h2><p>${labels[incident.category]}</p><p>Revisá los <a href="https://vercel.com/verlos-projects-b9e9c595/verlo_punto_0/logs">logs de producción</a>.</p><p>Si hay una operación en curso, revisá su estado antes de reintentar pagos o firmas.</p></div>`,
    text,
    eventKey: incident.fingerprint,
  })
  const update: Record<string, unknown> = {
    notification_attempts: incident.notification_attempts + 1,
    last_notification_error: result.accepted ? null : result.reason || "unknown",
  }
  if (result.accepted || (result.reason || "").includes("unknown_outcome")) {
    // For uncertain provider outcomes, DO NOT automatically replay a
    // potentially accepted email. Logs and the ledger remain actionable.
    update.notified_at = new Date().toISOString()
  }
  const { error } = await supabaseAdmin.from("verlo_operational_incidents")
    .update(update).eq("id", incident.id).is("notified_at", null)
  if (error) console.error("VERLO alert ledger update failed", { code: error.code })
  if (!result.accepted) console.error("VERLO alert not confirmed", {
    category: incident.category, reason: result.reason || "unknown",
  })
}

export async function recoverOperationalIncidentAlerts(): Promise<void> {
  if (!enabled()) return
  const { data, error } = await supabaseAdmin.from("verlo_operational_incidents")
    .select("id,category,fingerprint,notification_attempts")
    .is("notified_at", null)
    .lt("notification_attempts", 3)
    .order("first_seen_at", { ascending: true })
    .limit(8)
  if (error) throw new Error("Incident ledger unavailable")
  for (const incident of (data || []) as Incident[]) {
    try { await sendIncidentAlert(incident) }
    catch { console.error("VERLO incident notification failed", { category: incident.category }) }
  }
}
