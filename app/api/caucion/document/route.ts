import { NextRequest } from 'next/server'
import { enabled,authenticate,partner,database,TABLE,BUCKET,json } from '@/lib/solo-caucion/server'
import { isUuid } from '@/lib/solo-caucion/model'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const keys={precontract:'precontract_key',proof:'proof_key',supplemental:'supplemental_key',policy:'policy_key'} as const
export async function POST(req:NextRequest){
  if(!enabled())return json({error:'Módulo no disponible'},404)
  const user=await authenticate(req)
  if(!user)return json({error:'Iniciá sesión'},401)
  const b=await req.json().catch(()=>null)
  if(!isUuid(b?.id)||typeof b?.kind!=='string'||!Object.hasOwn(keys,b.kind))return json({error:'Archivo inválido'},400)
  const isPartner=b.view==='partner'
  if(isPartner&&!await partner(user))return json({error:'No autorizado'},403)
  const db=database()
  let query=db.from(TABLE).select('id,precontract_key,proof_key,supplemental_key,policy_key').eq('id',b.id)
  if(!isPartner)query=query.eq('user_id',user.id)
  const {data,error}=await query.maybeSingle()
  if(error||!data)return json({error:'Archivo inexistente'},404)
  const key=data[keys[b.kind as keyof typeof keys]]
  if(!key||!key.startsWith(data.id+'/'))return json({error:'Archivo inexistente'},404)
  const {data:bucket,error:bucketError}=await db.storage.getBucket(BUCKET)
  if(bucketError||!bucket||bucket.public)return json({error:'Almacenamiento privado no disponible'},503)
  const signed=await db.storage.from(BUCKET).createSignedUrl(key,60,{download:true})
  if(signed.error||!signed.data)return json({error:'No pudimos abrir el archivo'},503)
  return json({ok:true,url:signed.data.signedUrl})
}
