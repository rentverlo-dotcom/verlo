import { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { live,json } from '@/lib/solo-caucion/server'
import { rememberAttribution } from '@/lib/solo-caucion/marketing'
import { validEmail } from '@/lib/solo-caucion/model'
export const runtime='nodejs'
export const dynamic='force-dynamic'
export async function POST(req:NextRequest){
  if(!live())return json({error:'Módulo no disponible'},404)
  const body=await req.json().catch(()=>null)
  const email=typeof body?.email==='string'?body.email.trim().toLowerCase():''
  if(!validEmail(email))return json({error:'Ingresá un correo válido'},400)
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if(!url||!anon)return json({error:'Acceso temporalmente no disponible'},503)
  try{
    // Use the dedicated solo-caucion callback with the existing provider. No modification to other
    // account metadata or privileges. This source is only an onboarding UI hint.
    const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}})
    const {error}=await client.auth.signInWithOtp({email,options:{shouldCreateUser:true,emailRedirectTo:'https://verlo.lat/caucion/acceso',data:{source:'solo_caucion'}}})
    if(error)return json({error:error.status===429?'Esperá antes de pedir otro enlace. Revisá tu correo y Spam.':'No pudimos enviar el acceso. Intentá más tarde.'},error.status===429?429:502)
    await rememberAttribution(email,body?.attribution).catch(()=>console.error('Solo caución attribution capture failed'))
    return json({ok:true})
  }catch{return json({error:'No pudimos enviar el acceso'},503)}
}
