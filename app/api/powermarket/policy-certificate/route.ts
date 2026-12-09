import { NextRequest, NextResponse } from "next/server"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { createHash, randomUUID } from "node:crypto"
import { getPowerMarketOperationApproval } from "@/lib/powermarket/operation-approval"
import { notifyLeadOnce } from "@/lib/lead-notifications"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const BUCKET = "tenant-documents"
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const reply = (body:object,status=200) => NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
const certificateKey = (reviewId:string) => "powermarket:certificate:"+reviewId
const certificatePathPrefix = (applicationId:string,contractId:string,reviewId:string) =>
  `powermarket/certificates/${applicationId}/${contractId}/${reviewId}/`

function clients(){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const service=process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!url||!anon||!service)throw new Error("Supabase unavailable")
  const opts={auth:{persistSession:false,autoRefreshToken:false}}
  return {auth:createClient(url,anon,opts),db:createClient(url,service,opts)}
}
async function requirePartner(req:NextRequest){
  const token=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim()
  if(!token)return null
  const {auth,db}=clients()
  const {data,error}=await auth.auth.getUser(token)
  if(error||!data.user?.id||!data.user.email_confirmed_at)return null
  const {data:partner,error:partnerError}=await db.from("caucion_partner_users")
    .select("active").eq("partner","powermarket").eq("user_id",data.user.id).maybeSingle()
  if(partnerError||!partner?.active)return null
  return {db,operatorId:data.user.id}
}
async function currentApprovedReview(db:SupabaseClient,reviewId:string){
  const {data:review,error:reviewError}=await db.from("caucion_contract_reviews")
    .select("id,application_id,lead_contract_id,contract_content_sha256,status")
    .eq("id",reviewId).maybeSingle()
  if(reviewError||!review||review.status==="superseded")return null
  const {data:contract,error:contractError}=await db.from("lead_contracts")
    .select("id,tenant_lead_id,owner_lead_id,content")
    .eq("id",review.lead_contract_id).maybeSingle()
  const {data:application,error:appError}=await db.from("caucion_applications")
    .select("id,tenant_lead_id").eq("id",review.application_id).maybeSingle()
  if(contractError||appError||!contract||!application||
    application.tenant_lead_id!==contract.tenant_lead_id||
    !contract.content||createHash("sha256").update(contract.content,"utf8").digest("hex")!==review.contract_content_sha256)
    return null
  const approval=await getPowerMarketOperationApproval(db,{
    applicationId:review.application_id,contractId:contract.id,contractContent:contract.content
  })
  if(!approval.allowed||approval.reviewId!==review.id)return null
  return {review,contract,application}
}
async function readCertificate(db:SupabaseClient,applicationId:string,contractId:string,reviewId:string){
  const {data:event,error}=await db.from("caucion_events")
    .select("event_key,event_type,payload,actor_user_id")
    .eq("application_id",applicationId).eq("event_key",certificateKey(reviewId))
    .eq("event_type","certificate_uploaded").maybeSingle()
  if(error)throw error
  const path=event?.payload?.private_pdf_key
  if(!event?.actor_user_id||event.payload?.review_id!==reviewId||
    event.payload?.contract_id!==contractId||typeof path!=="string"||
    !path.startsWith(certificatePathPrefix(applicationId,contractId,reviewId))||!path.endsWith(".pdf"))
    return null
  return path
}
async function privateBucket(db:SupabaseClient){
  const {data,error}=await db.storage.getBucket(BUCKET)
  return !error&&data&&!data.public
}

