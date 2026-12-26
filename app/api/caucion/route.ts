import { NextRequest, after } from 'next/server'
import { whatsappNumber } from '@/lib/admin/commercial-contacts'
import { parseAttribution } from '@/lib/solo-caucion/attribution'
import { recoverAttribution,consumeAttribution,deliverApplication } from '@/lib/solo-caucion/marketing'
import { authenticate,enabled,database,partner,control,json,TABLE,BUCKET,saveFile,publicRow,notify,escapeEmail } from '@/lib/solo-caucion/server'
import { amount,clean,validCuit,isUuid,transition,type Row,type Action } from '@/lib/solo-caucion/model'
export const runtime='nodejs'
export const dynamic='force-dynamic'

export async function GET(req:NextRequest){
  if(!enabled())return json({error:'Módulo no disponible'},404)
  const user=await authenticate(req)
  if(!user)return json({error:'Iniciá sesión'},401)
  const view=req.nextUrl.searchParams.get('view')||'tenant'
  if(view!=='tenant'&&view!=='partner'&&view!=='control')return json({error:'Vista inválida'},400)
  if(view==='partner'&&!await partner(user)||view==='control'&&!control(user))return json({error:'No autorizado'},403)
  try{
    const db=database()
    let query=db.from(TABLE).select('*').order('created_at',{ascending:false})
    if(view==='tenant')query=query.eq('user_id',user.id)
    const rows:Record<string,any>[]=[]
    for(let offset=0;;offset+=200){
      const {data,error}=await query.range(offset,offset+199)
      if(error)throw error
      rows.push(...data)
      if(data.length<200)break
    }
    const quoteFields='id,created_at,email,full_name,phone,purpose,rent_ars,expenses_ars,duration_months,status,premium_ars,quote_valid_until,application_id'
    const initialQuotes:Record<string,any>[]=[]
    let quoteQuery=db.from('solo_caucion_quote_requests').select(quoteFields).order('created_at',{ascending:false})
    if(view==='tenant')quoteQuery=quoteQuery.eq('email',escapeEmail(user.email!))
    for(let offset=0;;offset+=200){
      const {data,error}=await quoteQuery.range(offset,offset+199)
      if(error)throw error
      initialQuotes.push(...data)
      if(data.length<200)break
    }
    if(view!=='tenant'){
      for(let offset=0;offset<initialQuotes.length;offset+=100){
        const batch=initialQuotes.slice(offset,offset+100)
        const {data:emails,error}=await db.from('verlo_email_outbox').select('event_key,status').in('event_key',batch.map(r=>'solo-caucion-initial-quote:'+r.id))
        for(const r of batch)r.quote_email_status=error?'unavailable':emails?.find(e=>e.event_key==='solo-caucion-initial-quote:'+r.id)?.status||'not_queued'
      }
    }
    return json({ok:true,requests:rows.map(r=>publicRow(r,view)),initialQuotes,source:user.user_metadata?.source==='solo_caucion',email:user.email})
  }catch{console.error('Solo caución list failed');return json({error:'No pudimos consultar las solicitudes'},503)}
}

