import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { canAccessCommercial, isCommercialLead, norm } from '@/lib/admin/commercial-followup'
import { parseCommercialMail, escapeMailPattern } from '@/lib/admin/commercial-mail'
import { sendZohoEmail } from '@/lib/email'
import { qaProvidersDisabled } from '@/lib/qa/provider-guard'

export const runtime='nodejs'
export const dynamic='force-dynamic'
export const maxDuration=30
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})

export async function POST(req:NextRequest){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL, anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, key=process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!url||!anon||!key||qaProvidersDisabled())return json({error:'Envío no disponible en este entorno'},503)
  const authorization=req.headers.get('authorization')||''
  if(!authorization.startsWith('Bearer '))return json({error:'Iniciá sesión'},401)
  const options={auth:{persistSession:false,autoRefreshToken:false}}
  const {data,error}=await createClient(url,anon,options).auth.getUser(authorization.slice(7).trim())
  if(error||!data.user)return json({error:'Sesión inválida'},401)
  if(!canAccessCommercial(data.user,process.env.VERLO_COMMERCIAL_EMAILS))return json({error:'No tenés acceso comercial'},403)
  const sender=process.env.ZOHO_SMTP_USER?.trim()
  if(!sender||!process.env.ZOHO_SMTP_PASS)return json({error:'La cuenta de correo no está configurada'},503)
  let payload:unknown
  try{payload=await req.json()}catch{return json({error:'Mensaje inválido'},400)}
  const mail=parseCommercialMail(payload)
  if(!mail)return json({error:'Revisá el destinatario, asunto y mensaje'},400)
  const db=createClient(url,key,options)
  const {data:leads,error:lookupError}=await db.from('lead_intake').select('id,email').ilike('email',escapeMailPattern(mail.to)).order('created_at',{ascending:false}).limit(100)
  if(lookupError)return json({error:'No se pudo verificar el destinatario'},503)
  const lead=leads?.find(l=>norm(l.email)===mail.to&&isCommercialLead(l))
  if(!lead)return json({error:'El destinatario no pertenece a un contacto comercial válido'},403)
  const eventKey='commercial-manual-'+randomUUID()
  const result=await sendZohoEmail(mail.to,mail.subject,mail.body,'https://verlo.lat',eventKey,{commercialPlainText:true})
  if(!result.ok){
    console.warn('Commercial SMTP failed',eventKey)
    return json({error:'Zoho no confirmó el envío. Revisá Enviados antes de volver a intentarlo.'},502)
  }
  const now=new Date().toISOString()
  const {error:logError}=await db.from('lead_email_events').insert({event_key:eventKey,lead_id:lead.id,email:mail.to,subject:mail.subject,body:mail.body,url:'https://verlo.lat',status:'sent',sent_at:now,updated_at:now,provider_id:result.provider_id})
  if(logError)console.warn('Commercial mail accepted but tracking failed',eventKey)
  return json({ok:true,from:sender,trackingSaved:!logError})
}
