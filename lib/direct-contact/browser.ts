// Client-only, authenticated reads. No provider creation.
import { supabase } from "@/lib/supabase/client"

export type DirectStatus = {
  own_consent:boolean;counterpart_consent:boolean;tenant_verified:boolean;
  has_phone:boolean;closing_started:boolean;can_personal:boolean;can_powermarket:boolean;
  identity_requested?:boolean;help_requested?:string|null;whatsapp_opened_at?:string|null
}

export async function directContactStatus(matchId:string):Promise<DirectStatus>{
  return directContactCall(matchId,"status")
}
export async function directContactCall(matchId:string,action:"status"|"start",extra:Record<string,unknown>={}){
  const {data:{session}}=await supabase.auth.getSession()
  if(!session)throw new Error("Ingresá a Mi VERLO para continuar.")
  const response=await fetch("/api/direct-contact",{
    method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},
    body:JSON.stringify({match_id:matchId,action,...extra}),cache:"no-store"
  })
  const result=await response.json().catch(()=>({}))
  if(!response.ok||!result.ok)throw new Error(result.error||"No pudimos cargar el alquiler. Intentá nuevamente.")
  return result
}
