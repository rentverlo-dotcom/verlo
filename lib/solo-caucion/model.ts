export const statuses = {
  submitted: 'Solicitud recibida',
  under_review: 'En evaluación',
  more_info_required: 'Documentación pendiente',
  prequalified: 'Precalificada',
  quoted: 'Cotización disponible',
  quote_accepted: 'Cotización aceptada',
  payment_pending: 'Pendiente de pago',
  payment_confirmed: 'Pago confirmado · emisión pendiente',
  issued: 'Póliza emitida',
  not_eligible: 'No aprobada',
  withdrawn: 'Retirada',
} as const
export type Status = keyof typeof statuses
export type Action = 'review'|'request_info'|'prequalify'|'reject'|'quote'|'accept'|'decline'|'request_payment'|'confirm_payment'|'issue'|'record_net'|'resubmit'|'complete_documents'|'withdraw'
export type Row = {id:string; status:Status; revision:number; premium_ars:number|null; quote_valid_until:string|null; approved_total_ars:number|null; rent_ars:number; expenses_ars:number; net_premium_ars:number|null; duration_months?:number; property_address?:string|null; precontract_key?:string|null; proof_key?:string|null; employment_type?:string; documents_ready?:boolean}
export const terminal = (status:Status) => ['issued','not_eligible','withdrawn'].includes(status)
export const isUuid = (v:unknown):v is string => typeof v==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v)
export const validEmail = (v:string) => v.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
export const clean = (v:unknown,max:number) => typeof v==='string'?v.trim().slice(0,max):''
export const amount = (v:unknown,positive=false) => {
  if (typeof v !== 'number' && (typeof v !== 'string' || !/^\d+(\.\d{1,2})?$/.test(v.trim()))) throw new Error('Ingresá un monto válido')
  const n=Number(v)
  if (!Number.isFinite(n)||n<0||(positive && n<=0)||n>999999999999||Math.abs(n*100-Math.round(n*100))>0.001) throw new Error('Ingresá un monto válido')
  return Math.round(n*100)/100
}
export function validCuit(v:string) {
  if(!/^\d{11}$/.test(v)) return false
  const sum=[5,4,3,2,7,6,5,4,3,2].reduce((s,w,i)=>s+w*Number(v[i]),0)
  const check=11-sum%11
  return check!==10 && Number(v[10])===(check===11?0:check)
}
// The public row only exposes readiness; storage keys never leave the server.
export const documentsReady = (row:Row) => row.documents_ready ?? Boolean(row.property_address && row.precontract_key && (row.employment_type==='none'||row.proof_key))
export const canCompleteDocuments = (row:Row) => !documentsReady(row) && ['submitted','under_review','more_info_required','prequalified','quoted','quote_accepted'].includes(row.status)
export const actionsFor = (row:Row,actor:'tenant'|'partner'):Action[] => {
  if(actor==='tenant'){
    const extra:Action[]=canCompleteDocuments(row)?['complete_documents']:[]
    if(row.status==='more_info_required')return [...extra,'resubmit','withdraw']
    if(row.status==='quoted')return [...extra,'accept','decline','withdraw']
    return ['submitted','under_review','prequalified'].includes(row.status)?[...extra,'withdraw']:extra
  }
  switch(row.status){
    case 'submitted':return ['review','request_info','prequalify','reject']
    case 'under_review':case 'more_info_required':return ['request_info','prequalify','reject'].filter(a=>row.status!=='more_info_required'||a!=='request_info') as Action[]
    case 'prequalified':return ['quote','request_info','reject']
    case 'quoted':return ['quote']
    case 'quote_accepted':return documentsReady(row)?['request_payment']:[]
    case 'payment_pending':return ['confirm_payment']
    case 'payment_confirmed':return ['issue','record_net']
    case 'issued':return ['record_net']
    default:return []
  }
}
export function transition(row:Row,actor:'tenant'|'partner',action:Action,input:Record<string,unknown>,now=new Date()){
  if(!actionsFor(row,actor).includes(action)) throw new Error('Esta acción no está disponible para el estado actual')
  const note=clean(input.note,2000)
  switch(action){
    case 'review':return {status:'under_review'}
    case 'request_info':if(!note)throw new Error('Indicá qué documentación falta');return {status:'more_info_required',partner_note:note}
    case 'prequalify':{
      const coverage=amount(input.coverage,true)
      if(coverage<Number(row.rent_ars)+Number(row.expenses_ars))throw new Error('La cobertura no alcanza el alquiler y las expensas declarados; solicitá corrección o rechazá con una explicación.')
      return {status:'prequalified',approved_total_ars:coverage,partner_note:note||null}
    }
    case 'reject':if(!note)throw new Error('Indicá el motivo');return {status:'not_eligible',partner_note:note}
    case 'quote':{
      const premium=amount(input.premium,true)
      const until=Date.parse(String(input.valid_until||''))
      if(!Number.isFinite(until)||until<=now.getTime()||until>now.getTime()+90*86400000)throw new Error('Ingresá una vigencia futura (hasta 90 días)')
      return {status:'quoted',premium_ars:premium,quote_valid_until:new Date(until).toISOString(),partner_note:note||null}
    }
    case 'accept':if(!row.quote_valid_until||Date.parse(row.quote_valid_until)<=now.getTime())throw new Error('La cotización venció. Esperá una nueva propuesta.');return {status:'quote_accepted'}
    case 'decline':return {status:'prequalified',premium_ars:null,quote_valid_until:null}
    case 'request_payment':if(!note)throw new Error('Indicá cómo coordinar el pago con PowerMarket');return {status:'payment_pending',partner_note:note}
    case 'confirm_payment':{
      const reference=clean(input.payment_reference,180)
      if(!reference||input.confirmed!==true)throw new Error('Confirmá el cobro real e ingresá su referencia')
      const net=input.net_premium==null||input.net_premium===''?null:amount(input.net_premium,true)
      if(net!==null&&net>Number(row.premium_ars))throw new Error('La prima neta no puede superar la prima cotizada')
      return {status:'payment_confirmed',payment_reference:reference,payment_confirmed_at:now.toISOString(),net_premium_ars:net}
    }
    case 'issue':{
      const insurer=clean(input.insurer,150),policy=clean(input.policy_number,120)
      if(!insurer||!policy)throw new Error('Indicá la aseguradora y el número de póliza')
      return {status:'issued',insurer_name:insurer,policy_number:policy,issued_at:now.toISOString()}
    }
    case 'record_net':{
      const net=amount(input.net_premium,true)
      if(net>Number(row.premium_ars))throw new Error('La prima neta no puede superar la prima cotizada')
      return {status:row.status,net_premium_ars:net}
    }
    case 'complete_documents':{
      const address=clean(input.address,250)
      if(address.length<5)throw new Error('Ingresá la dirección del alquiler')
      const rent=amount(input.rent,true),expenses=amount(input.expenses),months=Number(input.months)
      if(!Number.isInteger(months)||months<1||months>120)throw new Error('Ingresá un plazo válido')
      const changed=rent!==Number(row.rent_ars)||expenses!==Number(row.expenses_ars)||months!==Number(row.duration_months)||Boolean(row.property_address&&address!==row.property_address)
      const terms={property_address:address,rent_ars:rent,expenses_ars:expenses,duration_months:months}
      // A quote for different terms must be evaluated again, never collected as-is.
      if(changed||row.status==='more_info_required')return {...terms,status:'submitted',approved_total_ars:null,premium_ars:null,quote_valid_until:null,partner_note:null}
      return {...terms,status:row.status}
    }
    case 'resubmit':return {status:'submitted',partner_note:null}
    case 'withdraw':return {status:'withdrawn'}
  }
}
export const money=(v:number|string|null|undefined)=>v==null?'—':new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:2}).format(Number(v))
