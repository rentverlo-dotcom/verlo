import { createClient, type User } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { canAccessCommercial } from '@/lib/admin/commercial-followup'
import { enqueueVerloEmailSafely } from '@/lib/notifications/verlo-email-outbox'
import { statuses, documentsReady, type Row, type Status } from '@/lib/solo-caucion/model'
import { after } from 'next/server'

export const TABLE='solo_caucion_requests'
export const BUCKET='solo-caucion-private'
const PROD='https://bmgrpcqrdvwculrisasi.supabase.co'
const QA='https://anptswspguyotnasoacq.supabase.co'
export const live=()=>process.env.VERCEL_ENV==='production' && process.env.VERCEL_GIT_COMMIT_REF==='main' && process.env.NEXT_PUBLIC_SUPABASE_URL===PROD && process.env.NEXT_PUBLIC_SOLO_CAUCION_ENABLED==='true'
export const qa=()=>process.env.VERCEL_ENV==='preview' && process.env.VERCEL_GIT_COMMIT_REF==='feature/solo-caucion' && process.env.NEXT_PUBLIC_SUPABASE_URL===QA && process.env.NEXT_PUBLIC_SOLO_CAUCION_ENABLED==='true'
export const enabled=()=>live()||qa()
export const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
export function database(){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!url||!key)throw new Error('Missing database configuration')
  return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
}
export async function authenticate(req:NextRequest){
  const token=req.headers.get('authorization')||''
  if(!token.startsWith('Bearer '))return null
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if(!url||!anon)return null
  const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data,error}=await auth.auth.getUser(token.slice(7).trim())
  const user=data.user
  if(error||!user||user.is_anonymous||!user.email_confirmed_at||!user.email)return null
  if(qa()&&!user.email.toLowerCase().endsWith('@example.com')&& !canAccessCommercial(user,process.env.VERLO_COMMERCIAL_EMAILS)) {
    // QA permits synthetic customers and authorized test operators only.
    const {data:member}=await database().from('caucion_partner_users').select('active').eq('user_id',user.id).eq('partner','powermarket').eq('active',true).maybeSingle()
    if(!member)return null
  }
  return user
}
export async function partner(user:User){
  const {data,error}=await database().from('caucion_partner_users').select('active').eq('user_id',user.id).eq('partner','powermarket').eq('active',true).maybeSingle()
  return !error&&data?.active===true
}
export const control=(user:User)=>canAccessCommercial(user,process.env.VERLO_COMMERCIAL_EMAILS)
export const escapeEmail=(email:string)=>email.trim().toLowerCase()
type DB=ReturnType<typeof database>
export async function saveFile(db:DB,id:string,file:File,kind:string){
  if(!['application/pdf','image/jpeg','image/png'].includes(file.type)||file.size<1||file.size>3500000)throw new Error('Subí un PDF, JPG o PNG de hasta 3,5 MB')
  const bytes=Buffer.from(await file.arrayBuffer())
  const valid=file.type==='application/pdf'?bytes.subarray(0,5).toString()==='%PDF-':file.type==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes[0]===255&&bytes[1]===216&&bytes[2]===255
  if(!valid)throw new Error('El contenido del archivo no coincide con su formato')
  const {data:bucket,error:bucketError}=await db.storage.getBucket(BUCKET)
  if(bucketError||!bucket||bucket.public)throw new Error('Almacenamiento privado no disponible')
  const extension=file.type==='application/pdf'?'pdf':file.type==='image/png'?'png':'jpg'
  const key=id+'/'+kind+'/'+crypto.randomUUID()+'.'+extension
  const {error}=await db.storage.from(BUCKET).upload(key,bytes,{contentType:file.type,upsert:false})
  if(error)throw new Error('No pudimos guardar el archivo')
  return key
}
export function publicRow(row:Record<string,any>,view:'tenant'|'partner'|'control'){
  const {user_id,precontract_key,proof_key,supplemental_key,policy_key,updated_by,consent_at,consent_version,dni,cuit_cuil,payment_reference,marketing_attribution,marketing_consent_at,...safe}=row
  if(view==='control'){
    const {property_address,employment_type,co_income_ars,income_ars,partner_note,...commercial}=safe
    return {...commercial,marketing_attribution:marketing_attribution?Object.fromEntries(Object.entries(marketing_attribution).filter(([key])=>key!=='fbclid')):null,documents_ready:documentsReady(row as Row)}
  }
  const {net_premium_ars,...tenantSafe}=safe
  return {documents_ready:documentsReady(row as Row),...(view==='partner'?{...safe,dni,cuit_cuil,payment_reference}:tenantSafe),documents:{precontract:Boolean(precontract_key),proof:Boolean(proof_key),supplemental:Boolean(supplemental_key),policy:Boolean(policy_key)}}
}
const noticeTypes:Partial<Record<Status,string>>={
 submitted:'application_submitted',under_review:'application_under_review',more_info_required:'application_more_info_required',
 prequalified:'application_prequalified',quoted:'quote_offered',quote_accepted:'quote_accepted',
 payment_pending:'policy_payment_pending',payment_confirmed:'policy_payment_confirmed',
 issued:'policy_issued',not_eligible:'application_not_eligible',withdrawn:'application_withdrawn',
}
export async function notify(row:Record<string,any>){
  if(!live())return
  const status=row.status as Status,eventType=noticeTypes[status]
  if(!eventType)return
  const title='Solo caución · '+statuses[status]
  const body='Tenés una novedad sobre tu solicitud de caución. Consultala en Mi VERLO.'
  const dest='https://verlo.lat/mi-verlo'
  await enqueueVerloEmailSafely({area:'powermarket',eventType,eventKey:'solo-caucion:'+row.id+':'+row.revision,recipientEmail:row.email,recipientRole:'tenant',title,body,url:dest})
  after(async()=>{
    try{
      const publicKey=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,privateKey=process.env.VAPID_PRIVATE_KEY,subject=process.env.VAPID_SUBJECT
      if(!publicKey||!privateKey||!subject)return
      const db=database()
      const {data,error}=await db.from('solo_caucion_push_subscriptions').select('endpoint,p256dh,auth_secret').eq('user_id',row.user_id).limit(20)
      if(error||!data?.length)return
      const {default:webpush}=await import('web-push')
      webpush.setVapidDetails(subject,publicKey,privateKey)
      await Promise.allSettled(data.filter(s=>safePushEndpoint(s.endpoint)).map(async s=>{
        try {await webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth_secret}},JSON.stringify({title,body,url:'/mi-verlo'}),{TTL:3600,timeout:10000})}
        catch(e){if([404,410].includes((e as {statusCode?:number}).statusCode||0))await db.from('solo_caucion_push_subscriptions').delete().eq('endpoint',s.endpoint).eq('user_id',row.user_id)}
      }))
    }catch{console.error('Solo caución push delivery failed')}
  })
}
export function safePushEndpoint(value:unknown):value is string{
  if(typeof value!=='string'||value.length>2048)return false
  try{
    const u=new URL(value)
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&(
      u.hostname==='fcm.googleapis.com'||u.hostname==='updates.push.services.mozilla.com'||
      u.hostname==='web.push.apple.com'||u.hostname.endsWith('.push.apple.com')||
      u.hostname==='wns.windows.com'||u.hostname.endsWith('.notify.windows.com'))
  }catch{return false}
}
