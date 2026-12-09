/**
 * VERLO transactional email presentation. No provider dependency and no sends.
 * The production logo asset is shared with components/VerloBrand.tsx.
 * Keep business details in Mi VERLO, never in email URLs or sensitive payloads.
 */
export type VerloEmailArea = "tradicionales" | "temporarios" | "powermarket"
export type VerloEmailRole = "tenant" | "owner" | "guarantor"
export type VerloEmailEvent = {
  area: VerloEmailArea
  role: VerloEmailRole
  type: string
  title?: string
  body?: string
  url?: string
}

export type VerloEmailTemplate = {
  subject: string
  html: string
  text: string
  url: string
}

const PORTAL = "https://verlo.lat/mi-verlo" as const

/** Keep action-specific destinations. Never permit other origins or dangerous schemes. */
export function safeVerloEmailUrl(value?: string): string {
  if (!value || !value.trim()) return PORTAL
  try {
    const candidate = new URL(value.trim(), "https://verlo.lat")
    // The activation URL must stay on the same trusted deployment. Preview
    // links cannot point to production; other external domains are rejected.
    const previewHost = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL || ""
    const trustedPreview = process.env.VERCEL_ENV === "preview" &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === "https://anptswspguyotnasoacq.supabase.co" &&
      process.env.VERCEL_GIT_COMMIT_REF === "feature/signatura-qa-integration" &&
      /^([a-z0-9-]+\.)+vercel\.app$/i.test(previewHost) &&
      candidate.origin === "https://" + previewHost &&
      candidate.pathname === "/garante/activar"
    if (candidate.protocol !== "https:" ||
      (candidate.origin !== "https://verlo.lat" && !trustedPreview) ||
      candidate.username || candidate.password) return PORTAL
    return candidate.toString()
  } catch { return PORTAL }
}
const LOGO = "https://verlo.lat/logo-verlo.png"

function htmlEscape(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;")
}

const powermarketCopy: Record<string, [string, string]> = {
  application_submitted: ["Recibimos tu solicitud de caución", "Podés seguir el estado de tu solicitud en Mi VERLO."],
  application_under_review: ["Tu caución está en evaluación", "Tu solicitud está en evaluación. Podés consultar el estado actualizado en Mi VERLO."],
  application_more_info_required: ["Tu caución necesita información", "Revisá los próximos pasos en Mi VERLO."],
  application_prequalified: ["Tu caución avanzó", "Tenés una novedad sobre tu solicitud."],
  application_not_eligible: ["Novedad sobre tu caución", "Consultá el resultado en Mi VERLO."],
  application_alternative_offered: ["Alternativa para tu caución", "Revisá la alternativa disponible en Mi VERLO."],
  application_expired: ["Tu solicitud de caución venció", "Revisá el estado de tu solicitud."],
  application_withdrawn: ["Tu solicitud fue retirada", "Podés consultar los detalles en Mi VERLO."],
  quote_offered: ["Tenés una cotización de caución", "Ingresá a Mi VERLO para revisar la propuesta."],
  quote_accepted: ["Cotización de caución aceptada", "Registramos tu aceptación."],
  quote_declined: ["Cotización de caución rechazada", "Podés consultar el estado en Mi VERLO."],
  quote_expired: ["Tu cotización venció", "Revisá el estado de tu caución."],
  review_pending: ["Tu contrato está en revisión", "El contrato de tu alquiler se encuentra en revisión. Consultá el estado en Mi VERLO."],
  review_changes_requested: ["Hay observaciones sobre el contrato", "Revisá las correcciones necesarias en Mi VERLO."],
  review_approved: ["Revisión contractual aprobada", "La revisión del contrato fue aprobada."],
  policy_pending: ["Tu caución está en trámite", "Seguimos procesando tu caución."],
  policy_final_review: ["Tu caución está en revisión final", "Revisá el estado en Mi VERLO."],
  policy_payment_pending: ["Hay un pago pendiente de tu caución", "Consultá los próximos pasos en Mi VERLO. El pago de la caución se realiza directamente con la entidad correspondiente."],
  policy_payment_confirmed: ["Pago de caución confirmado", "Se confirmó el pago de tu caución. Ingresá a Mi VERLO para continuar con tu contrato. La póliza todavía puede estar pendiente de emisión."],
  policy_issued: ["Tu póliza de caución fue emitida", "Ingresá a Mi VERLO para conocer el estado actualizado."],
  policy_cancelled: ["Novedad sobre tu caución", "El trámite se encuentra cancelado. Revisá Mi VERLO."],
  policy_rejected: ["Novedad sobre tu caución", "Consultá el estado actualizado de tu solicitud."],
}

