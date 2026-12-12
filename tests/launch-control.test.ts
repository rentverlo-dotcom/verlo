import assert from "node:assert/strict"
import { launchWindow, summarizeLaunch } from "../lib/admin/launch-control.ts"

const time = new Date("2026-12-12T13:00:00Z")
const all = launchWindow("all",time)
const yesterday = launchWindow("yesterday",time)
const today = launchWindow("today",time)
assert.equal(all.start,"2026-12-09T03:00:00.000Z")
assert.equal(yesterday.start,"2026-12-11T03:00:00.000Z")
assert.equal(yesterday.end,"2026-12-12T03:00:00.000Z")
assert.equal(today.start,"2026-12-12T03:00:00.000Z")
assert.equal(launchWindow("today",new Date("2026-12-12T02:59:00Z")).since,"2026-12-11")
const d="2026-12-11T13:00:00Z", nowDay="2026-12-12T03:00:00Z", old="2026-12-08T13:00:00Z"
const lead=(id:string,email:string,created_at:string,role="tenant")=>({id,email,created_at,role,intent:role==="owner"?"owner_new_listing":"tenant_search"})
const data={
  leads:[lead("old","return@demo.org",old),lead("a","a@demo.org",d),lead("dup"," A@demo.org ",d),lead("return","return@demo.org",d),lead("owner","owner@demo.org",d,"owner"),lead("today","today@demo.org",nowDay),lead("test","juanoddone29@gmail.com",d,"owner"),lead("qa","qa@example.com",d),lead("oldOwner","historic@demo.org",old,"owner"),{...lead("paid","paid@demo.org",d),utm_medium:"paid",utm_campaign:"123"}],
  media:[{id:"media",lead_id:"owner",created_at:d,r2_key:"owner-media/file"}],
  matches:[{id:"m",tenant_lead_id:"a",owner_lead_id:"oldOwner",created_at:d,ready_to_connect_at:nowDay},{id:"testmatch",tenant_lead_id:"a",owner_lead_id:"test",created_at:d}],
  contracts:[{id:"c",lead_match_id:"m",tenant_lead_id:"a",owner_lead_id:"oldOwner",created_at:d}],
  payments:[{id:"p1",lead_contract_id:"c",status:"approved",currency:"ARS",provider_payment_id:"same",amount:119000,approved_at:d},{id:"p2",lead_contract_id:"c",status:"approved",currency:"ARS",provider_payment_id:"same",amount:119000,approved_at:d}],
  signatures:[{id:"signed",lead_contract_id:"c",status:"completed",completed_at:nowDay}],profiles:[],identities:[],applications:[{id:"app",tenant_lead_id:"a",submitted_at:d}],caucionEvents:[{id:"evt",application_id:"app",event_type:"operation_approved",created_at:nowDay}],quotes:[],policies:[],push:[{id:"p",lead_id:"a",status:"sent",created_at:d,sent_at:d}],outbox:[{id:"e",recipient_email:"A@demo.org",status:"accepted",created_at:d,accepted_at:d}],subscriptions:[],tenantLinks:[],ownerLinks:[],tempDemands:[],tempProperties:[],tempMatches:[],tempReservations:[],tempContracts:[],tempSignatures:[]
}
const a=summarizeLaunch(all,data), y=summarizeLaunch(yesterday,data), t=summarizeLaunch(today,data)
assert.equal(a.forms,6); assert.equal(a.people,5); assert.equal(a.newPeople,4)
assert.equal(y.forms,5); assert.equal(y.newPeople,3); assert.equal(y.ownerForms,1); assert.equal(y.propertiesWithMedia,1)
assert.equal(t.forms,1);assert.equal(t.newPeople,1)
assert.equal(a.matches,1);assert.equal(y.doubleOk,0);assert.equal(t.doubleOk,1)
assert.equal(a.revenue,119000);assert.equal(a.paidContracts,1);assert.equal(y.signed,0);assert.equal(t.signed,1)
assert.equal(a.paidForms,1);assert.equal(a.pushSent,1);assert.equal(a.emailAccepted,1);assert.equal(t.operationApproved,1);assert.equal(y.operationApproved,0)
console.log("PASS: fechas Argentina, cohorte, deduplicación, exclusión QA, multimedia, matches, pagos y notificaciones")
