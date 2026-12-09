import { test, expect } from "@playwright/test"
import { checkTraditionalSigningReadiness } from "../../lib/identik/traditional-signing-preflight"
import { mockSigningDb } from "./signing-gate-mock"
type Row=Record<string,unknown>
const contract:Row={id:"contract-A",lead_match_id:"match-A",tenant_lead_id:"tenant-A",
 owner_lead_id:"owner-A",status:"agreed",content:"Signed rental contract",
 tenant_agreed_at:"2026-11-09",owner_agreed_at:"2026-11-09"}
const match:Row={id:"match-A",tenant_lead_id:"tenant-A",owner_lead_id:"owner-A",
 ready_to_connect_at:"2026-11-09",tenant_paid_at:"2026-11-09",
 tenant_post_visit_decision:"yes",owner_post_visit_decision:"yes"}
const rental:Row={id:"rental-A",lead_contract_id:"contract-A",lead_match_id:"match-A",tenant_lead_id:"tenant-A"}
const payment:Row={id:"payment-A",tenant_lead_id:"tenant-A",status:"approved",lead_contract_id:"contract-A",
 lead_match_id:"match-A",consumed_rental_id:"rental-A"}
const application:Row={id:"application-A",tenant_lead_id:"tenant-A",status:"prequalified",
 created_at:"2026-11-09",decision_expires_at:"2099-01-01"}
const policy:Row={id:"policy-A",application_id:"application-A",lead_contract_id:"contract-A",
 status:"payment_confirmed",payment_confirmed_at:"2026-11-10",payment_confirmed_by:"partner-A"}
type Inputs={contract?:Row|null,match?:Row|null,rentals?:Row[],payments?:Row[],
 applications?:Row[],policies?:Row[],reviews?:Row[],events?:Row[],guarantors?:Row[],fail?:string}
const verify=(o:Inputs={})=>checkTraditionalSigningReadiness(mockSigningDb({
 lead_contracts:o.contract===null?[]:[o.contract||contract],
 lead_matches:o.match===null?[]:[o.match||match],
 rentals:o.rentals??[rental],lead_payments:o.payments??[payment],
 caucion_applications:o.applications??[],caucion_policies:o.policies??[],
 caucion_contract_reviews:o.reviews??[],caucion_events:o.events??[],
 contract_guarantors:o.guarantors??[],
},o.fail),"contract-A")

test("ordinary paid, agreed contract passes without caucion",async()=>{
 expect(await verify()).toEqual({allowed:true,reason:"no_caucion"})
})
test("draft/unagreed contract, mismatched match and unpaid renter cannot sign",async()=>{
 for(const change of [{status:"generated"},{tenant_agreed_at:null},{owner_agreed_at:null},{content:""}]){
  expect((await verify({contract:{...contract,...change}})).allowed).toBe(false)
 }
 for(const change of [{tenant_paid_at:null},{owner_post_visit_decision:"no"},{tenant_post_visit_decision:"pending"},{owner_lead_id:"other"}]){
  expect(await verify({match:{...match,...change}})).toMatchObject({allowed:false,reason:"match_not_eligible"})
 }
 expect(await verify({payments:[]})).toEqual({allowed:false,reason:"verlo_payment_not_verified"})
 expect(await verify({rentals:[]})).toEqual({allowed:false,reason:"rental_payment_link_unavailable"})
 expect(await verify({payments:[{...payment,consumed_rental_id:"another"}]}))
  .toEqual({allowed:false,reason:"verlo_payment_not_verified"})
})
test("PowerMarket approval is required for the same signed contract version",async()=>{
 const hash=(await import("node:crypto")).createHash("sha256").update(String(contract.content)).digest("hex")
 const review={id:"review-A",application_id:application.id,lead_contract_id:contract.id,
  contract_content_sha256:hash,status:"pending",version:1}
 const event={id:"event-A",application_id:application.id,
  event_key:"powermarket:operation_approved:"+review.id,event_type:"operation_approved",
  actor_user_id:"partner-A",payload:{review_id:review.id,contract_id:contract.id,contract_sha256:hash}}
 expect(await verify({applications:[application]}))
  .toEqual({allowed:false,reason:"operation_contract_review_pending"})
 expect(await verify({applications:[application],reviews:[review],events:[event]}))
  .toEqual({allowed:true,reason:"operation_approved"})
 expect(await verify({applications:[application],reviews:[review],events:[]}))
  .toEqual({allowed:false,reason:"operation_not_approved"})
})
test("expired/ambiguous caucion, guarantor not accepted and database errors fail closed",async()=>{
 expect(await verify({applications:[{...application,decision_expires_at:"2020-01-01"}]}))
  .toEqual({allowed:false,reason:"caucion_expired"})
 expect(await verify({applications:[application,{...application,id:"application-B"}]}))
  .toEqual({allowed:false,reason:"ambiguous_caucion"})
 expect(await verify({guarantors:[{id:"g",lead_contract_id:"contract-A",status:"invited",auth_user_id:null}]}))
  .toEqual({allowed:false,reason:"guarantor_signature_flow_pending"})
 for(const table of ["lead_contracts","lead_matches","rentals","lead_payments","contract_guarantors","caucion_applications"]){
  expect((await verify({fail:table})).allowed,table).toBe(false)
 }
})