// Partner events sent to owners must never claim the owner paid the premium.
const powermarketOwnerCopy: Record<string, [string, string]> = {
  application_prequalified: ["Un candidato obtuvo precalificación de caución", "Un inquilino con el que tenés un match fue precalificado. Revisá el estado en Mi VERLO. Esto no implica póliza emitida ni pagada."],
  application_alternative_offered: ["Un candidato tiene una alternativa de caución", "Un inquilino con el que tenés un match recibió una alternativa de caución. Consultá los próximos pasos en Mi VERLO."],
  application_under_review: ["La caución de un candidato está en evaluación", "Un inquilino con el que tenés un match tiene su solicitud en evaluación. Podés ver las novedades en Mi VERLO."],
  application_more_info_required: ["Un candidato debe completar su caución", "Un inquilino con el que tenés un match debe aportar información para continuar con su caución. Revisá Mi VERLO."],
  application_not_eligible: ["Novedad sobre caución de un candidato", "Cambió el estado de caución de un inquilino con el que tenés un match. Consultá Mi VERLO."],
  application_expired: ["Venció la precalificación de un candidato", "La precalificación de un inquilino con el que tenés un match venció. Consultá Mi VERLO."],
  review_pending: ["Contrato en revisión", "El contrato de tu alquiler está en revisión."],
  review_changes_requested: ["Hay observaciones sobre el contrato", "Se solicitaron correcciones al contrato de tu alquiler."],
  review_approved: ["Revisión contractual aprobada", "La versión revisada del contrato fue aprobada."],
  policy_pending: ["Caución del alquiler en trámite", "La caución vinculada a tu alquiler se encuentra en trámite."],
  policy_final_review: ["Caución del alquiler en revisión final", "La caución vinculada a tu alquiler avanzó a revisión final."],
  policy_payment_pending: ["Caución del alquiler pendiente de pago", "El pago de la caución del inquilino está pendiente de confirmación por la entidad emisora."],
  policy_payment_confirmed: ["Pago de caución del inquilino confirmado", "El pago de la caución del inquilino fue confirmado. La póliza todavía no fue emitida."],
  policy_issued: ["Póliza de caución emitida", "La póliza de caución vinculada a tu alquiler fue emitida."],
  policy_cancelled: ["Caución del alquiler cancelada", "La caución vinculada a tu alquiler fue cancelada."],
  policy_rejected: ["Caución del alquiler no emitida", "La caución vinculada a tu alquiler no fue emitida."],
}

const temporaryCopy: Record<string, [string, string]> = {
  match_created: ["Nueva coincidencia en VERLO Temporarios", "Encontramos una coincidencia para tu alojamiento o búsqueda. Revisala en Mi VERLO Temporarios."],
  signature_ready: ["Tu contrato temporario está listo para firmar", "Ingresá a Mis temporarios, abrí tu contrato y validá tu identidad para firmar con Signatura. La aceptación previa no reemplaza esta firma."],
  reservation_confirmed: ["Reserva temporaria confirmada", "La reserva fue confirmada. Revisá los detalles en Mi VERLO."],
  temporary_action_required: ["Tenés una acción pendiente", "Hay una novedad en tu alquiler temporario. Revisá Mi VERLO."],
}

