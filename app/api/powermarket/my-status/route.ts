import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import {initialQuoteEligible} from "@/lib/powermarket/initial-quote"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export async function GET(request:NextRequest){
 try {
  const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/,"")
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const service=process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!token||!url||!anon||!service)return NextResponse.json({ok:false,error:"No autorizado"},{status:401})
  const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:session,error:userError}=await auth.auth.getUser(token)
  const email=session.user?.email?.trim().toLowerCase()
  if(userError||!session.user?.email_confirmed_at||!email)return NextResponse.json({ok:false,error:"No autorizado"},{status:401})
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:leads,error:leadError}=await db.from("lead_intake").select("id").eq("role","tenant").ilike("email",email).limit(250)
  if(leadError)throw leadError
  const ids=(leads||[]).map((row:{id:string})=>row.id)
  if(ids.length===0)return NextResponse.json({ok:true,applications:[]})
  const {data,error}=await db.from("caucion_applications")
   .select("id,status,requested_rent_ars,estimated_expenses_ars,approved_max_total_ars,approved_max_rent_ars,decision_expires_at,submitted_at,decided_at,created_at,initial_quote_required,initial_quote_id,initial_quote_amount_ars,initial_quote_status,initial_quote_valid_until,initial_quote_offered_at,initial_quote_decided_at")
   .in("tenant_lead_id",ids).neq("status","draft").order("created_at",{ascending:false}).limit(100)
  if(error)throw error
  return NextResponse.json({ok:true,applications:data||[]},{headers:{"Cache-Control":"no-store"}})
 }catch(err){console.error("My caucion status failed",err);return NextResponse.json({ok:false,error:"No se pudo consultar tu caución"},{status:500})}
}

export async function PATCH(request:NextRequest){
 const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}})
 try{
  const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/,"")
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!token||!url||!anon||!service)return reply({error:"No autorizado"},401)
  const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:session,error:userError}=await auth.auth.getUser(token)
  const email=session.user?.email?.trim().toLowerCase()
  if(userError||session.user?.is_anonymous||!session.user?.email_confirmed_at||!email)return reply({error:"No autorizado"},401)
  const body=await request.json().catch(()=>null)
  const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
  if(!uuid.test(String(body?.application_id||""))||!uuid.test(String(body?.quote_id||""))||!["accept","decline"].includes(body?.action))return reply({error:"Petición inválida"},400)
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:app,error:appError}=await db.from("caucion_applications").select("id,status,tenant_lead_id,updated_at,initial_quote_required,initial_quote_id,initial_quote_amount_ars,initial_quote_status,initial_quote_valid_until,initial_quote_offered_at,initial_quote_decided_at").eq("id",body.application_id).maybeSingle()
  if(appError)throw appError
  if(!app)return reply({error:"Solicitud no disponible"},404)
  const {data:lead,error:leadError}=await db.from("lead_intake").select("email,role").eq("id",app.tenant_lead_id).maybeSingle()
  if(leadError)throw leadError
  if(lead?.role!=="tenant"||String(lead.email||"").trim().toLowerCase()!==email)return reply({error:"No autorizado"},403)
  const next=body.action==="accept"?"accepted":"declined"
  if(app.initial_quote_id!==body.quote_id)return reply({error:"La cotización cambió. Actualizá Mi VERLO."},409)
  if(app.initial_quote_status===next)return reply({ok:true,application:{id:app.id,initial_quote_status:next,initial_quote_decided_at:app.initial_quote_decided_at}})
  const now=new Date().toISOString()
  if(!initialQuoteEligible(app.status)||app.initial_quote_status!=="offered"||!app.initial_quote_valid_until||Date.parse(app.initial_quote_valid_until)<=Date.now())return reply({error:"Esta cotización ya no está disponible."},409)
  const {data:changed,error:saveError}=await db.from("caucion_applications").update({initial_quote_status:next,initial_quote_decided_at:now,updated_at:now}).eq("id",app.id).eq("updated_at",app.updated_at).eq("status",app.status).eq("initial_quote_id",body.quote_id).eq("initial_quote_status","offered").gt("initial_quote_valid_until",now).select("id,initial_quote_status,initial_quote_decided_at").maybeSingle()
  if(saveError)throw saveError
  if(!changed)return reply({error:"La cotización cambió. Actualizá Mi VERLO."},409)
  return reply({ok:true,application:changed})
 }catch(e){console.error("Initial quote response failed",e);return reply({error:"No pudimos registrar tu respuesta."},500)}
}
