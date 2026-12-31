import { DIRECT_CONTACT_ENABLED } from "@/lib/direct-contact/flow"
import { INITIAL_QUOTE_FIELDS, initialQuoteEligible, initialQuoteLabel, type InitialQuote } from '@/lib/powermarket/initial-quote'
export const START = '2026-12-09T03:00:00.000Z'
const knownTests = new Set(['juanoddone29@gmail.com','juancho12oddone@gmail.com','juanmanueloddone74@gmail.com','lalito030217@gmail.com','licpuentegarat@gmail.com','memo.oddone@gmail.com','hugo_gaston@hotmail.com','walter@wnavarrete.com','johi.pirrello@gmail.com'])
export const norm = (v: unknown) => String(v ?? '').trim().toLowerCase()
export const isTest = (v: unknown) => knownTests.has(norm(v)) || /@example\.(com|invalid)$/.test(norm(v))
const testLeadIds = new Set(['f19efcd0-3f34-4a29-b24f-00c2534eb365','438fca2c-742f-4844-abcb-6f8d55459b9f'])
export const isCommercialLead = (lead: {email?:unknown;id?:string}) => !isTest(lead.email) && !testLeadIds.has(lead.id??'')
export function canAccessCommercial(user: {email?:string|null;email_confirmed_at?:string|null}|null|undefined, configured='') {
  const allowed=new Set(['juanoddone29@gmail.com','juanmanueloddone74@gmail.com','aedevincenzi@gmail.com',...configured.split(',').map(norm).filter(Boolean)])
  return Boolean(user?.email_confirmed_at && allowed.has(norm(user.email)))
}
type R = Record<string, any>
const latest = (values: unknown[]) => values.filter((v): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v))).sort().at(-1) ?? null
const earliest = (values: unknown[]) => values.filter((v): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v))).sort()[0] ?? null
const index = (rows: R[], field: string) => { const m = new Map<string,R[]>(); for (const r of rows) { const k=String(r[field] ?? ''); if(k) m.set(k,[...(m.get(k)??[]),r]) } return m }
const rank = ['Formulario recibido','Con match','Interés de una parte','Doble interés','Posvisita positiva','Contrato generado','Contrato aceptado','Pago aprobado','Firma completada']
export function stageForMatch(m:R, cs:R[], ps:R[], ss:R[]) {
  const step = ss.some(s=>s.status==='completed'&&s.completed_at)?8:ps.some(p=>p.status==='approved'&&p.approved_at)?7:cs.some(c=>c.tenant_agreed_at&&c.owner_agreed_at)?6:cs.some(c=>c.status==='generated'||c.status==='agreed'||c.status==='signed')?5:m.direct_closing_started_at?4:cs.length?5:m.tenant_post_visit_decision==='yes'&&m.owner_post_visit_decision==='yes'?4:m.ready_to_connect_at||m.tenant_interest_at&&m.owner_interest_at?3:m.tenant_interest_at||m.owner_interest_at?2:1
  return {step,stage:m.status==='discarded'?'Descartado':m.direct_closing_started_at&&step===4?'Cierre iniciado':step<4&&(m.direct_tenant_whatsapp_at||m.direct_owner_whatsapp_at)?'WhatsApp abierto':step<4&&(m.direct_tenant_viewed_at||m.direct_owner_viewed_at)?'Match consultado':rank[step]}
}
export function buildFollowup(d:Record<string,R[]>, scope:'launch'|'all') {
  const leads=DIRECT_CONTACT_ENABLED?d.leads:d.leads.filter(isCommercialLead)
  const confirmedEmails=new Set((d.confirmedEmails||[]).map(x=>norm(x.email)))
  const byId=new Map(leads.map(l=>[l.id,l]))
  const byRolePerson = new Map<string,R[]>()
  const keyFor = (l:R)=>`${l.role}:${norm(l.email)||l.id}`
  for(const l of leads){const k=keyFor(l); byRolePerson.set(k,[...(byRolePerson.get(k)??[]),l])}
  const cohortKeys=new Set(leads.filter(l=>scope==='all'||Date.parse(l.created_at)>=Date.parse(START)).map(keyFor))
  const contractByMatch=index(d.contracts,'lead_match_id'), payByMatch=index(d.payments,'lead_match_id'), payByContract=index(d.payments,'lead_contract_id'), signByContract=index(d.signings,'lead_contract_id'), appByLead=index(d.apps,'tenant_lead_id'), policyByApp=index(d.policies,'application_id')
  const matched:R[]=[]
  const matchesByKey=new Map<string,R[]>()
  for(const m of d.matches){
    const t=byId.get(m.tenant_lead_id), o=byId.get(m.owner_lead_id); if(!t||!o)continue
    const tk=keyFor(t),ok=keyFor(o); if(!cohortKeys.has(tk)&&!cohortKeys.has(ok))continue
    const cs=contractByMatch.get(m.id)??[],ps=[...(payByMatch.get(m.id)??[]),...cs.flatMap(c=>payByContract.get(c.id)??[])],ss=cs.flatMap(c=>signByContract.get(c.id)??[])
    const {step,stage}=stageForMatch(m,cs,ps,ss)
    const apps=appByLead.get(t.id)??[]
    const otherApps=(byRolePerson.get(tk)??[]).filter(l=>l.id!==t.id).flatMap(l=>appByLead.get(l.id)??[])
    const linkedPolicies=apps.flatMap(a=>policyByApp.get(a.id)??[]).filter(p=>cs.some(c=>c.id===p.lead_contract_id))
    const last=latest([m.created_at,m.tenant_interest_at,m.owner_interest_at,m.ready_to_connect_at,m.tenant_post_visit_decided_at,m.owner_post_visit_decided_at,m.direct_tenant_viewed_at,m.direct_owner_viewed_at,m.direct_tenant_whatsapp_at,m.direct_owner_whatsapp_at,m.direct_tenant_whatsapp_last_at,m.direct_owner_whatsapp_last_at,m.direct_tenant_requested_at,m.direct_tenant_help_at,m.direct_owner_help_at,m.direct_tenant_insurance_at,m.direct_owner_insurance_at,m.direct_closing_started_at,...cs.flatMap(c=>[c.created_at,c.updated_at,c.tenant_agreed_at,c.owner_agreed_at]),...ps.map(p=>p.approved_at),...ss.map(s=>s.completed_at)])
    const row={id:m.id,tenant:t.full_name,tenantEmail:t.email,tenantPhone:t.phone_normalized||t.phone,owner:o.full_name,ownerEmail:o.email,ownerPhone:o.phone_normalized||o.phone,zone:o.zone,tenantKey:tk,ownerKey:ok,score:m.score,step,stage,discarded:m.status==='discarded',created:m.created_at,last,tenantInterest:m.tenant_interest_at,ownerInterest:m.owner_interest_at,verified:m.tenant_verified_at,tenantViewed:m.direct_tenant_viewed_at,ownerViewed:m.direct_owner_viewed_at,tenantWhatsapp:m.direct_tenant_whatsapp_at,ownerWhatsapp:m.direct_owner_whatsapp_at,tenantWhatsappLast:m.direct_tenant_whatsapp_last_at,ownerWhatsappLast:m.direct_owner_whatsapp_last_at,tenantRequested:m.direct_tenant_requested_at,tenantHelp:m.direct_tenant_help_at,ownerHelp:m.direct_owner_help_at,tenantInsurance:m.direct_tenant_insurance_at,ownerInsurance:m.direct_owner_insurance_at,closingStarted:m.direct_closing_started_at,application:apps.filter(a=>a.submitted_at).map(a=>a.status).join(', ')|| (otherApps.some(a=>a.submitted_at)?'Solicitud en otro formulario':'Sin solicitud registrada'),hasApplication:apps.some(a=>a.submitted_at)||otherApps.some(a=>a.submitted_at),policy:linkedPolicies.map(p=>p.status).join(', ')||'Sin póliza vinculada',next:m.status==='discarded'||step===8?'Sin pendiente de cierre':m.direct_tenant_help_at||m.direct_owner_help_at?'Ayuda solicitada · facilitar contacto':m.direct_tenant_insurance_at||m.direct_owner_insurance_at?'Cotización de seguros solicitada':step===7?'Impulsar firma':step===6?'Revisar pago':step===5?'Completar aceptación':m.direct_closing_started_at?'Acompañar condiciones y garantía':m.direct_tenant_whatsapp_at||m.direct_owner_whatsapp_at?'Consultar si coordinaron visita o acordaron el alquiler':m.direct_tenant_viewed_at||m.direct_owner_viewed_at?'Acompañar consentimiento e identidad':step>=3?'Acompañar cierre / visita':m.tenant_interest_at?'Contactar propietario':m.owner_interest_at?'Contactar inquilino':'Mostrar coincidencia a ambas partes'}
    matched.push(row);for(const k of [tk,ok])matchesByKey.set(k,[...(matchesByKey.get(k)??[]),row])
  }
  const oldEmail=index(d.email,'lead_id'), push=index(d.push,'lead_id'), receipts=index(d.receipts,'lead_id'), tenantLinks=index(d.tenantLinks,'tenant_lead_id'),ownerLinks=index(d.ownerLinks,'owner_lead_id'),media=index(d.media,'lead_id')
  const outbox=index(d.outbox.map(r=>({...r,normalized:norm(r.recipient_email)})),'normalized')
  const people=[...byRolePerson.entries()].filter(([k])=>cohortKeys.has(k)).map(([key,ls])=>{
    const sorted=[...ls].sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))), l=sorted[sorted.length-1]
    const insuranceRequestedAt=latest(ls.map(l=>l.direct_insurance_requested_at))
    const ownMatches=(matchesByKey.get(key)??[]), activeMatches=ownMatches.filter(m=>!m.discarded), best=[...activeMatches].sort((a,b)=>b.step-a.step)[0]
    const first=earliest(ls.map(l=>l.created_at)), recentFirst=earliest(ls.filter(l=>Date.parse(l.created_at)>=Date.parse(START)).map(l=>l.created_at))
    const a=ls.flatMap(l=>appByLead.get(l.id)??[]).filter(a=>a.submitted_at), emailRows=ls.flatMap(l=>oldEmail.get(l.id)??[]), out=(outbox.get(norm(l.email))??[]).filter(r=>(!r.recipient_role||r.recipient_role===l.role)&&(!first||Date.parse(r.created_at??r.accepted_at??r.updated_at)>=Date.parse(first)))
    const latestApplication=[...a].sort((a,b)=>String(b.submitted_at).localeCompare(String(a.submitted_at)))[0]
    const acceptedAt=latest(out.filter(r=>r.status==='accepted').map(r=>r.accepted_at)), sentAt=latest(emailRows.filter(r=>r.status==='sent').map(r=>r.sent_at)), failed=latest([...out,...emailRows].filter(r=>r.status==='failed').map(r=>r.updated_at??r.created_at))
    const subs=ls.flatMap(l=>push.get(l.id)??[]), active=subs.filter(s=>!s.revoked_at), rc=ls.flatMap(l=>receipts.get(l.id)??[])
    const links=ls.flatMap(l=>l.role==='tenant'?tenantLinks.get(l.id)??[]:ownerLinks.get(l.id)??[])
    const opened=latest(links.map(r=>r.last_opened_at??r.first_opened_at)), clicked=latest(rc.map(r=>r.clicked_at)), displayed=latest(rc.map(r=>r.displayed_at)), delivered=latest(rc.map(r=>r.delivered_at)), pushAccepted=latest(rc.map(r=>r.provider_accepted_at))
    const last=latest([...ls.map(l=>l.created_at),...activeMatches.map(m=>m.last),...a.map(r=>r.updated_at??r.submitted_at),opened,clicked,displayed,delivered,acceptedAt,sentAt,failed,...subs.map(s=>s.updated_at??s.created_at)])
    const pendingMatches=activeMatches.filter(m=>m.step<8)
    const next=l.role==='tenant'&&a.length&&!activeMatches.length?'Captar propiedad compatible':pendingMatches.length?([...pendingMatches].sort((a,b)=>b.step-a.step)[0].next):activeMatches.length?'Sin pendiente de cierre':l.role==='owner'?'Revisar propiedad y candidatos':'Buscar propiedad compatible'
    return {insuranceRequestedAt,key,authConfirmed:DIRECT_CONTACT_ENABLED?confirmedEmails.has(norm(l.email)):undefined,contactConsented:DIRECT_CONTACT_ENABLED?ls.some(x=>x.direct_contact_consent_at&&x.direct_contact_consent_version==='2026-12-31-v1'&&x.direct_contact_consent_phone===(x.phone_normalized||x.phone||'').trim()):undefined,name:l.full_name,email:l.email,phone:l.phone_normalized||l.phone,role:l.role,zone:l.zone,first,recentFirst,forms:ls.length,stage:best?.stage??(ownMatches.length?'Matches descartados':'Formulario recibido'),matchCount:activeMatches.length,application:a.map(a=>a.status).join(', ')||'Sin solicitud registrada',hasApplication:a.length>0,applicationStatus:latestApplication?.status??null,applicationApprovedTotal:latestApplication?.approved_max_total_ars??null,applicationDecidedAt:latestApplication?.decided_at??null,initialQuoteStatus:latestApplication?.initial_quote_status??null,initialQuoteLabel:latestApplication?.initial_quote_id?initialQuoteLabel(latestApplication as InitialQuote):null,initialQuoteAmount:latestApplication?.initial_quote_amount_ars??null,initialQuoteDecidedAt:latestApplication?.initial_quote_decided_at??null,initialQuotePriority:!!latestApplication&&latestApplication.initial_quote_status==="accepted"&&initialQuoteEligible(latestApplication.status),photos:ls.reduce((n,l)=>n+(media.get(l.id)?.length??0),0),emailAcceptedAt:acceptedAt,legacySentAt:sentAt,emailFailedAt:failed,pushActive:active.length,pushAccepted,delivered,displayed,clicked,opened,last,next,matchIds:ownMatches.map(m=>m.id)}
  })
  return {people, matches:matched, totalPeople:new Set(people.map(p=>norm(p.email)||p.key)).size}
}
export async function loadFollowup(db:any, scope:'launch'|'all') {
  // Bounded, paginated snapshots. No documents, tokens, payloads, or subscription secrets.
  const read=async(table:string,fields:string,order='id')=>{const result:R[]=[];for(let from=0;from<10000;from+=1000){const {data,error}=await db.from(table).select(fields).order(order,{ascending:true}).range(from,from+999);if(error||!Array.isArray(data))throw new Error('followup source '+table);result.push(...data);if(data.length<1000)return result}throw new Error('followup limit '+table)}
  const [leads,matches,contracts,payments,signings,apps,policies,email,outbox,push,receipts,tenantLinks,ownerLinks,media]=await Promise.all([
    read('lead_intake','id,created_at,email,full_name,phone,phone_normalized,role,zone'+(DIRECT_CONTACT_ENABLED?',direct_contact_consent_at,direct_contact_consent_version,direct_contact_consent_phone,direct_insurance_requested_at':'')),read('lead_matches','id,created_at,tenant_lead_id,owner_lead_id,status,score,tenant_interest_at,owner_interest_at,tenant_verified_at,ready_to_connect_at,tenant_post_visit_decision,owner_post_visit_decision,tenant_post_visit_decided_at,owner_post_visit_decided_at'+(DIRECT_CONTACT_ENABLED?',direct_closing_started_at,direct_tenant_viewed_at,direct_owner_viewed_at,direct_tenant_whatsapp_at,direct_owner_whatsapp_at,direct_tenant_requested_at,direct_tenant_whatsapp_last_at,direct_owner_whatsapp_last_at,direct_tenant_help_at,direct_owner_help_at,direct_tenant_insurance_at,direct_owner_insurance_at':'')),read('lead_contracts','id,lead_match_id,created_at,updated_at,status,tenant_agreed_at,owner_agreed_at'),read('lead_payments','id,lead_match_id,lead_contract_id,status,approved_at'),read('signatura_contract_signings','id,lead_contract_id,status,completed_at'),read('caucion_applications','id,tenant_lead_id,status,submitted_at,updated_at,approved_max_total_ars,decided_at,'+INITIAL_QUOTE_FIELDS),read('caucion_policies','id,application_id,lead_contract_id,status'),read('lead_email_events','id,lead_id,status,sent_at,created_at,updated_at'),read('verlo_email_outbox','id,recipient_email,recipient_role,status,accepted_at,created_at,updated_at'),read('push_subscriptions','id,lead_id,created_at,updated_at,revoked_at'),read('push_delivery_receipts','delivery_id,lead_id,provider_accepted_at,delivered_at,displayed_at,clicked_at','delivery_id'),read('tenant_matches_access_tokens','id,tenant_lead_id,first_opened_at,last_opened_at'),read('owner_candidates_access_tokens','id,owner_lead_id,first_opened_at,last_opened_at'),read('owner_property_media','id,lead_id')])
  const confirmedEmails:R[]=[]
  if(DIRECT_CONTACT_ENABLED) {
    for(let page=1;page<=10;page++){
      const {data,error}=await db.auth.admin.listUsers({page,perPage:1000})
      if(error||!Array.isArray(data?.users))throw new Error("auth confirmation status unavailable")
      confirmedEmails.push(...data.users.filter((u:any)=>u.email_confirmed_at).map((u:any)=>({email:u.email})))
      if(data.users.length<1000)break
      if(page===10)throw new Error("auth confirmation report limit")
    }
  }
  return buildFollowup({leads,matches,contracts,payments,signings,apps,policies,email,outbox,push,receipts,tenantLinks,ownerLinks,media,confirmedEmails},scope)
}