const traditionalCopy: Record<string, [string, string]> = {
  intake_received: ["Recibimos tus datos", "Tu información quedó registrada en VERLO."],
  match_created: ["Tenés una nueva coincidencia", "Encontramos una coincidencia para tu búsqueda o publicación."],
  owner_property_submitted: ["Recibimos tu publicación", "Tu propiedad quedó registrada en VERLO."],
  tenant_verification_submitted: ["Recibimos tu verificación", "Podés seguir los próximos pasos desde Mi VERLO."],
  owner_interest_waiting_tenant: ["Hay interés en tu propiedad", "Revisá la novedad en Mi VERLO."],
  double_ok_1: ["Ambas partes mostraron interés", "Tu coincidencia avanzó de etapa."],
  post_visit_waiting: ["Seguimiento de tu visita", "Revisá el próximo paso de tu alquiler."],
  double_ok_2: ["Tu alquiler avanzó", "Revisá los próximos pasos para el contrato."],
  owner_conditions_completed: ["El propietario completó las condiciones", "Ya podés continuar con los pasos pendientes de tu alquiler. Revisá Mi VERLO para avanzar."],
  tenant_legal_completed: ["El inquilino completó sus datos legales", "Los datos legales del inquilino están completos. Ingresá a Mi VERLO para consultar el siguiente paso del contrato."],
  contract_generated: ["Tu contrato está disponible", "Ingresá a Mi VERLO para revisar el contrato."],
  powermarket_operation_approved: ["Tu operación de caución fue aprobada", "PowerMarket aprobó la operación. Ingresá a Mi VERLO para ver las aceptaciones del contrato y el siguiente paso. La firma se habilita al completarse los requisitos."],
  guarantor_invited: ["Te invitaron a ser garante de un alquiler", "Ingresá a Mi VERLO con este correo para revisar y aceptar tu participación. No estarás obligado hasta revisar y firmar el contrato definitivo."],
  guarantor_auth_link: ["Ingresá de forma segura a Mi VERLO como garante", "Solicitaste un enlace de acceso a tu expediente de garantía. Usá este enlace una sola vez; vence pronto. Si no lo solicitaste, ignorá el mensaje."],
  guarantor_documents_submitted: ["Un garante presentó documentación", "La documentación de una garantía está disponible para tu revisión privada en Mi VERLO."],
  guarantor_review_under_review: ["Tu garantía está en revisión", "El propietario está revisando la documentación que presentaste. Consultá Mi VERLO."],
  guarantor_review_changes_requested: ["Se solicitaron correcciones a tu garantía", "El propietario solicitó documentación o correcciones. Ingresá a Mi VERLO para ver sus observaciones."],
  guarantor_review_rejected: ["Tu garantía fue rechazada", "El propietario no aceptó esta garantía. Revisá el estado de tu expediente en Mi VERLO."],
  tenant_guarantor_review_approved: ["Tu garantía fue aprobada", "El propietario aprobó la garantía presentada. Revisá el estado de tu contrato en Mi VERLO."],
  tenant_guarantor_review_rejected: ["La garantía presentada fue rechazada", "El propietario no aceptó la garantía. Ingresá a Mi VERLO para revisar los próximos pasos."],
  tenant_guarantor_review_changes_requested: ["Falta documentación de tu garantía", "Se solicitaron correcciones para la garantía presentada. Revisá Mi VERLO."],
  guarantor_review_approved: ["Tu garantía fue aceptada", "El propietario aceptó la documentación de tu garantía. El contrato todavía requiere las aprobaciones y firmas correspondientes."],
  guarantor_signature_ready: ["Tu firma como garante está pendiente", "Ingresá a Mi VERLO para revisar las obligaciones que asumís y firmar el contrato mediante validación de identidad."],
  signature_ready: ["Tu contrato está listo para firmar", "Ingresá a Mi VERLO y pulsá Firmar contrato. Vas a validar tu identidad y firmar en una sesión segura; al terminar, volvés a Mi VERLO."],
  contract_accept_waiting: ["Tu contrato necesita una acción", "Revisá el estado del contrato en Mi VERLO."],
  contract_accepted_waiting_caucion: ["Contrato aceptado · esperando aprobación de caución", "Las dos partes aceptaron el contrato. La caución continúa en gestión con PowerMarket. No tenés que repetir tu aceptación. Te avisaremos cuando cambie el estado; podés consultarlo desde Mi VERLO."],
  contract_agreed_pending_signature: ["Contrato aceptado · verificando requisitos para firmar", "Las dos partes aceptaron el contrato. Consultá Mi VERLO para conocer los controles restantes y firmar electrónicamente cuando esté disponible."],
  rental_confirmed: ["Alquiler confirmado", "Podés consultar el estado de tu alquiler en Mi VERLO."],
  owner_match_digest: ["Tenés novedades de tus candidatos", "Revisá las coincidencias de tu publicación."],
  match_digest_tenant: ["Tenés novedades de propiedades", "Revisá tus coincidencias disponibles."],
  reactivation_match: ["VERLO | Tenés coincidencias de alquiler disponibles", "Hace un tiempo te registraste en VERLO para buscar un alquiler o publicar una propiedad. Sabemos que quizás ya resolviste tu búsqueda o alquilaste tu propiedad. Si todavía estás buscando, tenés coincidencias disponibles para revisar en Mi VERLO."],
}