/** One PDF, one click. The existing PowerMarket approval is the only commercial gate. */
export async function POST(req:NextRequest){
  try{
    const ctx=await requirePartner(req)
    if(!ctx)return reply({ok:false,error:"Operador PowerMarket no autorizado"},403)
    const form=await req.formData()
    const reviewId=String(form.get("review_id")||"")
    const file=form.get("certificate")
    if(!UUID.test(reviewId)||!(file instanceof File)||file.size<100||
      file.size>12*1024*1024||file.type!=="application/pdf")
      return reply({ok:false,error:"Seleccioná un PDF válido (máximo 12 MB)"},400)
    const op=await currentApprovedReview(ctx.db,reviewId)
    if(!op)return reply({ok:false,error:"La operación o la versión del contrato no están aprobadas"},409)
    if(await readCertificate(ctx.db,op.application.id,op.contract.id,reviewId))
      return reply({ok:false,error:"El certificado ya fue adjuntado. No se puede reemplazar desde este formulario."},409)
    if(!(await privateBucket(ctx.db)))return reply({ok:false,error:"Almacenamiento privado no disponible"},503)
    const bytes=Buffer.from(await file.arrayBuffer())
    if(bytes.subarray(0,5).toString("ascii")!=="%PDF-")
      return reply({ok:false,error:"El archivo no contiene un PDF válido"},400)
    const key=certificatePathPrefix(op.application.id,op.contract.id,reviewId)+randomUUID()+".pdf"
    const {error:uploadError}=await ctx.db.storage.from(BUCKET)
      .upload(key,bytes,{contentType:"application/pdf",upsert:false})
    if(uploadError)return reply({ok:false,error:"No se pudo guardar el certificado"},503)
    const {error:eventError}=await ctx.db.from("caucion_events").insert({
      application_id:op.application.id,event_key:certificateKey(reviewId),
      event_type:"certificate_uploaded",actor_user_id:ctx.operatorId,
      payload:{review_id:reviewId,contract_id:op.contract.id,private_pdf_key:key,
        sha256:createHash("sha256").update(bytes).digest("hex")}
    })
    if(eventError){
      await ctx.db.storage.from(BUCKET).remove([key])
      return reply({ok:false,error:eventError.code==="23505"
        ?"El certificado ya está adjuntado":"No se pudo registrar el certificado"},409)
    }
    // A document becoming available is a new event, not another approval.
    // Email/push are independent and idempotent; failure never discards the PDF.
    for(const [role,leadId] of [["tenant",op.contract.tenant_lead_id],
                               ["owner",op.contract.owner_lead_id]] as const){
      try{
        await notifyLeadOnce({
          eventKey:"powermarket_certificate_uploaded:"+reviewId+":"+role,
          eventType:"powermarket_certificate_uploaded",
          leadId,entityType:"contract",entityId:op.contract.id,
          title:"Certificado de caución disponible",
          body:"PowerMarket adjuntó el certificado de caución de tu alquiler. Ya podés verlo desde Mi VERLO, dentro de tu contrato.",
          url:"/mi-verlo",skipWhatsApp:true,
        })
      }catch(error){
        console.error("PowerMarket certificate notification failed",{role,type:error instanceof Error?error.name:"unknown"})
      }
    }
    return reply({ok:true,certificate_available:true})
  }catch(e){
    console.error("PowerMarket certificate upload failed",e instanceof Error?e.name:"unknown")
    return reply({ok:false,error:"No se pudo adjuntar el certificado"},500)
  }
}

/** An immutable private PDF annex: only the contract's tenant/owner can open it. */
export async function GET(req:NextRequest){
  try{
    const token=String(req.nextUrl.searchParams.get("token")||"")
    if(!token||token.length>500)return reply({ok:false,error:"Acceso inválido"},400)
    const {db}=clients()
    const {data:access,error:accessError}=await db.from("lead_contract_access_tokens")
      .select("contract_id,lead_id,role,revoked_at,expires_at")
      .eq("token",token).maybeSingle()
    if(accessError||!access||access.revoked_at||
      (access.expires_at&&Date.parse(access.expires_at)<=Date.now())||
      !["tenant","owner"].includes(access.role))
      return reply({ok:false,error:"Acceso inválido o vencido"},403)
    const {data:contract,error:contractError}=await db.from("lead_contracts")
      .select("id,tenant_lead_id,owner_lead_id").eq("id",access.contract_id).maybeSingle()
    if(contractError||!contract||
      (access.role==="tenant"?contract.tenant_lead_id:contract.owner_lead_id)!==access.lead_id)
      return reply({ok:false,error:"Este contrato no te corresponde"},403)
    const {data:reviews,error:reviewError}=await db.from("caucion_contract_reviews")
      .select("id,application_id").eq("lead_contract_id",contract.id)
      .neq("status","superseded").order("version",{ascending:false}).limit(2)
    if(reviewError)throw reviewError
    if(!reviews?.length)return reply({ok:false,available:false},404)
    for(const review of reviews){
      const op=await currentApprovedReview(db,review.id)
      if(!op)continue
      const key=await readCertificate(db,op.application.id,contract.id,review.id)
      if(!key)continue
      if(!(await privateBucket(db)))return reply({ok:false,error:"Archivo privado no disponible"},503)
      const {data:signed,error:signedError}=await db.storage.from(BUCKET).createSignedUrl(key,60)
      if(signedError||!signed?.signedUrl)return reply({ok:false,error:"No se pudo abrir el certificado"},503)
      return reply({ok:true,available:true,url:signed.signedUrl,expires_seconds:60})
    }
    return reply({ok:false,available:false,error:"Certificado de caución pendiente"},404)
  }catch(e){
    console.error("PowerMarket certificate download failed",e instanceof Error?e.name:"unknown")
    return reply({ok:false,error:"No se pudo consultar el certificado"},500)
  }
}