export async function POST(req:NextRequest){
  if(!enabled())return json({error:'Módulo no disponible'},404)
  const user=await authenticate(req)
  if(!user)return json({error:'Iniciá sesión con tu email verificado'},401)
  const db=database(),files:string[]=[]
  let saved=false
  try{
    const {data:open,error:lookupError}=await db.from(TABLE).select('id,status').eq('user_id',user.id).not('status','in','(issued,not_eligible,withdrawn)').limit(1)
    if(lookupError)throw new Error('No pudimos comprobar tu solicitud')
    if(open?.length)return json({error:'Ya tenés una solicitud activa. Consultala en Mi VERLO.'},409)
    const f=await req.formData()
    const submittedEmail=f.get('email')
    // Older open forms omit this field; the persisted email always comes from auth.
    if(submittedEmail!==null&&(typeof submittedEmail!=='string'||submittedEmail.trim().toLowerCase()!==user.email!.trim().toLowerCase()))return json({error:'Verificá el email indicado antes de enviar la solicitud.'},403)
    const name=clean(f.get('full_name'),150),phone=whatsappNumber(f.get('phone')),dni=clean(f.get('dni'),9),cuit=clean(f.get('cuit_cuil'),11)
    const address=clean(f.get('address'),250),employment=clean(f.get('employment'),40)
    const purpose=f.get('purpose')||'external_rental'
    if(purpose!=='external_rental'&&purpose!=='prequalification')throw new Error('Seleccioná el tipo de solicitud')
    if(!phone)throw new Error('Ingresá un teléfono válido con código de área.')
    let income:number
    try{income=amount(f.get('income'),true)}catch{throw new Error('Los ingresos mensuales deben ser mayores a cero.')}
    const rent=amount(f.get('rent'),true),expenses=amount(f.get('expenses'))
    const months=Number(f.get('months')),co=f.get('co_income'),coIncome=co==null||co===''?null:amount(co)
    if(name.length<3||!/^\d{6,9}$/.test(dni)||!validCuit(cuit)||(purpose==='external_rental'&&address.length<5)||(address.length>0&&address.length<5)||!Number.isInteger(months)||months<1||months>120||!['salary_receipt','monotributo','self_employed','other_formal','none'].includes(employment)||f.get('consent')!=='yes')throw new Error('Completá los datos y autorizá el envío a PowerMarket')
    const pre=f.get('precontract'),proof=f.get('proof')
    if((pre instanceof File?pre.size:0)+(proof instanceof File?proof.size:0)>3800000)throw new Error('Los archivos juntos deben pesar menos de 3,8 MB')
    const {data:initialQuote,error:quoteError}=await db.from('solo_caucion_quote_requests').select('id,marketing_attribution').eq('email',escapeEmail(user.email!)).eq('purpose',purpose).eq('rent_ars',rent).eq('expenses_ars',expenses).eq('duration_months',months).in('status',['pending','quoted']).order('created_at',{ascending:false}).limit(1).maybeSingle()
    if(quoteError)console.error('Solo caución quote association lookup failed',quoteError.code)
    const attribution=await recoverAttribution(db,user.email!,parseAttribution(f.get('marketing_attribution'))||parseAttribution(JSON.stringify(initialQuote?.marketing_attribution||null))).catch(()=>{console.error('Solo caución attribution recovery failed');return null})
    const consent=f.get('marketing_consent')==='yes'&&process.env.SOLO_CAUCION_META_ENABLED==='true'
    const id=crypto.randomUUID()
    let preKey:string|null=null
    if(pre instanceof File&&pre.size){preKey=await saveFile(db,id,pre,'precontract');files.push(preKey)}
    let proofKey:string|null=null
    if(proof instanceof File&&proof.size){proofKey=await saveFile(db,id,proof,'proof');files.push(proofKey)}
    const {data,error}=await db.from(TABLE).insert({id,user_id:user.id,updated_by:user.id,email:escapeEmail(user.email!),full_name:name,phone,dni,cuit_cuil:cuit,application_purpose:purpose,property_address:address||null,rent_ars:rent,expenses_ars:expenses,income_ars:income,duration_months:months,employment_type:employment,co_income_ars:coIncome,precontract_key:preKey,proof_key:proofKey,consent_at:new Date().toISOString(),marketing_attribution:attribution,marketing_consent_at:consent?new Date().toISOString():null}).select('*').single()
    if(error?.code==='23505')return json({error:'Ya tenés una solicitud activa.'},409)
    if(error||!data)throw new Error('No pudimos guardar la solicitud')
    saved=true
    if(initialQuote){
      const {error:linkError}=await db.from('solo_caucion_quote_requests').update({status:'converted',application_id:data.id}).eq('id',initialQuote.id).in('status',['pending','quoted'])
      if(linkError)console.error('Solo caución quote association failed',linkError.code)
    }
    after(async()=>{
      await deliverApplication(db,data.id,data.created_at,attribution,consent).catch(()=>console.error('Solo caución conversion delivery failed'))
      await consumeAttribution(db,user.email!,attribution).catch(()=>console.error('Solo caución attribution cleanup failed'))
    })
    await notify(data).catch(()=>console.error('Solo caución notification stayed pending'))
    return json({ok:true,request:publicRow(data,'tenant')},201)
  }catch(e){return json({error:e instanceof Error?e.message:'No pudimos guardar la solicitud'},400)}
  finally{if(!saved&&files.length)await db.storage.from(BUCKET).remove(files).catch(()=>undefined)}
}

