import { NextRequest,NextResponse } from "next/server"
import { dispatchPowerMarketNotifications } from "@/lib/powermarket/dispatch-notifications"
import { createClient } from "@supabase/supabase-js"
import { verifyCaucionLead } from "@/lib/powermarket/lead-token"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export async function POST(req:NextRequest){
 try{
  const body=await req.json().catch(()=>null)
  const leadId=verifyCaucionLead(String(body?.access||""))
  if(!leadId)return NextResponse.json({error:"Enlace inválido o vencido"},{status:401})
  const rent=Number(body?.rent), expenses=Number(body?.expenses),income=Number(body?.income),months=Number(body?.months),coIncome=body?.coIncome==null||body?.coIncome===""?null:Number(body.coIncome)
  const employment=String(body?.employment||"")
  const hasCo=body?.hasCo===true
  // Old cached forms remain accepted; the current form requires declared DNI.
  const dni=typeof body?.dni==="string"?body.dni.trim():null
  if(dni!==null&&!/^[0-9]{6,9}$/.test(dni))return NextResponse.json({error:"Ingresá un DNI de 6 a 9 dígitos"},{status:400})
  const cuitCuil=String(body?.cuitCuil||"").replace(/[^0-9]/g,"")
  const validateCuitCuil=(digits:string)=>{
    if(!/^[0-9]{11}$/.test(digits))return false
    const weights=[5,4,3,2,7,6,5,4,3,2]
    const sum=weights.reduce((total,weight,index)=>total+Number(digits[index])*weight,0)
    const mod=11-(sum%11)
    if(mod===10)return false
    const check=mod===11?0:mod
    return Number(digits[10])===check
  }
  if(!validateCuitCuil(cuitCuil))
    return NextResponse.json({error:"Ingresá un CUIT/CUIL válido de 11 dígitos"},{status:400})
  if(![rent,expenses,income,months].every(Number.isFinite)||rent<=0||expenses<0||income<0||!Number.isInteger(months)||months<1||months>120||!["salary_receipt","monotributo","self_employed","other_formal","none"].includes(employment)||hasCo&&(!Number.isFinite(coIncome)||coIncome<0)||coIncome!==null&&(!Number.isFinite(coIncome)||coIncome<0)||body?.consent!==true)
   return NextResponse.json({error:"Completá todos los datos y autorizá el tratamiento de la solicitud"},{status:400})
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!url||!key)throw new Error("Supabase missing")
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:lead,error:leadError}=await db.from("lead_intake").select("id,role,intent").eq("id",leadId).single()
  if(leadError||lead?.role!=="tenant"||lead?.intent!=="tenant_search")return NextResponse.json({error:"Solicitud no autorizada"},{status:403})
  const {data:existing,error:lookupError}=await db.from("caucion_applications").select("id,applicant_cuit_cuil").eq("tenant_lead_id",leadId).limit(1)
  if(lookupError)throw lookupError
  if(existing?.length){
    const current=String(existing[0].applicant_cuit_cuil||"").replace(/[^0-9]/g,"")
    if(current && current!==cuitCuil)
      return NextResponse.json({error:"La solicitud ya tiene otro CUIT/CUIL registrado. Contactá a VERLO para corregirlo."},{status:409})
    if(!current){
      const {data:updated,error:updateError}=await db.from("caucion_applications")
        .update({applicant_cuit_cuil:cuitCuil})
        .eq("id",existing[0].id).is("applicant_cuit_cuil",null)
        .select("id").maybeSingle()
      if(updateError)throw updateError
      if(!updated){
        const {data:rechecked,error:checkError}=await db.from("caucion_applications")
          .select("applicant_cuit_cuil").eq("id",existing[0].id).single()
        if(checkError)throw checkError
        if(String(rechecked?.applicant_cuit_cuil||"").replace(/[^0-9]/g,"")!==cuitCuil)
          return NextResponse.json({error:"El CUIT/CUIL fue actualizado desde otra sesión. Contactá a VERLO."},{status:409})
      }
    }
    return NextResponse.json({ok:true,already_submitted:true,application_id:existing[0].id})
  }
  const {data,error}=await db.from("caucion_applications").insert({
   tenant_lead_id:leadId,applicant_dni:dni,applicant_cuit_cuil:cuitCuil,requested_rent_ars:rent,estimated_expenses_ars:expenses,duration_months:months,monthly_income_ars:income,
   employment_type:employment,has_co_tenant:hasCo,co_tenant_income_ars:hasCo?coIncome:null,
   status:"submitted",initial_quote_required:true,submitted_at:new Date().toISOString(),consent_at:new Date().toISOString(),consent_version:"powermarket-v1"
  }).select("id").single()
  if(error?.code==="23505"){
   // A simultaneous submit may already have committed this tenant's request.
   // Return the durable existing ID rather than reporting an error or creating
   // a second application. The unique DB index is the final concurrency guard.
   const {data:duplicate,error:duplicateError}=await db.from("caucion_applications")
    .select("id").eq("tenant_lead_id",leadId).limit(1)
   if(duplicateError)throw duplicateError
   if(duplicate?.[0]?.id)return NextResponse.json({
    ok:true,already_submitted:true,application_id:duplicate[0].id
   })
   return NextResponse.json({error:"La solicitud se está procesando; reintentá"},{status:409})
  }
  if(error)throw error
  const {error:eventError}=await db.from("caucion_events").insert({application_id:data.id,event_key:`caucion:submitted:${data.id}`,event_type:"application_submitted",payload:{source:"verlo_tenant_optin"}})
  if(eventError)console.error("PowerMarket event logging failed",eventError)
  await dispatchPowerMarketNotifications({ table: "caucion_applications", id: data.id, status: "submitted" })
  return NextResponse.json({ok:true,application_id:data.id})
 }catch(e){console.error("PowerMarket application create failed",e);return NextResponse.json({error:"No pudimos guardar la solicitud"},{status:500})}
}
