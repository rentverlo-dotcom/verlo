import assert from "node:assert/strict"
import {reportWindow,summarizeCommercial,SIGNATURA_CREDIT_ARS} from "../lib/admin/commercial-funnel.ts"
const w=reportWindow(7,new Date("2026-12-09T13:00:00Z"))
assert.equal(w.since,"2026-12-02");assert.equal(w.until,"2026-12-08")
const d="2026-12-04T12:00:00Z"
const input={start:w.start,end:w.end,metaOk:true,metaRows:[{campaign_id:"1",spend:"1000"},{campaign_id:"2",spend:"2000"}],leads:[{id:"t",role:"tenant",meta_campaign_id:"1"},{id:"o",role:"owner",meta_campaign_id:"2"}],matches:[{id:"m",tenant_lead_id:"t",owner_lead_id:"o",created_at:d,owner_completed_at:d,ready_to_connect_at:d,tenant_post_visit_decided_at:d,owner_post_visit_decided_at:d}],payments:[{id:"p",provider_payment_id:"mp",lead_contract_id:"c",lead_match_id:"m",tenant_lead_id:"t",status:"approved",currency:"ARS",amount:59500,approved_at:d},{id:"p2",provider_payment_id:"mp",lead_contract_id:"c",lead_match_id:"m",tenant_lead_id:"t",status:"approved",currency:"ARS",amount:59500,approved_at:d}],policies:[{id:"pol",application_id:"a",lead_contract_id:"c",payment_confirmed_at:d}],quotes:[{id:"q",created_at:d}],applications:[{id:"a",tenant_lead_id:"t",submitted_at:d}],identities:[{verification_status:"verified",verified_at:d}],signatures:[{lead_contract_id:"c",status:"completed",completed_at:d}]}
const r=summarizeCommercial(input)
assert.equal(r.costMatch,3000);assert.equal(r.costVisit,3000);assert.equal(r.costContract,3000);assert.equal(r.costPolicy,3000)
assert.equal(r.allPaidContracts,1);assert.equal(r.contractRevenue,59500);assert.equal(r.linkedPolicyRevenue,59500);assert.equal(r.paidWithPolicy,1);assert.equal(r.issuedPolicies,0)
assert.equal(r.minCredits,3);assert.equal(r.estimatedMinSignatureCost,3*SIGNATURA_CREDIT_ARS);assert.equal(r.roi,null);assert.equal(r.policyCommissionEarned,null)
assert.equal(r.cplTenant,1000);assert.equal(r.costOwnerCompletion,2000)
assert.equal(summarizeCommercial({...input,metaOk:false,metaRows:[]}).costMatch,null)
assert.equal(summarizeCommercial({...input,leads:[...input.leads,{id:"x",role:"owner",meta_campaign_id:"1"}]}).cplTenant,null)
console.log("commercial funnel: all assertions passed")