export async function PATCH(req:NextRequest){
  if(!enabled())return json({error:'Módulo no disponible'},404)
  const user=await authenticate(req)
  if(!user)return json({error:'Iniciá sesión'},401)
  const db=database()
  const uploaded:string[]=[]
  let saved=false
  try{
    const multipart=(req.headers.get('content-type')||'').startsWith('multipart/form-data')
    const form=multipart?await req.formData():null
    const body:Record<string,any>=form?Object.fromEntries(form.entries()):await req.json()
    if(!body||!isUuid(body.id)||!Number.isInteger(Number(body.revision))||Number(body.revision)<0)return json({error:'Solicitud inválida'},400)
    const actor=body.view==='partner'?'partner':'tenant'
    if(actor==='partner'&&!await partner(user))return json({error:'No autorizado'},403)
    let lookup=db.from(TABLE).select('*').eq('id',body.id)
    if(actor==='tenant')lookup=lookup.eq('user_id',user.id)
    const {data:row,error}=await lookup.maybeSingle()
    if(error||!row)return json({error:'Solicitud no encontrada'},404)
    if(row.revision!==Number(body.revision))return json({error:'La solicitud cambió. Actualizá antes de continuar.'},409)
    const patch=transition(row as Row,actor,body.action as Action,body)
    if(body.action==='issue'||body.action==='resubmit'){
      const file=form?.get('file')
      if(!(file instanceof File)||!file.size)throw new Error('Adjuntá el archivo requerido')
      const key=await saveFile(db,row.id,file,body.action==='issue'?'policy':'supplemental')
      uploaded.push(key)
      Object.assign(patch,body.action==='issue'?{policy_key:key}:{supplemental_key:key})
    }
    if(body.action==='complete_documents'){
      const pre=form?.get('precontract'),proof=form?.get('proof')
      const termsChanged=Number(body.rent)!==Number(row.rent_ars)||Number(body.expenses)!==Number(row.expenses_ars)||Number(body.months)!==Number(row.duration_months)||Boolean(row.property_address&&clean(body.address,250)!==row.property_address)
      if((!row.precontract_key||termsChanged)&&(!(pre instanceof File)||!pre.size))throw new Error('Adjuntá el precontrato externo')
      if(row.employment_type!=='none'&&!row.proof_key&&(!(proof instanceof File)||!proof.size))throw new Error('Adjuntá el comprobante de ingresos')
      if((pre instanceof File?pre.size:0)+(proof instanceof File?proof.size:0)>3800000)throw new Error('Los archivos juntos deben pesar menos de 3,8 MB')
      if((!row.precontract_key||termsChanged)&&pre instanceof File&&pre.size){
        const key=await saveFile(db,row.id,pre,'precontract');uploaded.push(key)
        Object.assign(patch,{precontract_key:key})
      }
      if(!row.proof_key&&proof instanceof File&&proof.size){
        const key=await saveFile(db,row.id,proof,'proof');uploaded.push(key)
        Object.assign(patch,{proof_key:key})
      }
    }
    let update=db.from(TABLE).update({...patch,revision:row.revision+1,updated_by:user.id}).eq('id',row.id).eq('revision',row.revision)
    if(actor==='tenant')update=update.eq('user_id',user.id)
    const {data:next,error:updateError}=await update.select('*').maybeSingle()
    if(updateError)throw new Error('No pudimos registrar la acción')
    if(!next)return json({error:'La solicitud cambió. Actualizá antes de continuar.'},409)
    saved=true
    if(next.status!==row.status||body.action==='quote')await notify(next).catch(()=>console.error('Solo caución notification stayed pending'))
    return json({ok:true,request:publicRow(next,actor)})
  }catch(e){return json({error:e instanceof Error?e.message:'No pudimos completar la acción'},400)}
  finally{if(uploaded.length&&!saved)await db.storage.from(BUCKET).remove(uploaded).catch(()=>undefined)}
}

