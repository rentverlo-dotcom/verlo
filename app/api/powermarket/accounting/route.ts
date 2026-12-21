import { NextRequest } from 'next/server'
import { authenticate, database, partner, control, json } from '@/lib/solo-caucion/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
const TABLE='powermarket_accounting', VIEW='powermarket_accounting_operations'
const OWNER='juanoddone29@gmail.com'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
function reference(value:unknown){const text=typeof value==='string'?value.trim():'';return text.length>0&&text.length<=180?text:null}
function amount(value:unknown){
  const text=String(value??'').trim()
  if(!/^\d{1,13}(\.\d{1,2})?$/.test(text)||Number(text)<=0)return null
  return Number(text).toFixed(2)
}
function dateValue(value:unknown){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value>today())return null
  const parsed=new Date(value+'T00:00:00Z')
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value?value:null
}
export async function GET(req:NextRequest){
  try{
    const user=await authenticate(req)
    const view=req.nextUrl.searchParams.get('view')
    if(!user||!(view==='partner'||view==='control'))return json({error:'No autorizado'},403)
    if(view==='partner'?!await partner(user):!control(user))return json({error:'No autorizado'},403)
    const db=database(), rows:Record<string,unknown>[]=[]
    for(let offset=0;;offset+=200){
      let query=db.from(VIEW).select('*').order('source').order('operation_id')
      if(view==='partner')query=query.eq('source','verlo')
      const {data,error}=await query.range(offset,offset+199)
      if(error)throw error
      rows.push(...(data||[]))
      if(!data||data.length<200)break
    }
    // Settlement details are internal to VERLO, not exposed to PowerMarket.
    const safe=view==='partner'?rows.map(({settlement_reference,settled_on,settled_at,settled_net_ars,settled_commission_ars,...row})=>({...row,locked:Boolean(settled_at)})):rows
    return json({ok:true,operations:safe,canSettle:view==='control'&&user.email?.trim().toLowerCase()===OWNER})
  }catch{console.error('PowerMarket accounting list unavailable');return json({error:'No pudimos consultar el registro contable'},503)}
}
export async function POST(req:NextRequest){
  try{
    const user=await authenticate(req)
    if(!user)return json({error:'No autorizado'},403)
    const body=await req.json()
    const source=body?.source,id=String(body?.operation_id||''),action=body?.action
    if(!['verlo','external'].includes(source)||!uuid.test(id)||!['confirm_payment','record_net','settle'].includes(action)||
      !Number.isInteger(body?.revision)||body.revision< -1||body.confirmed!==true)return json({error:'Datos o confirmación inválidos'},400)
    if(action==='settle'){
      if(!control(user)||user.email?.trim().toLowerCase()!==OWNER)return json({error:'Solo el titular autorizado puede registrar liquidaciones'},403)
    }else if(source!=='verlo'||!await partner(user))return json({error:'No autorizado'},403)
    const db=database()
    const {data:row,error:lookupError}=await db.from(VIEW).select('*').eq('source',source).eq('operation_id',id).maybeSingle()
    if(lookupError)throw lookupError
    if(!row||row.is_test)return json({error:'Operación no disponible para contabilizar'},409)
    if(row.revision!==body.revision||row.settled_at)return json({error:'El registro cambió o ya está liquidado. Actualizá el panel.'},409)
    const now=new Date().toISOString()
    let patch:Record<string,unknown>={updated_at:now,updated_by:user.id,revision:row.revision+1}
    if(action==='confirm_payment'){
      if(!row.approval_current||row.payment_confirmed_at||row.revision!==-1)return json({error:'La operación debe estar aprobada y sin cobro registrado'},409)
      const ref=reference(body.reference), net=body.net==null||body.net===''?null:amount(body.net)
      if(!ref||(body.net!=null&&body.net!==''&&!net))return json({error:'Ingresá la referencia real del cobro y una prima neta válida si la conocés'},400)
      patch={...patch,approval_review_id:row.review_id,payment_confirmed_at:now,payment_reference:ref,payment_confirmed_by:user.id,net_premium_ars:net}
    }else if(action==='record_net'){
      const net=amount(body.net)
      if(!row.payment_confirmed_at||!net||row.revision<0)return json({error:'Se requiere un cobro confirmado y una prima neta válida'},409)
      patch.net_premium_ars=net
    }else{
      const ref=reference(body.reference),received=dateValue(body.received_on),net=amount(row.net_premium_ars)
      if(!row.payment_confirmed_at||!net||!ref||!received)return json({error:'Se requiere un cobro confirmado, prima neta real, referencia y fecha de recepción'},400)
      if(String(body.expected_net)!==net)return json({error:'La prima neta cambió. Actualizá antes de liquidar.'},409)
      const commission=(Math.round(Math.round(Number(net)*100)/2)/100).toFixed(2)
      patch={...patch,settled_at:now,settled_on:received,settlement_reference:ref,settled_by:user.id,settled_net_ars:net,settled_commission_ars:commission}
    }
    if(row.revision===-1){
      const {error}=await db.from(TABLE).insert({source,operation_id:id,...patch})
      if(error?.code==='23505')return json({error:'La operación ya fue registrada. Actualizá.'},409)
      if(error)throw error
    }else{
      const {data,error}=await db.from(TABLE).update(patch).eq('source',source).eq('operation_id',id).eq('revision',row.revision).is('settled_at',null).select('operation_id').maybeSingle()
      if(error)throw error
      if(!data)return json({error:'El registro cambió. Actualizá antes de continuar.'},409)
    }
    return json({ok:true})
  }catch{console.error('PowerMarket accounting write failed');return json({error:'No se pudo guardar el registro contable'},503)}
}
