import { realAdCounts } from "./ad-attribution"
import type { Row } from "./commercial-funnel"
import { mergeTraditionalPayments } from "./powermarket-accounting"

export const LAUNCH = "2026-12-09T03:00:00.000Z"
export type LaunchPeriod = "yesterday" | "today" | "all"
export function launchWindow(period: LaunchPeriod, now = new Date()) {
  const date = new Date(now.getTime()-3*3600000).toISOString().slice(0,10)
  const midnight = Date.parse(date+"T03:00:00.000Z")
  const yesterday = new Date(midnight-86400000).toISOString()
  const start = period==="all" ? LAUNCH : new Date(Math.max(Date.parse(LAUNCH), period==="today" ? midnight : Date.parse(yesterday))).toISOString()
  const end = period==="yesterday" ? new Date(Math.max(Date.parse(LAUNCH),midnight)).toISOString() : now.toISOString()
  return {start,end,since:start.slice(0,10),until:period==="yesterday"?yesterday.slice(0,10):date}
}
type Window = ReturnType<typeof launchWindow>
const s=(v:unknown)=>typeof v==="string"?v:""
const email=(v:unknown)=>s(v).trim().toLowerCase()
const testEmail=(v:unknown)=>{const e=email(v);return e.endsWith("@example.com")||e.endsWith("@example.invalid")||["juanoddone29@gmail.com","juancho12oddone@gmail.com"].includes(e)}
const person=(r:Row)=>email(r.email)||("lead:"+s(r.id))
const count=(rows:Row[], key:string)=>new Set(rows.map(r=>s(r[key])).filter(Boolean)).size
const people=(rows:Row[])=>new Set(rows.map(person)).size
const campaign=(r:Row)=>s(r.meta_campaign_id)||s(r.utm_campaign)
const paid=(r:Row)=>Boolean(s(r.fbclid)||s(r.meta_campaign_id)||s(r.meta_ad_id)||s(r.utm_medium).toLowerCase()==="paid")
const byTime=(a:Row,b:Row)=>Date.parse(s(a.created_at))-Date.parse(s(b.created_at))||s(a.id).localeCompare(s(b.id))
export function summarizeLaunch(w:Window, data:Record<string,Row[]>) {
  const inPeriod=(v:unknown)=>Date.parse(s(v))>=Date.parse(w.start)&&Date.parse(s(v))<Date.parse(w.end)
  const sinceLaunch=(v:unknown)=>Date.parse(s(v))>=Date.parse(LAUNCH)&&Date.parse(s(v))<Date.parse(w.end)
  const leads=data.leads.filter(r=>!testEmail(r.email)).sort(byTime)
  const first=new Map<string,Row>()
  for(const r of leads) if(!first.has(person(r)))first.set(person(r),r)
  const forms=leads.filter(r=>inPeriod(r.created_at))
  const cohort=leads.filter(r=>sinceLaunch(r.created_at))
  const cohortIds=new Set(cohort.map(r=>s(r.id)))
  const cohortEmails=new Set(cohort.map(r=>email(r.email)).filter(Boolean))
  const cohortLead=(v:unknown)=>cohortIds.has(s(v))
  const cohortEmail=(v:unknown)=>cohortEmails.has(email(v))
  const leadById=new Map(leads.map(r=>[s(r.id),r]))
  const validIds=new Set(leadById.keys())
  const newPeople=[...first.values()].filter(r=>inPeriod(r.created_at))
  const owners=forms.filter(r=>r.role==="owner"&&r.intent==="owner_new_listing")
  const mediaIds=new Set(data.media.filter(r=>Date.parse(s(r.created_at))<Date.parse(w.end)&&s(r.r2_key)).map(r=>s(r.lead_id)))
  const matches=data.matches.filter(r=>validIds.has(s(r.owner_lead_id))&&validIds.has(s(r.tenant_lead_id))&&(cohortLead(r.owner_lead_id)||cohortLead(r.tenant_lead_id)))
  const matchIds=new Set(matches.map(r=>s(r.id)))
  const newMatches=matches.filter(r=>inPeriod(r.created_at))
  const withMatches=new Set(newMatches.flatMap(r=>[s(r.owner_lead_id),s(r.tenant_lead_id)]).filter(cohortLead).map(id=>person(leadById.get(id)!)))
  const contracts=data.contracts.filter(r=>validIds.has(s(r.owner_lead_id))&&validIds.has(s(r.tenant_lead_id))&&(cohortLead(r.owner_lead_id)||cohortLead(r.tenant_lead_id)||matchIds.has(s(r.lead_match_id))))
  const contractIds=new Set(contracts.map(r=>s(r.id)))
  const payments=data.payments.filter(r=>r.status==="approved"&&r.currency==="ARS"&&inPeriod(r.approved_at)&&contractIds.has(s(r.lead_contract_id)))
  const uniquePayments=new Map<string,Row>()
  for(const p of payments){const id=s(p.provider_payment_id)||s(p.id);if(!uniquePayments.has(id))uniquePayments.set(id,p)}
  const applications=data.applications.filter(r=>cohortLead(r.tenant_lead_id))
  const applicationIds=new Set(applications.map(r=>s(r.id)))
  const policies=data.policies.filter(r=>applicationIds.has(s(r.application_id)))
  const events=data.caucionEvents.filter(r=>applicationIds.has(s(r.application_id))&&inPeriod(r.created_at))
  const push=data.push.filter(r=>cohortLead(r.lead_id))
  const outbox=data.outbox.filter(r=>cohortEmail(r.recipient_email))
  const subs=data.subscriptions.filter(r=>cohortLead(r.lead_id))
  const byCampaign=new Map<string,Row[]>()
  for(const r of forms){const key=campaign(r)||"Sin ID de campaña";const rows=byCampaign.get(key)||[];rows.push(r);byCampaign.set(key,rows)}
  const daily=new Map<string,Row[]>()
  for(const r of forms){const key=new Date(Date.parse(s(r.created_at))-3*3600000).toISOString().slice(0,10);const rows=daily.get(key)||[];rows.push(r);daily.set(key,rows)}
  const tempDemands=data.tempDemands.filter(r=>!testEmail(r.tenant_email))
  const tempProperties=data.tempProperties.filter(r=>!testEmail(r.owner_email))
  const tempDemandIds=new Set(tempDemands.map(r=>s(r.id)))
  const tempPropertyIds=new Set(tempProperties.map(r=>s(r.id)))
  const tempCohortDemands=new Set(tempDemands.filter(r=>sinceLaunch(r.created_at)).map(r=>s(r.id)))
  const tempCohortProperties=new Set(tempProperties.filter(r=>sinceLaunch(r.created_at)).map(r=>s(r.id)))
  const tempMatches=data.tempMatches.filter(r=>tempDemandIds.has(s(r.demand_id))&&tempPropertyIds.has(s(r.property_id))&&(tempCohortDemands.has(s(r.demand_id))||tempCohortProperties.has(s(r.property_id))))
  const tempMatchIds=new Set(tempMatches.map(r=>s(r.id)))
  const reservations=data.tempReservations.filter(r=>tempMatchIds.has(s(r.match_id)))
  const reservationIds=new Set(reservations.map(r=>s(r.id)))
  const tempContracts=data.tempContracts.filter(r=>reservationIds.has(s(r.reservation_id)))
  const tempContractIds=new Set(tempContracts.map(r=>s(r.id)))
  const tempUsers=new Set([...tempDemands.filter(r=>inPeriod(r.created_at)).map(r=>email(r.tenant_email)||"demand:"+s(r.id)),...tempProperties.filter(r=>inPeriod(r.created_at)).map(r=>email(r.owner_email)||"property:"+s(r.id))])
  return {
    tempPeople:tempUsers.size,tempDemands:tempDemands.filter(r=>inPeriod(r.created_at)).length,tempProperties:tempProperties.filter(r=>inPeriod(r.created_at)).length,
    tempMatches:tempMatches.filter(r=>inPeriod(r.created_at)).length,tempReservations:reservations.filter(r=>inPeriod(r.created_at)).length,tempConfirmed:reservations.filter(r=>inPeriod(r.confirmed_at)).length,
    tempContracts:tempContracts.filter(r=>inPeriod(r.created_at)).length,tempSigned:count(data.tempSignatures.filter(r=>r.status==="completed"&&inPeriod(r.completed_at)&&tempContractIds.has(s(r.temporary_contract_id))),"temporary_contract_id"),
    linksOpened:new Set([...data.tenantLinks.filter(r=>cohortLead(r.tenant_lead_id)&&inPeriod(r.first_opened_at)).map(r=>person(leadById.get(s(r.tenant_lead_id))!)),...data.ownerLinks.filter(r=>cohortLead(r.owner_lead_id)&&inPeriod(r.first_opened_at)).map(r=>person(leadById.get(s(r.owner_lead_id))!))]).size,
    adAttribution:realAdCounts(forms),
    forms:forms.length, people:people(forms), newPeople:newPeople.length,
    newTenants:newPeople.filter(r=>r.role==="tenant").length,newOwners:newPeople.filter(r=>r.role==="owner").length,
    tenantForms:forms.filter(r=>r.role==="tenant").length,ownerForms:owners.length,
    propertiesWithMedia:owners.filter(r=>mediaIds.has(s(r.id))).length,
    paidForms:forms.filter(paid).length, paidPeople:people(forms.filter(paid)), unknownForms:forms.filter(r=>!paid(r)).length,
    campaigns:[...byCampaign].map(([id,rows])=>({id,forms:rows.length,people:people(rows),tenant:rows.filter(r=>r.role==="tenant").length,owner:rows.filter(r=>r.role==="owner").length})),
    daily:[...daily].map(([date,rows])=>({date,forms:rows.length,people:people(rows),newPeople:newPeople.filter(r=>new Date(Date.parse(s(r.created_at))-3*3600000).toISOString().slice(0,10)===date).length,tenant:rows.filter(r=>r.role==="tenant").length,owner:rows.filter(r=>r.role==="owner").length})),
    cohortForms:cohort.length,cohortPeople:people(cohort),
    linkedProfiles:count(data.profiles.filter(r=>cohortLead(r.lead_id)&&inPeriod(r.created_at)),"user_id"),
    verified:count(data.identities.filter(r=>cohortEmail(r.tenant_email)&&r.verification_status==="verified"&&inPeriod(r.verified_at)),"tenant_user_id"),
    matches:newMatches.length,peopleWithMatches:withMatches.size,
    tenantInterest:matches.filter(r=>inPeriod(r.tenant_interest_at)).length,
    ownerInterest:matches.filter(r=>inPeriod(r.owner_interest_at)).length,
    doubleOk:matches.filter(r=>inPeriod(r.ready_to_connect_at)).length,
    visits:matches.filter(r=>r.tenant_post_visit_decision==="yes"&&r.owner_post_visit_decision==="yes"&&r.tenant_post_visit_decided_at&&r.owner_post_visit_decided_at&&inPeriod(Date.parse(s(r.tenant_post_visit_decided_at))>Date.parse(s(r.owner_post_visit_decided_at))?r.tenant_post_visit_decided_at:r.owner_post_visit_decided_at)).length,
    contracts:contracts.filter(r=>inPeriod(r.created_at)).length, paidContracts:count(payments,"lead_contract_id"),
    signed:count(data.signatures.filter(r=>r.status==="completed"&&inPeriod(r.completed_at)&&contractIds.has(s(r.lead_contract_id))),"lead_contract_id"),
    applications:applications.filter(r=>inPeriod(r.submitted_at)).length,
    prequalified:count(events.filter(r=>r.event_type==="application_prequalified"),"application_id"),
    operationApproved:count(events.filter(r=>r.event_type==="operation_approved"),"application_id"),
    quotes:data.quotes.filter(r=>applicationIds.has(s(r.application_id))&&inPeriod(r.created_at)).length,
    policiesPaid:policies.filter(r=>inPeriod(r.payment_confirmed_at)).length,
    policiesIssued:policies.filter(r=>inPeriod(r.issued_at)).length,
    revenue:[...uniquePayments.values()].reduce((sum,r)=>sum+Number(r.amount||0),0),
    pushSent:push.filter(r=>inPeriod(r.sent_at)&&r.status==="sent").length,
    pushFailed:push.filter(r=>inPeriod(r.created_at)&&r.status==="failed").length,
    emailAccepted:outbox.filter(r=>inPeriod(r.accepted_at)&&r.status==="accepted").length,
    emailFailed:outbox.filter(r=>inPeriod(r.created_at)&&r.status==="failed").length,
    subscribed:count(subs.filter(r=>inPeriod(r.created_at)),"lead_id"),
  }
}

