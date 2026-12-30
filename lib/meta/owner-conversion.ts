import type { SupabaseClient } from "@supabase/supabase-js"
import type { sendMetaCapiLead } from "./capi"

type Owner = {
  id: string
  role: string | null
  intent: string | null
  email: string | null
  phone: string | null
  full_name: string | null
  zone: string | null
  fbclid: string | null
  created_at: string | null
}

export function isDeferredOwnerConversion(role: string | null, intent: string | null) {
  return role === "owner" && intent === "owner_new_listing"
}

// A separate namespace identifies deferred events, not legacy pending Lead rows.
export function ownerConversionEventId(leadId: string) {
  return `verlo_owner_${leadId}`
}

function getCookie(headers: Headers, name: string) {
  return headers.get("cookie")?.split(";").map(part => part.trim())
    .find(part => part.startsWith(name + "="))?.slice(name.length + 1, name.length + 501) || null
}

export async function finalizeOwnerConversion({
  supabase, owner, mediaCount, headers, send,
}: {
  supabase: SupabaseClient
  owner: Owner
  mediaCount: number
  headers: Headers
  send: typeof sendMetaCapiLead
}) {
  if (!isDeferredOwnerConversion(owner.role, owner.intent) || mediaCount < 1) return
  const eventId = ownerConversionEventId(owner.id)
  try {
    // Claim exactly once using the existing ledger and its primary key.
    // completed_at is also the claim marker while the request is in flight.
    // No schema migration, no conversion for historical or suppressed QA leads.
    const { data: claimed, error: claimError } = await supabase.from("lead_meta_events")
      .update({ completed_at: new Date().toISOString() })
      .eq("lead_id", owner.id)
      .eq("event_id", eventId)
      .eq("status", "pending")
      .is("completed_at", null)
      .select("event_id")
      .maybeSingle()
    if (claimError) {
      console.error("owner meta ledger claim failed", claimError.code)
      return
    }
    if (!claimed) return

    let status = "failed"
    let httpStatus: number | null = null
    try {
      const fbc = getCookie(headers, "_fbc") || (owner.fbclid
        ? `fb.1.${Date.parse(owner.created_at || "") || Date.now()}.${owner.fbclid}`
        : null)
      const result = await send({
        eventId,
        eventName: "OwnerLead",
        eventSourceUrl: headers.get("referer") || "https://verlo.lat/propietarios",
        email: owner.email,
        phone: owner.phone,
        fullName: owner.full_name,
        clientIpAddress: headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
        clientUserAgent: headers.get("user-agent"),
        fbp: getCookie(headers, "_fbp"),
        fbc,
        role: owner.role,
        intent: owner.intent,
        zone: owner.zone,
      })
      const response = "response" in result ? result.response as { events_received?: number } | null : null
      status = result.skipped ? "skipped" : result.ok && response?.events_received === 1 ? "sent" : "failed"
      httpStatus = "status" in result ? result.status ?? null : null
    } catch {
      console.error("owner meta capi delivery threw")
    }
    const { error } = await supabase.from("lead_meta_events")
      .update({ status, completed_at: new Date().toISOString(), http_status: httpStatus })
      .eq("lead_id", owner.id)
      .eq("event_id", eventId)
    if (error) console.error("owner meta ledger update failed", error.code)
    if (status === "failed") console.error("owner meta capi delivery failed")
  } catch {
    console.error("owner meta conversion failed")
  }
}
