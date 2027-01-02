export const OWNER_CONTACT_CONSENT_COPY = "Acepto compartir mi número de WhatsApp exclusivamente con inquilinos compatibles cuya identidad haya sido validada por VERLO, para que puedan contactarme por el alquiler."
export const OWNER_PUSH_CONSENT_COPY = "Quiero activar las notificaciones para enterarme de nuevos matches y novedades de mis alquileres. También recibiré estas novedades por email."
export const OWNER_CONTACT_CONSENT_VERSION = "2026-12-31-v1"
export function ownerIntakeConsent(body: Record<string,unknown>) {
  if (body.direct_contact_consent !== true) return null
  return {
    direct_contact_consent_at: new Date().toISOString(),
    direct_contact_consent_version: OWNER_CONTACT_CONSENT_VERSION,
    direct_push_requested: body.direct_push_requested === true,
  }
}
