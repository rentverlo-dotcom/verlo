import { NextRequest } from 'next/server'
import { authenticate, enabled, live, database, partner, json } from '@/lib/solo-caucion/server'
import { validEmail, clean, amount, isUuid } from '@/lib/solo-caucion/model'
import { whatsappNumber } from '@/lib/admin/commercial-contacts'
import { getLeadRateLimitKey } from '@/lib/security/lead-intake-rate-limit'
import { sanitizeAttribution } from '@/lib/solo-caucion/attribution'
import { enqueueVerloEmailSafely } from '@/lib/notifications/verlo-email-outbox'

export const runtime='nodejs'
export const dynamic='force-dynamic'
const TABLE='solo_caucion_quote_requests'
export async function POST(req:NextRequest){
  if(!enabled())return json({error:'Módulo no disponible'},404)
  if(req.headers.get('origin')!==req.nextUrl.origin)return json({error:'Solicitud inválida'},403)
  const raw=await req.text().catch(()=>'')
  if(raw.length>10000)return json({error:'Solicitud inválida'},413)
  try{
    const body=JSON.parse(raw)
    if(body.website)return json({ok:true})
    const email=clean(body.email,254).toLowerCase(),full_name=clean(body.full_name,150),phone=whatsappNumber(body.phone)
    const purpose=body.purpose,months=Number(body.months)
    const rent=amount(body.rent,true),expenses=amount(body.expenses)
    if(!validEmail(email)||full_name.length<3||!phone||!['external_rental','prequalification'].includes(purpose)||!Number.isInteger(months)||months<1||months>120||rent>1e10||expenses>1e10||body.consent!==true)return json({error:'Completá los datos y autorizá el envío al broker asociado.'},400)
    const db=database(),secret=process.env.LEAD_RATE_LIMIT_HMAC_SECRET||process.env.SUPABASE_SERVICE_ROLE_KEY||''
    const key=getLeadRateLimitKey(req.headers,secret+'solo-caucion-quote',Boolean(process.env.VERCEL))
    if(!key)return json({error:'No pudimos validar la conexión. Reintentá.'},503)
    const {data:allowed,error:rateError}=await db.rpc('lead_intake_take_rate_slot',{p_client_key:key})
    if(rateError||typeof allowed!=='boolean')return json({error:'No pudimos validar la conexión. Reintentá.'},503)
    if(!allowed)return json({error:'Esperá unos minutos antes de enviar otra consulta.'},429)
    const {error}=await db.from(TABLE).insert({email,full_name,phone,purpose,rent_ars:rent,expenses_ars:expenses,duration_months:months,marketing_attribution:sanitizeAttribution(body.attribution)})
    // An existing pending email gets the same response, avoiding account enumeration.
    if(error&&error.code!=='23505')throw error
    return json({ok:true},201)
  }catch(e){console.error('Solo caución quote intake failed');return json({error:'No pudimos registrar la cotización. Revisá los datos e intentá nuevamente.'},400)}
}
export async function PATCH(req:NextRequest){
  if(!enabled())return json({error:'Módulo no disponible'},404)
  const user=await authenticate(req)
  if(!user||!await partner(user))return json({error:'No autorizado'},403)
  try{
    const body=await req.json()
    if(!isUuid(body.id))return json({error:'Consulta inválida'},400)
    const premium=amount(body.premium,true),validUntil=String(body.valid_until||'')
    const today=new Date(Date.now()-3*3600000).toISOString().slice(0,10)
    if(!/^\d{4}-\d{2}-\d{2}$/.test(validUntil)||validUntil<today||premium>1e10)return json({error:'Indicá un importe y una vigencia válidos'},400)
    const db=database()
    const {data,error}=await db.from(TABLE).update({status:'quoted',premium_ars:premium,quote_valid_until:validUntil,quoted_at:new Date().toISOString(),quoted_by:user.id}).eq('id',body.id).eq('status','pending').select('id,email,premium_ars,quote_valid_until').maybeSingle()
    if(error)throw error
    if(!data)return json({error:'La consulta ya fue gestionada. Actualizá.'},409)
    // This is an indicative quote, not approval or a payment request.
    if(live())await enqueueVerloEmailSafely({area:'powermarket',eventType:'quote_offered',eventKey:'solo-caucion-initial-quote:'+data.id,recipientEmail:data.email,recipientRole:'tenant',title:'Tu cotización orientativa de caución',body:'El broker asociado preparó una cotización orientativa de '+new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(premium)+'. Vigencia: '+validUntil+'. Está sujeta a evaluación y confirmación de cobertura. Si te interesa avanzar, verificá tu correo y completá la solicitud en VERLO.',url:'https://verlo.lat/caucion?continuar=1#solicitud'}).catch(()=>console.error('Solo caución initial quote email failed'))
    return json({ok:true})
  }catch{return json({error:'No pudimos registrar la cotización'},400)}
}
