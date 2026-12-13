import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { loadFollowup, norm } from '@/lib/admin/commercial-followup'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers})
export async function GET(req:NextRequest){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL, anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, key=process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!url||!anon||!key)return json({error:'Configuración no disponible'},503)
  const authorization=req.headers.get('authorization')||''
  if(!authorization.startsWith('Bearer '))return json({error:'Iniciá sesión'},401)
  const options={auth:{persistSession:false,autoRefreshToken:false}}
  const {data,error}=await createClient(url,anon,options).auth.getUser(authorization.slice(7).trim())
  if(error||!data.user)return json({error:'Sesión inválida'},401)
  // Dedicated commercial permission. No grant to other admin APIs or project access.
  const allowed=new Set(['juanoddone29@gmail.com','juanmanueloddone74@gmail.com',...(process.env.VERLO_COMMERCIAL_EMAILS||'').split(',').map(norm).filter(Boolean)])
  if(!data.user.email_confirmed_at||!allowed.has(norm(data.user.email)))return json({error:'No tenés acceso comercial'},403)
  try{
    const scope=req.nextUrl.searchParams.get('scope')==='all'?'all':'launch'
    const report=await loadFollowup(createClient(url,key,options),scope)
    return json({ok:true,asOf:new Date().toISOString(),...report})
  }catch(e){console.error('Control comercial:',e instanceof Error?e.message:'error');return json({error:'No se pudo consultar una fuente. No se muestran datos incompletos.'},503)}
}
