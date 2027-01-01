import { createHash } from "node:crypto"
import { test, expect } from "@playwright/test"
import { checkPowerMarketSigningApproval } from "../../lib/powermarket/signing-approval"
import { mockSigningDb } from "./signing-gate-mock"

type Row = Record<string, unknown>
const content = "Document content"
const hash = createHash("sha256").update(content, "utf8").digest("hex")
const app: Row = {id:"application-A",tenant_lead_id:"tenant-A",status:"prequalified",
 decision_expires_at:"2099-01-01",created_at:"2026-11-01"}
const review: Row = {id:"review-A",application_id:"application-A",lead_contract_id:"contract-A",
 contract_content_sha256:hash,status:"pending",version:1}
const event: Row = {id:"event-A",application_id:"application-A",
 event_key:"powermarket:operation_approved:review-A",event_type:"operation_approved",
 actor_user_id:"partner-A",payload:{contract_id:"contract-A",review_id:"review-A",contract_sha256:hash}}
const params = {contractId:"contract-A",tenantLeadId:"tenant-A",contractContent:content}
const check = (applications: Row[], reviews: Row[] = [], events: Row[] = [], fail?: string) =>
 checkPowerMarketSigningApproval(mockSigningDb({
  lead_contracts:[{id:params.contractId,tenant_lead_id:params.tenantLeadId,direct_guarantee_mode:null,direct_caucion_application_id:null}],
  caucion_applications:applications,caucion_contract_reviews:reviews,caucion_events:events,
 },fail),params)

test("without caucion the ordinary signing requirements remain", async()=>{
 expect(await check([])).toEqual({allowed:true,reason:"no_caucion"})
})
test("operator approval of current version unlocks exactly that contract", async()=>{
 expect(await check([app],[review],[event]))
  .toMatchObject({allowed:true,reason:"operation_approved"})
})
for(const [description,apps,reviews,events,reason] of [
 ["no operation approval",[app],[review],[],"operation_not_approved"],
 ["no published PDF review",[app],[],[event],"operation_contract_review_pending"],
 ["superseded document",[app],[{...review,status:"superseded"}],[event],"operation_contract_review_pending"],
 ["changed rental contract",[app],[{...review,contract_content_sha256:"0".repeat(64)}],[event],"operation_contract_review_pending"],
 ["different application",[app],[{...review,application_id:"other"}],[event],"operation_contract_review_pending"],
 ["different contract",[app],[{...review,lead_contract_id:"other"}],[event],"operation_contract_review_pending"],
 ["different review event",[app],[review],[{...event,event_key:"powermarket:operation_approved:other"}],"operation_not_approved"],
 ["no authenticated actor",[app],[review],[{...event,actor_user_id:null}],"operation_not_approved"],
 ["wrong contract in event",[app],[review],[{...event,payload:{...event.payload as object,contract_id:"other"}}],"operation_not_approved"],
 ["wrong contract hash in event",[app],[review],[{...event,payload:{...event.payload as object,contract_sha256:"0".repeat(64)}}],"operation_not_approved"],
 ["unapproved application",[{...app,status:"submitted"}],[review],[event],"caucion_not_approved"],
 ["expired application",[{...app,decision_expires_at:"2020-01-01"}],[review],[event],"caucion_expired"],
 ["multiple applications",[app,{...app,id:"other"}],[review],[event],"ambiguous_caucion"],
] as const) {
 test("PowerMarket denies " + description, async()=>{
  expect(await check([...apps],[...reviews],[...events])).toMatchObject({allowed:false,reason})
 })
}
test("lookup errors remain fail-closed",async()=>{
 expect(await check([app],[review],[event],"caucion_applications"))
  .toMatchObject({allowed:false,reason:"caucion_lookup_unavailable"})
 expect(await check([app],[review],[event],"caucion_contract_reviews"))
  .toMatchObject({allowed:false,reason:"operation_review_lookup_failed"})
 expect(await check([app],[review],[event],"caucion_events"))
  .toMatchObject({allowed:false,reason:"operation_approval_lookup_failed"})
})
