import type { SupabaseClient } from "@supabase/supabase-js"
import { DIRECT_CONTACT_ENABLED } from "@/lib/direct-contact/flow"
import { notifyLeadOnce } from "@/lib/lead-notifications"

export function directReadyCopy(role:"tenant"|"owner") {
  return {title:"VERLO · ¡Ya podés contactar a tu match!",body:role==="owner"
    ? "Entrá a Mi VERLO y coordiná la visita directamente por WhatsApp con el inquilino."
    : "Entrá a Mi VERLO y coordiná la visita directamente por WhatsApp con el dueño de la propiedad."}
}

// Use the established notification ledger for one event per match and recipient.
// QA never sends to customers, even when synthetic dispatch is enabled.
export async function notifyDirectReady(db:SupabaseClient,filter:{matchId?:string;tenantLeadId?:string;leadId?:string}={}) {
  if(!DIRECT_CONTACT_ENABLED || process.env.VERLO_DIRECT_CONTACT_QA_NOTIFY!=="true") return
  const {data,error}=await db.rpc("verlo_direct_ready_matches",{p_match_id:filter.matchId??null,p_tenant_lead_id:filter.tenantLeadId??null,p_lead_id:filter.leadId??null,p_limit:100})
  if(error) throw error
  for(const m of data??[]) {
    // No mixed real/synthetic pair can be notified in QA.
    if(![m.tenant_email,m.owner_email].every(e=>typeof e==="string"&&e.toLowerCase().endsWith("@example.com")))continue
    for(const role of ["tenant","owner"] as const) {
      const leadId=role==="tenant"?m.tenant_lead_id:m.owner_lead_id
      try {
        await notifyLeadOnce({eventKey:"direct_contact_ready:"+m.match_id+":"+leadId,eventType:"tenant_verification_submitted",leadId,entityType:"match",entityId:m.match_id,...directReadyCopy(role),url:"https://verlo.lat/mi-verlo"})
      } catch { console.error("direct_contact_ready_notification_failed",m.match_id,role) }
    }
  }
}
