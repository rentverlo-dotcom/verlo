import { DIRECT_CONTACT_ENABLED } from "@/lib/direct-contact/flow"
import { createClient } from "@supabase/supabase-js"
import { getSignaturaDocument } from "@/lib/signatura/client"
import { signaturaEnvironment } from "@/lib/signatura/availability"
import { notifyDirectReady } from "@/lib/direct-contact/notify-ready"
import { notifyLeadOnce } from "@/lib/lead-notifications"

/**
 * Runs after an authenticated, persisted Signatura webhook.
 * Never trusts the webhook alone and never creates a billable Signatura document.
 * Provider-reported biometric BI.validated=true is mandatory.
 */
export async function reconcileSignaturaIdentityWebhook(documentId: string): Promise<void> {
  if (!signaturaEnvironment()) return
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("signatura_reconcile_config_missing")
  const db = createClient(url, key, { auth: { autoRefreshToken:false, persistSession:false } })
  const { data: binding, error: bindingError } = await db.from("signatura_tenant_identity_bindings")
    .select("tenant_user_id,signatura_document_id,signatura_signature_id,verification_status")
    .eq("signatura_document_id", documentId).maybeSingle()
  if (bindingError) throw bindingError
  if (!binding?.signatura_signature_id) return // Could be a contract document, not an identity declaration.

  const { data: signedEvent, error: eventError } = await db.from("signatura_webhook_events")
    .select("id").eq("document_id",documentId)
    .eq("signature_id",binding.signatura_signature_id).eq("notification_action","DS")
    .limit(1).maybeSingle()
  if (eventError) throw eventError
  if (!signedEvent) return

  if (binding.verification_status !== "verified") {
    const doc = await getSignaturaDocument(documentId)
    const signer = doc.signatures?.find(s => s.id === binding.signatura_signature_id) as
      | { status?:string; validations?: { BI?: { validated?:boolean } } } | undefined
    if (doc.id !== documentId || doc.status !== "CO" ||
        signer?.status !== "CO" || signer?.validations?.BI?.validated !== true) return
    const now = new Date().toISOString()
    const { error: updateError } = await db.from("signatura_tenant_identity_bindings")
      .update({verification_status:"verified",verified_at:now,updated_at:now})
      .eq("tenant_user_id",binding.tenant_user_id)
      .eq("signatura_document_id",documentId)
      .eq("signatura_signature_id",binding.signatura_signature_id)
      .eq("verification_status","pending")
    if (updateError) throw updateError
  }

  const { data: signerUser, error: userError } = await db.auth.admin.getUserById(binding.tenant_user_id)
  if (userError || !signerUser?.user?.email) throw new Error("verified_signer_user_missing")
  const { data: tenantLeads, error: leadsError } = await db.from("lead_intake")
    .select("id").eq("role","tenant").eq("intent","tenant_search")
    .ilike("email",signerUser.user.email.trim())
  if (leadsError) throw leadsError
  const ids = (tenantLeads||[]).map(l=>l.id)
  if (!ids.length) return
  const matchQuery = db.from("lead_matches")
    .select("id,tenant_lead_id,owner_lead_id,tenant_verified_at")
    .in("tenant_lead_id",ids)
    .in("status",["new","reviewed","contacted"])
  const {data:matches,error:matchError}=await (DIRECT_CONTACT_ENABLED ? matchQuery : matchQuery.not("tenant_interest_at","is",null))
  if (matchError) throw matchError
  for (const match of matches||[]) {
    if (!match.tenant_verified_at) {
      const { error } = await db.from("lead_matches")
        .update({tenant_verified_at:new Date().toISOString()})
        .eq("id",match.id).eq("tenant_lead_id",match.tenant_lead_id)
        .is("tenant_verified_at",null)
      if (error) throw error
    }
    if (DIRECT_CONTACT_ENABLED) {
      try { await notifyDirectReady(db,{matchId:match.id}) } catch { console.error("direct_ready_check_failed",match.id) }
      continue
    }
    try {
      await notifyLeadOnce({
        eventKey:"signatura_tenant_verified:owner:"+match.id,
        eventType:"tenant_verification_submitted",
        leadId:match.owner_lead_id,entityType:"match",entityId:match.id,
        title:"VERLO · Candidato validado",
        body:DIRECT_CONTACT_ENABLED ? "Un inquilino compatible validó su identidad. Entrá a Mi VERLO para ver el estado del contacto por WhatsApp." : "Un inquilino validó su identidad con Signatura. Entrá a Mi VERLO para revisar su interés.",
        url:"https://verlo.lat/mi-verlo",
      })
    } catch (error) {
      // Never mark an email delivered if the notification provider rejected it.
      console.error("signatura_owner_notification_failed",{matchId:match.id,error})
    }
  }
}
