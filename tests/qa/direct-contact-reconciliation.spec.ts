// Exercise the real contract reconciliation service with immutable in-memory
// storage, database mutations, and the real provider adapter's HTTP interface.
// All provider calls are replaced; a POST or external host fails the test.
import {test,expect} from "@playwright/test"
import {registerHooks} from "node:module"
import {createHash} from "node:crypto"
import webpush from "web-push"
import {createCaucionContractPdf} from "../../lib/powermarket/contract-pdf"
import {createSignedContractDossier} from "../../lib/contracts/signed-contract-dossier"

const uuid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0")
const id=uuid(1),doc=uuid(2),owner=uuid(3),tenant=uuid(4),guarantor=uuid(5),annexId=uuid(6),guarantorId=uuid(7)
const content="CONTRATO DE LOCACIÓN DE VIVIENDA\nPrueba local: condiciones acordadas."
const hash=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex")
const pdf=createCaucionContractPdf({documentText:content,version:1,sha256:hash(content),contractId:id})
const annex=Buffer.from(pdf)
const annexKey="guarantors/"+guarantorId+"/ingresos.pdf"
const manifest={id:annexId,kind:"income",filename:"ANEXO_01.pdf",originalName:"ingresos.pdf",mimeType:"application/pdf",bytes:annex.length,sha256:hash(annex)}
const zip=createSignedContractDossier({contractId:id,documentId:doc,contractSha256:hash(content),signedPdf:pdf,annexes:[],guarantorRevision:null,embeddedInSignedPdf:false}).zip
function setup(personal:boolean){
 const terms:any={owner_dni:"12345678",tenant_dni:"23456789"}
 if(personal)Object.assign(terms,{guarantor_annex_manifest:[manifest],guarantor_annex_revision:1})
 const ids=personal?[owner,tenant,guarantor]:[owner,tenant]
 const rows:Record<string,any[]>={
  lead_contracts:[{id,content,status:"agreed",owner_lead_id:"ol",tenant_lead_id:"tl",terms_json:terms,owner_agreed_at:"2026-12-31",tenant_agreed_at:"2026-12-31"}],
  lead_intake:[{id:"ol",email:"owner@example.com"},{id:"tl",email:"tenant@example.com"}],
  contract_guarantors:personal?[{id:guarantorId,lead_contract_id:id,email:"guarantor@example.com",dni:"34567890",status:"accepted",review_status:"approved",document_revision:1,approved_revision:1,auth_user_id:uuid(8)}]:[],
  signatura_contract_signings:[{id:uuid(9),lead_contract_id:id,document_id:doc,document_sha256:hash(content),status:"pending",owner_signature_id:owner,tenant_signature_id:tenant,guarantor_signature_id:personal?guarantor:null,guarantor_email:personal?"guarantor@example.com":null,archived_pdf_key:null}],
  signatura_webhook_events:ids.map(signature_id=>({document_id:doc,signature_id,notification_action:"DS"})),
  guarantor_documents:personal?[{id:annexId,guarantor_id:guarantorId,kind:"income",storage_key:annexKey,original_name:"ingresos.pdf",mime_type:"application/pdf",bytes:annex.length,document_revision:1}]:[],
  rentals:[{id:uuid(10),lead_contract_id:id,status:"pending_signature"}],
 }
 const objects=new Map<string,Buffer>(personal?[[annexKey,annex]]:[])
 const db={from(name:string){
   if(!rows[name])throw Error("Unexpected table "+name)
   let matches=rows[name].slice(),patch:any=null,limit=1000
   const execute=()=>{const result=matches.slice(0,limit);if(patch)result.forEach(row=>Object.assign(row,patch));return {data:result,error:null}}
   const q:any={select:()=>q,update:(p:any)=>{patch=p;return q},eq:(k:string,v:any)=>{matches=matches.filter(r=>r[k]===v);return q},
    in:(k:string,v:any[])=>{matches=matches.filter(r=>v.includes(r[k]));return q},lte:(k:string,v:any)=>{matches=matches.filter(r=>r[k]<=v);return q},order:()=>q,limit:(n:number)=>{limit=n;return q},
    maybeSingle:async()=>{const r=execute();return{...r,data:r.data[0]??null}},then:(resolve:any,reject:any)=>Promise.resolve(execute()).then(resolve,reject)}
   return q
 },storage:{from(name:string){
  expect(name).toBe("private-documents")
  return {upload:async(key:string,b:Buffer,options:any)=>{expect(options.upsert).toBe(false);if(objects.has(key))return{error:{statusCode:409}};objects.set(key,Buffer.from(b));return{error:null}},
   download:async(key:string)=>({data:objects.has(key)?new Blob([new Uint8Array(objects.get(key)!)]):null,error:objects.has(key)?null:{statusCode:404}})}
 }}}
 return {rows,objects,db,ids}
}
for(const personal of [true,false]){
 test("actual reconciliation: "+(personal?"3 signatures and personal guarantee":"2 signatures and caucion")+" with simulated provider; rejects incomplete proof",async()=>{
  const hook=registerHooks({resolve(specifier,context,next){return next(specifier==="next/server"?"next/server.js":specifier,context)}})
  const oldFetch=global.fetch,oldEnv={...process.env},state=setup(personal)
  const vapid=webpush.generateVAPIDKeys()
  Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:"https://anptswspguyotnasoacq.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"qa-fictitious",SIGNATURA_API_KEY:"qa-fictitious",SIGNATURA_API_BASE_URL:"https://qa.invalid/api/v2",VERCEL_ENV:"preview",SIGNATURA_ALLOW_DEMO_HOST:"true",VERLO_DIRECT_CONTACT_QA_NOTIFY:"false",NEXT_PUBLIC_VAPID_PUBLIC_KEY:vapid.publicKey,VAPID_PRIVATE_KEY:vapid.privateKey,VAPID_SUBJECT:"mailto:qa@example.com"})
  let calls=0,wrongDni=false,complete=true,biometric=true
  global.fetch=async(input,opts)=>{
   const u=new URL(String(input));expect(u.origin).toBe("https://qa.invalid");expect(opts?.method??"GET").toBe("GET");calls++
   if(u.pathname.endsWith("/documents/"+doc))return Response.json({id:doc,status:complete?"CO":"PE",signatures:state.ids.map(id=>({id,status:"CO",validations:{BI:{validated:biometric}}}))})
   const signer=state.ids.find(id=>u.pathname.endsWith("/signatures/"+id+"/biometrics"))
   if(signer)return Response.json({document_number:wrongDni?"99999999":signer===owner?"12345678":signer===tenant?"23456789":"34567890"})
   if(u.pathname.endsWith("/download/zipfile"))return new Response(new Uint8Array(zip))
   if(/\/download\/(document|pdf-certificate)$/.test(u.pathname))return new Response(new Uint8Array(pdf))
   throw Error("Unexpected mocked provider path "+u.pathname)
  }
  try{
   const {reconcileSignaturaContractById}=await import("../../lib/signatura/contract-reconcile-service")
   const reconcile=()=>reconcileSignaturaContractById(state.db,id,"owner@example.com",uuid(11))
   const denied=await reconcileSignaturaContractById(state.db,id,"other@example.com",uuid(12));expect(denied.status).toBe(404)
   const last=state.rows.signatura_webhook_events.pop()!
   expect(await (await reconcile()).json()).toMatchObject({status:"pending",reason:"signer_webhook_pending"})
   expect(calls).toBe(0)
   state.rows.signatura_webhook_events.push(last);complete=false
   expect(await (await reconcile()).json()).toMatchObject({status:"pending",reason:"provider_not_completed"})
   complete=true;biometric=false
   expect(await (await reconcile()).json()).toMatchObject({status:"pending",reason:"biometrics_not_confirmed"})
   biometric=true;wrongDni=true
   expect((await reconcile()).status).toBe(409);wrongDni=false
   expect(state.rows.rentals[0].status).toBe("pending_signature")
   if(personal){
    const altered=Buffer.from(annex);altered[altered.length-2]^=1
    state.objects.set(annexKey,altered)
    expect((await reconcile()).status).toBe(409)
    expect(state.rows.rentals[0].status).toBe("pending_signature")
    state.objects.set(annexKey,annex)
   }
   expect(await (await reconcile()).json()).toMatchObject({ok:true,status:"completed"})
   expect(state.rows.rentals[0].status).toBe("active")
   expect(state.rows.signatura_contract_signings[0].status).toBe("completed")
   const key="signatura/contracts/"+id+"/"+doc
   expect(state.objects.get(key+"-signed.pdf")).toEqual(pdf)
   expect(state.objects.size).toBe(personal?6:5)
   const archived=JSON.parse(state.objects.get(key+"-manifest.json")!.toString())
   expect(archived.signed_pdf_sha256).toBe(hash(pdf))
   expect(archived.annexes).toEqual(personal?[manifest]:[])
   if(personal)expect(state.rows.contract_guarantors[0].signed_at).toBeTruthy()
   const count=calls
   expect(await (await reconcile()).json()).toMatchObject({ok:true,status:"completed"})
   expect(calls).toBe(count)
  }finally{hook.deregister();global.fetch=oldFetch;for(const k of Object.keys(process.env))if(!(k in oldEnv))delete process.env[k];Object.assign(process.env,oldEnv)}
 })
}
