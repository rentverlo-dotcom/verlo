import { NextRequest } from 'next/server'
import { enabled,authenticate,database,json,safePushEndpoint,TABLE } from '@/lib/solo-caucion/server'
export const runtime='nodejs'
export const dynamic='force-dynamic'
export async function POST(req:NextRequest){
  if(!enabled())return json({error:'Módulo no disponible'},404)
  const user=await authenticate(req)
  if(!user)return json({error:'Iniciá sesión'},401)
  const b=await req.json().catch(()=>null)
  if(!safePushEndpoint(b?.endpoint)||typeof b?.keys?.p256dh!=='string'||typeof b?.keys?.auth!=='string'||!/^[-_A-Za-z0-9=]{80,100}$/.test(b.keys.p256dh)||!/^[-_A-Za-z0-9=]{20,28}$/.test(b.keys.auth))return json({error:'Suscripción inválida'},400)
  const db=database()
  const {data,error}=await db.from(TABLE).select('id').eq('user_id',user.id).limit(1)
  if(error||!data?.length)return json({error:'No hay una solicitud vinculada'},403)
  // Never transfer another account's endpoint. No overwrite on conflict.
  const {error:insertError}=await db.from('solo_caucion_push_subscriptions').insert({endpoint:b.endpoint,user_id:user.id,p256dh:b.keys.p256dh,auth_secret:b.keys.auth})
  if(insertError?.code==='23505'){
    const {data:own}=await db.from('solo_caucion_push_subscriptions').select('endpoint').eq('endpoint',b.endpoint).eq('user_id',user.id).maybeSingle()
    if(!own)return json({error:'Este dispositivo está vinculado a otra cuenta. Desactivá sus avisos antes de activarlos aquí.'},409)
    const change=await db.from('solo_caucion_push_subscriptions').update({p256dh:b.keys.p256dh,auth_secret:b.keys.auth}).eq('endpoint',b.endpoint).eq('user_id',user.id)
    if(change.error)return json({error:'No pudimos actualizar los avisos'},503)
  }else if(insertError)return json({error:'No pudimos registrar los avisos'},503)
  return json({ok:true})
}
