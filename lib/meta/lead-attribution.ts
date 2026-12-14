// Meta Ads URL parameters used by VERLO: campaign.id, adset.id, ad.id.
const KEYS = ["utm_source","utm_medium","utm_campaign","utm_content","utm_term","fbclid","meta_campaign_id","meta_adset_id","meta_ad_id"] as const

export function resolveLeadAttribution(body: Record<string, unknown>): Record<string, string> {
  const attribution: Record<string, string> = {}
  let params: URLSearchParams | undefined
  try { params = new URL(String(body.event_source_url || "")).searchParams } catch {}
  for (const key of KEYS) {
    const supplied = typeof body[key] === "string" ? body[key] : ""
    const value = (supplied.trim() || params?.get(key) || "").trim().slice(0, 500)
    if (value) attribution[key] = value
  }
  const isMetaPaid = /^(fb|ig|facebook|instagram|meta|an|msg|messenger)$/i.test(attribution.utm_source || "") &&
    /^(paid|paid_social|cpc)$/i.test(attribution.utm_medium || "")
  if (isMetaPaid) {
    for (const [target, source] of [["meta_campaign_id","utm_campaign"],["meta_adset_id","utm_term"],["meta_ad_id","utm_content"]] as const) {
      if (!attribution[target] && /^\d{15,25}$/.test(attribution[source] || "")) attribution[target] = attribution[source]
    }
  }
  return attribution
}
export function deferOwnerLead(input: { requested: unknown; role: unknown; intent: unknown; source: unknown }): boolean {
  return input.requested === true && input.role === "owner" && input.intent === "owner_new_listing" &&
    (input.source === "verlo_home" || input.source === "verlo_propietarios")
}
export function isInternalMetaLead(email: unknown): boolean {
  const value = String(email || "").trim().toLowerCase()
  return value.endsWith("@example.com") || ["juanoddone29@gmail.com","juancho12oddone@gmail.com"].includes(value)
}
export function ownerListingMetaEventId(leadId: string): string {
  return "owner_listing_" + leadId
}
