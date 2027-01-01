// Run the real endpoint against a synthetic PostgREST transport. No database
// keys, no provider delivery, no real data.
import {test,expect} from "@playwright/test"
import {registerHooks} from "node:module"
import webpush from "web-push"
test("owner-only economic draft remains private; only finalization checks guarantee",async()=>{
 const hook=registerHooks({resolve(specifier,context,next){return next(specifier==="next/server"?"next/server.js":specifier,context)}})
 const env={...process.env},oldFetch=global.fetch
 const vapid=webpush.generateVAPIDKeys()
 Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:"https://anptswspguyotnasoacq.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"qa-fictitious",NEXT_PUBLIC_VERLO_DIRECT_CONTACT:"true",NEXT_PUBLIC_VAPID_PUBLIC_KEY:vapid.publicKey,VAPID_PRIVATE_KEY:vapid.privateKey,VAPID_SUBJECT:"mailto:qa@example.com"})
 const token="a".repeat(64)
 const contract:any={id:"contract",owner_lead_id:"owner",tenant_lead_id:"tenant",status:"draft",content:null,terms_json:{owner_dni:"12345678",guarantee_type:"Garante personal"},updated_at:"2026-12-31",direct_guarantee_mode:"personal"}
 const access={contract_id:contract.id,lead_id:"owner",role:"owner",expires_at:"2099-01-01",revoked_at:null}
 const tablesCalled:string[]=[],updates:any[]=[]
 global.fetch=async(input,init)=>{
  const u=new URL(String(input));expect(u.origin).toBe("https://anptswspguyotnasoacq.supabase.co")
  const t=u.pathname.split("/").pop()!;tablesCalled.push(t)
  if(t==="lead_contract_access_tokens")return Response.json([access])
  if(t==="lead_contracts"){
    if(init?.method==="PATCH"){
      expect(u.searchParams.get("updated_at")).toBe("eq."+contract.updated_at)
      expect(u.searchParams.get("content")).toBe("is.null")
      const patch=JSON.parse(String(init.body));updates.push(patch);Object.assign(contract,patch)
      return Response.json([{id:contract.id}])
    }
    return Response.json([contract])
  }
  if(t==="contract_guarantors")return Response.json([{id:"already-invited"}])
  throw Error("Unexpected API/table call "+t)
 }
 const draft={monthly_price:"700000",deposit:"700000",start_date:"2027-02-01",end_date:"2029-02-01",adjustment_method:"IPC",expenses:"Ordinarias",services:"Inquilino",payment_method:"Transferencia",payment_details:"A convenir",guarantee_type:"Seguro de caución",guarantee_details:"No debe sobreescribirse",pets_policy:"No",insurance_terms:"A convenir",special_conditions:""}
 try{
  const {NextRequest}=await import("next/server")
  const {POST}=await import("../../app/api/closing-economic-draft/route")
  const request=(finalize=false,data=draft)=>POST(new NextRequest("http://127.0.0.1/api/closing-economic-draft",{method:"POST",body:JSON.stringify({token,draft:data,finalize}),headers:{"Content-Type":"application/json"}}))
  access.role="tenant";expect((await request()).status).toBe(403);expect(updates).toHaveLength(0)
  access.role="owner";access.lead_id="other";expect((await request()).status).toBe(403);expect(updates).toHaveLength(0)
  access.lead_id="owner";contract.status="generated";expect((await request()).status).toBe(409);contract.status="draft"
  tablesCalled.length=0
  const result=await request();expect(result.status).toBe(200);expect(await result.json()).toMatchObject({saved:true,finalized:false})
  expect(tablesCalled).toEqual(["lead_contract_access_tokens","lead_contracts","lead_contracts"])
  expect(contract.terms_json.owner_dni).toBe("12345678")
  expect(contract.terms_json.guarantee_type).toBe("Garante personal")
  expect(contract.terms_json.owner_economic_draft.guarantee_type).toBe("")
  expect(contract.terms_json.owner_economic_draft.guarantee_details).toBe("")
  expect(contract.terms_json.owner_economic_finalized_at).toBeNull()
  expect((await request(true,{...draft,monthly_price:""})).status).toBe(400)
  const final=await request(true);expect(final.status).toBe(200);expect(await final.json()).toMatchObject({saved:true,finalized:true})
  expect(contract.terms_json.owner_economic_finalized_at).toBeTruthy()
  expect(tablesCalled.filter(t=>t==="contract_guarantors")).toHaveLength(1)
  const retry=await request(true);expect(await retry.json()).toMatchObject({saved:true,finalized:true,unchanged:true})
  expect(updates).toHaveLength(2);expect(tablesCalled.filter(t=>t==="contract_guarantors")).toHaveLength(1)
 }finally{hook.deregister();global.fetch=oldFetch;for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env)}
})