export function renderVerloEmail(event: VerloEmailEvent): VerloEmailTemplate {
  const catalog = event.area === "powermarket" ? powermarketCopy
    : event.area === "temporarios" ? temporaryCopy : traditionalCopy
  const copy = event.area === "powermarket" && event.role === "owner"
    ? powermarketOwnerCopy[event.type] : catalog[event.type]
  if (!copy) throw new Error("Unsupported VERLO email event")

  // Provider-created events use allowlisted copy, not user-supplied raw HTML.
  const subject = event.title?.trim() || copy[0]
  const body = event.body?.trim() || copy[1]
  const destination = safeVerloEmailUrl(event.url)
  const safeDestination = htmlEscape(destination)
  const safeTitle = htmlEscape(subject)
  const safeBody = htmlEscape(body).replace(/\r?\n/g, "<br />")
  const reactivation = event.type === "reactivation_match"
  // Single recipient-level reactivation, regardless of the number of matches.
  const reactivationBody = "Hace un tiempo te registraste en VERLO para buscar un alquiler o publicar una propiedad. Sabemos que quizás ya encontraste lo que buscabas o alquilaste tu propiedad. Si todavía estás buscando, tenés coincidencias disponibles para revisar en Mi VERLO."
  const effectiveBody = reactivation ? reactivationBody : body
  const effectiveSafeBody = htmlEscape(effectiveBody).replace(/\r?\n/g, "<br />")


  return {
    subject,
    url: destination,
    text: `${subject}\n\n${effectiveBody}\n\nAbrir VERLO: ${destination}\n\n${reactivation ? "Si ya resolviste tu alquiler, podés ignorar este mensaje. Agregá notificaciones@verlo.lat a tus contactos para recibir nuestras novedades." : "Si no esperabas este correo, podés ignorarlo."}`,
    html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#f6f5f4;font-family:Arial,Helvetica,sans-serif;color:#050002">
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;margin:30px auto;background:#fff;border-radius:18px">
<tr><td style="padding:32px 32px 12px">
<img src="${LOGO}" alt="" width="36" height="36" style="display:inline-block;vertical-align:middle">
<span style="font-family:Georgia,serif;font-size:32px;font-style:italic;letter-spacing:-2px;vertical-align:middle;margin-left:8px">verlo</span>
</td></tr>
<tr><td style="padding:16px 32px 32px">
<h1 style="font-size:23px;line-height:1.3;margin:0 0 16px">${safeTitle}</h1>
<p style="font-size:16px;line-height:1.65;margin:0 0 28px">${effectiveSafeBody}</p>
<a href="${safeDestination}" style="display:inline-block;border-radius:28px;padding:14px 24px;background:#050002;color:white;text-decoration:none;font-weight:bold">${reactivation ? "VER MIS COINCIDENCIAS" : "Ver novedad en VERLO"}</a>
<p style="font-size:12px;color:#777;margin:30px 0 0;line-height:1.5">Este correo es una notificación de VERLO. Si no la esperabas, podés ignorarla.</p>
</td></tr></table></body></html>`,
  }
}

export const VERLO_EMAIL_EVENT_TYPES = {
  tradicionales: Object.keys(traditionalCopy),
  temporarios: Object.keys(temporaryCopy),
  powermarket: Object.keys(powermarketCopy),
} as const
