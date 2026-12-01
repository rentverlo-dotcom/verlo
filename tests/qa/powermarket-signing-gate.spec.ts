import { test, expect } from "@playwright/test"
import { checkPowerMarketSigningApproval } from "../../lib/powermarket/signing-approval"
import { mockSigningDb } from "./signing-gate-mock"
type Row=Record<string,unknown>
const app:Row={id:"application-A",tenant_lead_id:"tenant-A",status:"prequalified",
 decision_expires_at:"2099-01-01",created_at:"2026-11-01"}
const policy:Row={id:"policy-A",application_id:"application-A",lead_contract_id:"contract-A",
 status:"payment_confirmed",payment_confirmed_at:"2026-11-20",payment_confirmed_by:"partner-1"}
const check=(applications:Row[],policies:Row[],fail?:string)=>
 checkPowerMarketSigningApproval(mockSigningDb({
  caucion_applications:applications,caucion_policies:policies,
 },fail),{contractId:"contract-A",tenantLeadId:"tenant-A",contractContent:"Document content"})

test("no caucion is independent from PowerMarket",async()=>{
 expect(await check([],[])).toEqual({allowed:true,reason:"no_caucion"})
})
test("real partner payment confirmation unlocks exactly same contract",async()=>{
 expect(await check([app],[policy])).toEqual({allowed:true,reason:"caucion_payment_confirmed"})
})
for(const [description,applications,policies,reason] of [
 ["prequalification alone",[app],[],"caucion_payment_not_confirmed"],
 ["unpaid policy",[app],[{...policy,status:"pending"}],"caucion_payment_not_confirmed"],
 ["missing timestamp",[app],[{...policy,payment_confirmed_at:null}],"caucion_payment_not_confirmed"],
 ["missing partner",[app],[{...policy,payment_confirmed_by:null}],"caucion_payment_not_confirmed"],
 ["different contract",[app],[{...policy,lead_contract_id:"another"}],"caucion_payment_not_confirmed"],
 ["two policies",[app],[policy,{...policy,id:"policy-B"}],"caucion_payment_not_confirmed"],
 ["not approved application",[{...app,status:"submitted"}],[policy],"caucion_not_approved"],
 ["expired application",[{...app,decision_expires_at:"2020-01-01"}],[policy],"caucion_expired"],
 ["multiple applications",[app,{...app,id:"another"}],[policy],"ambiguous_caucion"],
] as const){
 test("PowerMarket denies "+description,async()=>{
  expect(await check([...applications],[...policies])).toEqual({allowed:false,reason})
 })
}
test("lookup errors always fail closed",async()=>{
 expect(await check([app],[policy],"caucion_applications"))
  .toEqual({allowed:false,reason:"caucion_lookup_unavailable"})
 expect(await check([app],[policy],"caucion_policies"))
  .toEqual({allowed:false,reason:"caucion_payment_lookup_unavailable"})
})
