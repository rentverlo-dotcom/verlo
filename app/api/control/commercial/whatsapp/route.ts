import {NextRequest,NextResponse} from 'next/server'
import {createClient} from '@supabase/supabase-js'
import {canAccessCommercial,norm,isCommercialLead} from '@/lib/admin/commercial-followup'

export const runtime='nodejs'
export const dynamic='force-dynamic'
const noStore={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:noStore})
const statuses=new Set(['sent','replied','followup','done','reset'])
const roles=new Set(['tenant','owner'])
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function context(req:NextRequest){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,key=process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!url||!anon||!key)return {error:reply({ok:false,error:'Configuración no disponible'},503)}
 const auth=req.headers.get('authorization')||''
 if(!auth.startsWith('Bearer '))return {error:reply({ok:false,error:'Iniciá sesión'},401)}
 const config={auth:{persistSession:false,autoRefreshToken:false}}
 const {data,error}=await createClient(url,anon,config).auth.getUser(auth.slice(7).trim())
 if(error||!data.user)return {error:reply({ok:false,error:'Sesión inválida'},401)}
 if(!canAccessCommercial(data.user,process.env.VERLO_COMMERCIAL_EMAILS))return {error:reply({ok:false,error:'Acceso comercial no autorizado'},403)}
 return {db:createClient(url,key,config),user:data.user}
}

export async function GET(req:NextRequest){
 const ctx=await context(req)
 if(ctx.error)return ctx.error
 const rows:Record<string,unknown>[]=[]
 for(let offset=0;offset<10000;offset+=1000){
  const {data,error}=await ctx.db!.from('commercial_whatsapp_events')
   .select('id,email,role,status,lead_match_id,followup_at,note,created_at,actor_user_id')
   .order('created_at',{ascending:false}).order('id',{ascending:false})
   .range(offset,offset+999)
  if(error)return reply({ok:false,error:'No se pudo consultar el historial de WhatsApp'},503)
  rows.push(...(data||[]))
  if((data||[]).length<1000)return reply({ok:true,events:rows})
 }
 return reply({ok:false,error:'El historial superó el límite de consulta'},503)
}

export async function POST(req:NextRequest){
 const ctx=await context(req)
 if(ctx.error)return ctx.error
 let raw:Record<string,unknown>
 try {raw=await req.json()}catch{return reply({ok:false,error:'Datos inválidos'},400)}
 const email=norm(raw.email),role=String(raw.role||''),status=String(raw.status||''),note=String(raw.note||'').trim()
 const matchId=raw.lead_match_id==null||raw.lead_match_id===''?null:String(raw.lead_match_id)
 const followup=raw.followup_at==null||raw.followup_at===''?null:String(raw.followup_at)
 if(!roles.has(role)||!statuses.has(status)||email.length>320||!email.includes('@')||!email||note.length>500||
  (matchId!==null&&!uuid.test(matchId))||
  (followup!==null&&(!Number.isFinite(Date.parse(followup))||Date.parse(followup)<Date.now()-86400000))||
  (status==='followup'&&!followup))
  return reply({ok:false,error:'Revisá el estado, destinatario o fecha de seguimiento'},400)
 // A known, non-test lead with this role/email must exist. Matching cannot
 // be forged with another person's match ID.
 const {data:leads,error:leadError}=await ctx.db!.from('lead_intake')
  .select('id,email,role').ilike('email',email).eq('role',role).limit(100)
 if(leadError)return reply({ok:false,error:'No se pudo verificar el destinatario'},503)
 const own=(leads||[]).filter((l:any)=>norm(l.email)===email&&isCommercialLead(l))
 if(!own.length)return reply({ok:false,error:'Destinatario no registrado'},404)
 if(matchId){
  const {data:match,error:matchError}=await ctx.db!.from('lead_matches')
   .select('id,tenant_lead_id,owner_lead_id').eq('id',matchId).maybeSingle()
  if(matchError||!match||!own.some((l:any)=>l.id===match[role==='tenant'?'tenant_lead_id':'owner_lead_id']))
   return reply({ok:false,error:'El match no pertenece al destinatario'},400)
 }
 const {data,error}=await ctx.db!.from('commercial_whatsapp_events').insert({
  email,role,status,lead_match_id:matchId,
  followup_at:status==='followup'?new Date(followup!).toISOString():null,
  note:note||null,actor_user_id:ctx.user!.id
 }).select('id,email,role,status,lead_match_id,followup_at,note,created_at,actor_user_id').single()
 if(error)return reply({ok:false,error:'No se pudo guardar el contacto'},503)
 return reply({ok:true,event:data},201)
}