// All queries are read only; service credentials stay in the existing server page.
export async function getLaunchData(db:any,w:Window) {
  const read=async(table:string,fields:string,filter:(q:any)=>any=(q)=>q,order="id"):Promise<Row[]>=>{
    const result:Row[]=[]
    for(let from=0;from<50000;from+=1000){
      const {data,error}=await filter(db.from(table).select(fields)).order(order,{ascending:true}).range(from,from+999)
      if(error||!Array.isArray(data))throw new Error("launch_source:"+table)
      result.push(...data)
      if(data.length<1000)return result
    }
    throw new Error("launch_limit:"+table)
  }
  const since=(col:string)=>(q:any)=>q.gte(col,LAUNCH).lt(col,w.end)
  const anySince=(cols:string[])=>(q:any)=>q.or(cols.map(c=>"and("+c+".gte."+LAUNCH+","+c+".lt."+w.end+")").join(","))
  const history=(q:any)=>q.lt("created_at",w.end)
  const [leads,media,matches,contracts,payments,signatures,profiles,identities,applications,caucionEvents,quotes,legacyPolicies,accounting,push,outbox,subscriptions,tenantLinks,ownerLinks,tempDemands,tempProperties,tempMatches,tempReservations,tempContracts,tempSignatures]=await Promise.all([
    read("lead_intake","id,email,role,intent,created_at,utm_medium,utm_campaign,utm_term,utm_content,fbclid,meta_campaign_id,meta_adset_id,meta_ad_id",history),
    read("owner_property_media","id,lead_id,created_at,r2_key",since("created_at")),
    read("lead_matches","id,tenant_lead_id,owner_lead_id,created_at,tenant_interest_at,owner_interest_at,ready_to_connect_at,tenant_post_visit_decision,owner_post_visit_decision,tenant_post_visit_decided_at,owner_post_visit_decided_at",anySince(["created_at","tenant_interest_at","owner_interest_at","ready_to_connect_at","tenant_post_visit_decided_at","owner_post_visit_decided_at"])),
    read("lead_contracts","id,lead_match_id,tenant_lead_id,owner_lead_id,created_at",history),
    read("lead_payments","id,lead_contract_id,provider_payment_id,amount,currency,status,approved_at",since("approved_at")),
    read("signatura_contract_signings","id,lead_contract_id,status,completed_at",since("completed_at")),
    read("user_profiles","user_id,lead_id,created_at",since("created_at"),"user_id"),
    read("signatura_tenant_identity_bindings","tenant_user_id,tenant_email,verification_status,verified_at",since("verified_at"),"tenant_user_id"),
    read("caucion_applications","id,tenant_lead_id,submitted_at",history),
    read("caucion_events","id,application_id,event_type,created_at",since("created_at")),
    read("caucion_quotes","id,application_id,created_at",since("created_at")),
    read("caucion_policies","id,application_id,lead_contract_id,payment_confirmed_at,issued_at",anySince(["payment_confirmed_at","issued_at"])),
    read("powermarket_accounting_operations","id:operation_id,application_id,lead_contract_id:operation_id,payment_confirmed_at,issued_at",q=>since("payment_confirmed_at")(q).eq("source","verlo").eq("is_test",false),"operation_id"),
    read("lead_notification_events","id,lead_id,status,created_at,sent_at",anySince(["created_at","sent_at"])),
    read("verlo_email_outbox","id,recipient_email,status,created_at,accepted_at",anySince(["created_at","accepted_at"])),
    read("push_subscriptions","id,lead_id,created_at",since("created_at")),
    read("tenant_matches_access_tokens","id,tenant_lead_id,first_opened_at",since("first_opened_at")),
    read("owner_candidates_access_tokens","id,owner_lead_id,first_opened_at",since("first_opened_at")),
    read("temporary_demands","id,tenant_email,created_at",history),
    read("temporary_properties","id,owner_email,created_at",history),
    read("temporary_matches","id,demand_id,property_id,created_at",history),
    read("temporary_reservations","id,match_id,created_at,confirmed_at",history),
    read("temporary_contracts","id,reservation_id,created_at",history),
    read("signatura_temporary_contract_signings","id,temporary_contract_id,status,completed_at",since("completed_at")),
  ])
  const policies=mergeTraditionalPayments(legacyPolicies,accounting)
  const period=(col:string)=>(q:any)=>q.gte(col,w.start).lt(col,w.end)
  const [ledger,initialQuotes,soloApplications]=await Promise.all([
    read("lead_meta_events","lead_id,status,created_at",period("created_at"),"lead_id").catch(()=>null),
    read("solo_caucion_quote_requests","id,email,created_at,marketing_attribution,application_id",history).catch(()=>null),
    read("solo_caucion_requests","id,email,created_at,marketing_attribution",period("created_at")).catch(()=>null),
  ])
  const ledgerCounts=ledger===null?null:{pending:ledger.filter(r=>r.status==="pending").length,sent:ledger.filter(r=>r.status==="sent").length,failed:ledger.filter(r=>r.status==="failed").length,skipped:ledger.filter(r=>r.status==="skipped").length}
  const toCaucionRows=(rows:Row[])=>rows.filter(r=>!testEmail(r.email)).map(r=>({...r,...(r.marketing_attribution&&typeof r.marketing_attribution==="object"?r.marketing_attribution:{}),role:"tenant"}))
  const quoteByApplication=new Map<unknown,Row>((initialQuotes||[]).filter(r=>r.application_id).map(r=>[r.application_id,r]))
  const initialQuoteAttribution=initialQuotes===null?null:realAdCounts(toCaucionRows(initialQuotes.filter(r=>Date.parse(s(r.created_at))>=Date.parse(w.start)&&Date.parse(s(r.created_at))<Date.parse(w.end))))
  const soloApplicationAttribution=soloApplications===null?null:realAdCounts(toCaucionRows(soloApplications.map(r=>({...r,marketing_attribution:r.marketing_attribution||quoteByApplication.get(r.id)?.marketing_attribution}))))
  return {...summarizeLaunch(w,{leads,media,matches,contracts,payments,signatures,profiles,identities,applications,caucionEvents,quotes,policies,push,outbox,subscriptions,tenantLinks,ownerLinks,tempDemands,tempProperties,tempMatches,tempReservations,tempContracts,tempSignatures}),ledgerCounts,initialQuoteAttribution,soloApplicationAttribution}
}

