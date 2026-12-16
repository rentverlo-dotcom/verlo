import {NextRequest,NextResponse} from 'next/server'
import {createClient} from '@supabase/supabase-js'

export const runtime='nodejs'
export const dynamic='force-dynamic'
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
const emailRe=/^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function POST(req:NextRequest){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!url||!key)return json({ok:false,error:'Acceso temporalmente no disponible'},503)
 let body:unknown
 try{body=await req.json()}catch{return json({ok:false,error:'Solicitud inválida'},400)}
 const email=String((body as {email?:unknown})?.email||'').trim().toLowerCase()
 if(email.length>320||!emailRe.test(email))return json({ok:false,error:'Ingresá un email válido'},400)
 const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
 // Only a lead that actually registered can create an Auth account.
 // Do not expose the contact records or report whether an email is registered.
 const {data:leads,error:leadError}=await admin.from('lead_intake')
  .select('id,email,full_name,phone_normalized,phone,role,intent,created_at')
  .ilike('email',email.replace(/[\\%_]/g, ch => `\\${ch}`))
  .order('created_at',{ascending:false}).limit(100)
 if(leadError)return json({ok:false,error:'No pudimos validar el acceso'},503)
 const lead=(leads||[]).find(l=>String(l.email||'').trim().toLowerCase()===email)
 const genericSuccess=()=>json({ok:true,message:'Si tu email está registrado, recibirás un enlace de acceso.'})
 const metadata=lead?{
  source:'lead_activation',lead_id:lead.id,
  full_name:lead.full_name||'',role:lead.role||'',
  phone:lead.phone_normalized||lead.phone||'',intent:lead.intent||''
 }:undefined
 // Supabase verifies email ownership through the one-time link.
 // This replaces the login's signup-disabled branch for *all* registered people.
 const {error}=await admin.auth.signInWithOtp({
  email,options:{
   // Existing Auth-only accounts (guarantors, partner users) must
   // still receive links. Unknown addresses cannot create accounts here.
   shouldCreateUser:Boolean(lead),
   emailRedirectTo:'https://verlo.lat/auth/callback',
   data:metadata
  }
 })
 if(error){
  // Preserve a non-enumerating response for unregistered email addresses.
  if(!lead){
   if(!['otp_disabled','user_not_found','signup_disabled','email_not_found'].includes(error.code||'')) console.error('existing account access request failed:',error.code||'unknown')
   return genericSuccess()
  }
  const status=(error as {status?:number}).status
  if(status===429)return json({ok:false,error:'Se alcanzó el límite temporal de correos. No solicites más enlaces por ahora.'},429)
  console.error('registered lead access request failed:',error.code||error.message)
  return json({ok:false,error:'No pudimos enviar el acceso. Intentá nuevamente más tarde.'},502)
 }
 return genericSuccess()
}
