import {NextRequest,NextResponse} from 'next/server'
import {createClient} from '@supabase/supabase-js'
import {requestAccessEmail,recordAccessLookupFailure} from '@/lib/auth/access-email'

export const runtime='nodejs'
export const dynamic='force-dynamic'
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
const emailRe=/^[^\s@]+@[^\s@]+\.[^\s@]+$/
// Private/operator accounts retain their existing creation restrictions.
const privateEmails=new Set(['juanoddone29@gmail.com','juanmanueloddone74@gmail.com','aedevincenzi@gmail.com','mpagoto@pmb.com.ar'])

export async function POST(req:NextRequest){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!url||!key)return json({ok:false,error:'Acceso temporalmente no disponible'},503)
 let body:unknown
 try{body=await req.json()}catch{return json({ok:false,error:'Solicitud inválida'},400)}
 const email=String((body as {email?:unknown})?.email||'').trim().toLowerCase()
 if(email.length>320||!emailRe.test(email))return json({ok:false,error:'Ingresá un email válido'},400)
 const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
 const {data:leads,error:leadError}=await admin.from('lead_intake')
  .select('id,email,full_name,phone_normalized,phone,role,intent,created_at')
  .ilike('email',email.replace(/[\\%_]/g, ch => `\\${ch}`))
  .order('created_at',{ascending:false}).limit(100)
 if(leadError){await recordAccessLookupFailure(admin,email,'login');return json({ok:false,error:'No pudimos validar el acceso'},503)}
 const lead=(leads||[]).find(l=>String(l.email||'').trim().toLowerCase()===email)
 const metadata=lead?{
  source:'lead_activation',lead_id:lead.id,
  full_name:lead.full_name||'',role:lead.role||'',
  phone:lead.phone_normalized||lead.phone||'',intent:lead.intent||''
 }:undefined
 // First-time visitors can prove ownership of their email and open a basic
 // account. No intake record, demand, property, role or privilege is created.
 // Lead metadata comes only from the database, never the request body.
 const result=await requestAccessEmail(admin,email,{
   shouldCreateUser:!privateEmails.has(email),
   emailRedirectTo:'https://verlo.lat/auth/callback',
   ...(metadata?{data:metadata}:{})
 },'login')
 if (result.ok === false)return json({ok:false,error:result.error},result.status)
 return json({ok:true,message:'Solicitamos el envío del enlace de acceso. Abrí únicamente el último correo recibido.'})
}
