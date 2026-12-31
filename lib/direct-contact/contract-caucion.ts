import type { SupabaseClient } from "@supabase/supabase-js"
import { DIRECT_CONTACT_ENABLED } from "./flow"

/** For the new flow, the guarantee belongs to THIS contract, never merely to
 * the tenant. Preserve the legacy lookup for contracts not migrated. */
export async function readContractCaucion(
  db:SupabaseClient, contractId:string, tenantLeadId:string, fields:string,
  legacy: {include?:string[];exclude?:string[]} = {},
):Promise<{data: Record<string,any>[] | null;error:unknown}> {
  let selected:string|null=null
  if(DIRECT_CONTACT_ENABLED){
    const {data:contract,error}=await db.from("lead_contracts")
      .select("direct_guarantee_mode,direct_caucion_application_id,tenant_lead_id")
      .eq("id",contractId).maybeSingle()
    if(error||!contract||contract.tenant_lead_id!==tenantLeadId)return {data:null,error:error||new Error("contract_caucion_scope_unavailable")}
    if(contract.direct_guarantee_mode==="personal")return {data:[],error:null}
    if(contract.direct_guarantee_mode==="powermarket"){
      if(!contract.direct_caucion_application_id)return {data:null,error:new Error("contract_caucion_missing")}
      selected=contract.direct_caucion_application_id
    }
  }
  let query=db.from("caucion_applications").select<string,Record<string,any>>(fields).eq("tenant_lead_id",tenantLeadId)
  if(selected)query=query.eq("id",selected)
  else {
    if(legacy.include)query=query.in("status",legacy.include)
    for(const excluded of legacy.exclude??[])query=query.neq("status",excluded)
  }
  const result=await query.order("created_at",{ascending:false}).limit(2)
  if(selected&&!result.error&&result.data?.length!==1)return {data:null,error:new Error("contract_caucion_scope_mismatch")}
  return result
}
