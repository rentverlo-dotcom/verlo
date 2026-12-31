// Opt-in only. Preview deployments using the production database must never
// enable the new flow. Migrate and test against the isolated QA project first.
export const DIRECT_CONTACT_ENABLED = process.env.NEXT_PUBLIC_VERLO_DIRECT_CONTACT === "true" &&
  process.env.NEXT_PUBLIC_SUPABASE_URL === "https://anptswspguyotnasoacq.supabase.co"
export const CONTACT_CONSENT_VERSION = "2026-12-31-v1"

export const CONTACT_CONSENT_COPY = {
  owner: "Acepto compartir mi número de WhatsApp exclusivamente con inquilinos compatibles cuya identidad haya sido validada por VERLO, para que puedan contactarme por el alquiler.",
  tenant: "Acepto compartir mi número de WhatsApp con propietarios compatibles con mi búsqueda, una vez que VERLO haya validado mi identidad, para que puedan contactarme por el alquiler.",
} as const

export const PUSH_CONSENT_COPY = "Quiero activar las notificaciones para enterarme de nuevos matches y novedades de mis alquileres. También recibiré estas novedades por email."

type MatchGate = { direct_closing_started_at?: string | null; ready_to_connect_at?: string | null; tenant_post_visit_decision?: string | null; owner_post_visit_decision?: string | null }
export function closingOpened(match: MatchGate) {
  return Boolean(match.direct_closing_started_at || (match.ready_to_connect_at && (!DIRECT_CONTACT_ENABLED || closingStarted(match))))
}
export function closingStarted(match: MatchGate) {
  return Boolean(match.direct_closing_started_at || (match.tenant_post_visit_decision === "yes" && match.owner_post_visit_decision === "yes"))
}
export const DIRECT_MATCH_SELECT = DIRECT_CONTACT_ENABLED ? ",direct_closing_started_at" : ""

// Argentine numbers saved by our forms may be local or international.
export function directWhatsAppNumber(value: unknown): string | null {
  const digits = String(value ?? "").replace(/\D/g, "")
  if (/^549[1-9]\d{9}$/.test(digits)) return digits
  if (/^54[1-9]\d{9}$/.test(digits)) return "549" + digits.slice(2)
  if (/^[1-9]\d{9}$/.test(digits)) return "549" + digits
  return null
}

// Type the conditional projection without pretending that dynamic SQL syntax
// is a Supabase literal schema. All fields below are existing match columns.
export type ClosingMatchRow = NonNullable<MatchGate> & {
  id:string; tenant_lead_id:string; owner_lead_id:string; created_at:string;
  score:number; status:string; reasons:Record<string,unknown>|null;
  tenant_verified_at:string|null; tenant_interest_at:string|null; owner_interest_at:string|null;
  introduced_at:string|null; tenant_paid_at:string|null;
  tenant_post_visit_decided_at:string|null; owner_post_visit_decided_at:string|null;
}
