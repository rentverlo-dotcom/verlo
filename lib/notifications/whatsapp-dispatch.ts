import { after } from "next/server"
import { supabaseAdmin } from "@/lib/supabase/admin"
import { sendCloudTemplate, whatsappEnabled, whatsappTemplate } from "@/lib/notifications/whatsapp-cloud"

type Input = { area: string; eventType: string; eventKey: string; recipientEmail: string | null | undefined; recipientRole: string; occurredAt?: string }

/** Called only from committed, current business events. Never replay old events. */
export async function scheduleWhatsApp(input: Input) {
  if (!whatsappEnabled() || !["tenant", "owner"].includes(input.recipientRole)) return
  const template = whatsappTemplate(input.area, input.eventType)
  const email = (input.recipientEmail || "").trim().toLowerCase()
  if (!template || !email || email.endsWith("@example.com") || !input.eventKey) return
  try {
    const { data: consent, error } = await supabaseAdmin.from("verlo_whatsapp_consents")
      .select("user_id,wa_id,enabled_at").eq("email", email).not("enabled_at", "is", null)
      .not("wa_id", "is", null).is("revoked_at", null).maybeSingle()
    if (error || !consent?.wa_id) return
    const occurred = input.occurredAt ? Date.parse(input.occurredAt) : Date.now()
    if (!Number.isFinite(occurred) || occurred < Date.parse(consent.enabled_at) ||
        Date.now() - occurred > 60 * 60_000) return
    const { data: inserted, error: insertError } = await supabaseAdmin.from("verlo_whatsapp_deliveries")
      .insert({ user_id: consent.user_id, event_key: input.eventKey, event_type: input.eventType,
        area: input.area, template, status: "pending" }).select("id").single()
    if (insertError || !inserted) return // UNIQUE(user_id,event_key) is the claim.
    after(async () => {
      try {
        // Re-read consent immediately before sending, including opt-out and number changes.
        const { data: current } = await supabaseAdmin.from("verlo_whatsapp_consents")
          .select("wa_id,enabled_at,revoked_at").eq("user_id", consent.user_id).maybeSingle()
        if (!whatsappEnabled() || !current?.wa_id || current.revoked_at ||
            current.wa_id !== consent.wa_id || current.enabled_at !== consent.enabled_at) {
          await supabaseAdmin.from("verlo_whatsapp_deliveries").update({ status: "cancelled" }).eq("id", inserted.id)
          return
        }
        const { data: claim } = await supabaseAdmin.from("verlo_whatsapp_deliveries")
          .update({ status: "processing" }).eq("id", inserted.id).eq("status", "pending").select("id").maybeSingle()
        if (!claim) return
        const result = await sendCloudTemplate(current.wa_id, template)
        await supabaseAdmin.from("verlo_whatsapp_deliveries").update({
          status: result.status, provider_id: result.providerId || null,
          last_error: result.error || null, updated_at: new Date().toISOString(),
        }).eq("id", inserted.id).eq("status", "processing")
      } catch { console.error("VERLO WhatsApp dispatch uncertain") }
    })
  } catch { console.error("VERLO WhatsApp capture unavailable") }
}
