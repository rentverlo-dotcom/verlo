import { DIRECT_CONTACT_ENABLED } from "@/lib/direct-contact/flow"
import { createClient } from "@supabase/supabase-js"
import { reportWindow, summarizeCommercial, type Row } from "./commercial-funnel"

import { mergeTraditionalPayments } from "./powermarket-accounting"

type Window = ReturnType<typeof reportWindow>

export async function getCommercialData(window: Window, metaRows: Row[], metaOk: boolean) {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!url||!key)return null
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
  // Queries are read-only, bounded, and select no names, contacts or documents.
  const read=async(table:string,fields:string,filter:(q:any)=>any,order="id"):Promise<Row[]>=>{
    const result:Row[]=[]
    for(let from=0;from<10000;from+=1000){
      const {data,error}=await filter(db.from(table).select(fields)).order(order,{ascending:true}).range(from,from+999)
      if(error||!Array.isArray(data))throw new Error("commercial_source_unavailable")
      result.push(...data)
      if(data.length<1000)return result
    }
    throw new Error("commercial_source_limit")
  }
  const period=(column:string)=>(q:any)=>q.gte(column,window.start).lt(column,window.end)
  const milestones=["created_at","owner_completed_at","ready_to_connect_at","tenant_post_visit_decided_at","owner_post_visit_decided_at"]
  if(DIRECT_CONTACT_ENABLED)milestones.push("direct_tenant_viewed_at","direct_owner_viewed_at","direct_tenant_whatsapp_at","direct_owner_whatsapp_at","direct_closing_started_at")
  try{
    const [leads,matches,payments,legacyPolicies,accounting,quotes,applications,identities,signatures]=await Promise.all([
      read("lead_intake","id,role,meta_campaign_id",period("created_at")),
      read("lead_matches","id,tenant_lead_id,owner_lead_id,created_at,owner_completed_at,ready_to_connect_at,tenant_post_visit_decided_at,owner_post_visit_decided_at"+(DIRECT_CONTACT_ENABLED?",direct_tenant_viewed_at,direct_owner_viewed_at,direct_tenant_whatsapp_at,direct_owner_whatsapp_at,direct_closing_started_at":""),
        q=>q.or(milestones.map(c=>"and("+c+".gte."+window.start+","+c+".lt."+window.end+")").join(","))),
      read("lead_payments","id,lead_contract_id,lead_match_id,tenant_lead_id,provider_payment_id,status,currency,amount,approved_at",q=>period("approved_at")(q).eq("status","approved")),
      read("caucion_policies","id,application_id,lead_contract_id,payment_confirmed_at,issued_at",q=>q.or("payment_confirmed_at.lt."+window.end+",issued_at.lt."+window.end)),
      read("powermarket_accounting_operations","id:operation_id,application_id,lead_contract_id:operation_id,payment_confirmed_at,issued_at",q=>q.eq("source","verlo").eq("is_test",false).lt("payment_confirmed_at",window.end),"operation_id"),
      read("caucion_quotes","id,created_at",period("created_at")),
      read("caucion_applications","id,tenant_lead_id,submitted_at",period("submitted_at")),
      read("signatura_tenant_identity_bindings","tenant_user_id,verification_status,verified_at",q=>period("verified_at")(q).eq("verification_status","verified"),"tenant_user_id"),
      read("signatura_contract_signings","id,lead_contract_id,status,completed_at,guarantor_signature_id",q=>period("completed_at")(q).eq("status","completed")),
    ])
    const policies=mergeTraditionalPayments(legacyPolicies,accounting)
    return summarizeCommercial({leads,matches,payments,policies,quotes,applications,identities,signatures,metaRows,metaOk,start:window.start,end:window.end})
  }catch{
    // Missing source means unknown, not zero; never show a partial ROI.
    return null
  }
}
