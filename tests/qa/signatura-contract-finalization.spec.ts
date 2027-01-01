import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"
import {
  normalizeArgentineDni, expectedSigners, bindSignaturaIds, biometricDniMatches,
  resolveSignaturaSignerIds,
} from "../../lib/signatura/contract-identity"
const source=(p:string)=>readFileSync(p,"utf8")
const owner="00000000-0000-4000-8000-000000000001"
const tenant="00000000-0000-4000-8000-000000000002"
const guarantor="00000000-0000-4000-8000-000000000003"

test("a payer's contract must contain distinct, valid legal identity fields",()=>{
  expect(normalizeArgentineDni("DNI 12.345.678")).toBe("12345678")
  expect(normalizeArgentineDni("01")).toBeNull()
  expect(expectedSigners("owner@verlo.lat","tenant@verlo.lat",{owner_dni:"12.345.678",tenant_dni:"23.456.789"}))
    .toEqual([{role:"owner",email:"owner@verlo.lat",dni:"12345678"},{role:"tenant",email:"tenant@verlo.lat",dni:"23456789"}])
  expect(expectedSigners("owner@verlo.lat","tenant@verlo.lat",{owner_tax_id:"20123456789",tenant_dni:"23.456.789"})).toBeNull()
  expect(expectedSigners("owner@verlo.lat","tenant@verlo.lat",{owner_dni:"12.345.678",tenant_dni:"12.345.678"})).toBeNull()
})

test("unordered provider signatures bind by exact biometric DNI, not array position",()=>{
  const spec=expectedSigners("owner@verlo.lat","tenant@verlo.lat",{owner_dni:"12345678",tenant_dni:"23456789"})!
  expect(bindSignaturaIds([
    {id:tenant,validations:{BI:{value:"AR:23456789"},EM:{value:"tenant@verlo.lat"}}},
    {id:owner,validations:{BI:{value:"AR:12345678"},EM:{value:"owner@verlo.lat"}}},
  ],spec)).toEqual([owner,tenant])
  expect(bindSignaturaIds([
    {id:tenant,validations:{BI:{value:"AR:23456789"}}},
    {id:owner,validations:{BI:{value:"AR:99999999"}}},
  ],spec)).toBeNull()
  expect(bindSignaturaIds([{id:owner,validations:{BI:{value:"AR:12345678"}}}],spec)).toBeNull()
})

test("three-party guarantor identity is separate from both rental participants",()=>{
  const spec=expectedSigners("owner@verlo.lat","tenant@verlo.lat",{owner_dni:"12345678",tenant_dni:"23456789"},{
    email:"garante@verlo.lat",dni:"34567890",
  })!
  expect(spec).toHaveLength(3)
  expect(bindSignaturaIds([
    {id:guarantor,validations:{BI:{value:"AR:34567890"}}},
    {id:owner,validations:{BI:{value:"AR:12345678"}}},
    {id:tenant,validations:{BI:{value:"AR:23456789"}}},
  ],spec)).toEqual([owner,tenant,guarantor])
})

test("biometric response must explicitly match agreed DNI",()=>{
  expect(biometricDniMatches({document_number:"12.345.678"},"12345678")).toBe(true)
  expect(biometricDniMatches({document_number:"99999999"},"12345678")).toBe(false)
  expect(biometricDniMatches({full_name:"Test"}, "12345678")).toBe(false)
  expect(biometricDniMatches({document_number:12345678}, "12345678")).toBe(false)
  // Argentine 7-digit DNI can be rendered with a leading zero by Signatura.
  expect(biometricDniMatches({document_number:"01234567"},"1234567")).toBe(true)
  expect(biometricDniMatches({document_number:"1234567"},"01234567")).toBe(true)
  expect(biometricDniMatches({document_number:"01234568"},"1234567")).toBe(false)
  expect(biometricDniMatches({document_number:"123456"},"123457")).toBe(false)
})

test("contract signers are not gated by unrelated guarantor signup switches",()=>{
  const auth=source("lib/signatura/contract-auth.ts")
  for(const path of [
    "app/api/signatura/contract-signing/route.ts",
    "app/api/signatura/contract-reconcile/route.ts",
    "app/api/signatura/contract-signed/route.ts",
  ]){
    const s=source(path)
    expect(s).toContain("requireSignaturaContractActor(req)")
    if(path==="app/api/signatura/contract-reconcile/route.ts"){
      expect(s).toContain("reconcileSignaturaContractById")
    } else expect(s).toContain("loadSignaturaContractParticipants")
  }
  expect(source("lib/signatura/contract-reconcile-service.ts")).toContain("loadSignaturaContractParticipants")
  expect(auth).toContain("auth.auth.getUser(bearer)")
  expect(auth).toContain("email_confirmed_at")
  expect(auth).toContain("signaturaEnvironment()")
  expect(auth).not.toContain("VERLO_GUARANTOR_ACCOUNTS_LIVE")
})

test("commercial payment/caucion controls still run before billable document creation",()=>{
  const preflight=source("lib/identik/traditional-signing-preflight.ts")
  const route=source("app/api/signatura/contract-signing/route.ts")
  for(const guard of ['.eq("status", "approved")',"consumed_rental_id","checkPowerMarketSigningApproval",
    "guarantor_owner_review_pending"])expect(preflight).toContain(guard)
  expect(route.indexOf('checkTraditionalSigningReadiness(actor.db,id,"signatura")'))
    .toBeLessThan(route.indexOf("createSignaturaDocument({"))
  expect(route).toContain("resolveSignaturaSignerIds")
  expect(route).toContain("signerSpecs.map")
  expect(route).toContain('BI:"AR:"+signer.dni')
  expect(route).not.toContain("order:1")
  expect(route).not.toContain('invite_channel:')
  expect(route).toContain('notifyLeadOnce({')
  expect(route).toContain('enqueueVerloEmailSafely({')
})

test("completion keeps full immutable archive and privacy of all proofs",()=>{
  const s=source("lib/signatura/contract-reconcile-service.ts")
  expect(source("app/api/signatura/contract-reconcile/route.ts")).toContain("reconcileSignaturaContractById")
  expect(s).toContain("getSignaturaBiometrics(signatureId)")
  expect(s).toContain("biometricDniMatches")
  for(const kind of ['"document"','"pdf-certificate"','"zipfile"'])expect(s).toContain(kind)
  expect(s).toContain("upsert:false")
  expect(s).toContain('storage.from("private-documents")')
  expect(s.indexOf("for(const item of artifacts)")).toBeLessThan(s.indexOf('.update({status:"completed"'))
  expect(s).toContain("signatura_signature_id:record.guarantor_signature_id")
  const download=source("app/api/signatura/contract-signed/route.ts")
  expect(download).toContain("loadSignaturaContractParticipants")
  expect(download).toContain("createSignedUrl(target,60)")
  expect(download).toContain('"pdf-certificate"')
  expect(download).toContain('"zipfile"')
})

test("creation payload without BI/EM details recovers only by reading the same paid document",async()=>{
  const spec=expectedSigners("owner@verlo.lat","tenant@verlo.lat",{owner_dni:"12345678",tenant_dni:"23456789"})!
  let reads=0
  const actual=await resolveSignaturaSignerIds({
    id:"00000000-0000-4000-8000-000000000004",
    signatures:[{id:owner},{id:tenant}],
  },spec,async documentId=>{
    reads++
    expect(documentId).toBe("00000000-0000-4000-8000-000000000004")
    return {id:documentId,signatures:[
      {id:tenant,validations:{BI:{value:"AR:23456789"},EM:{value:"tenant@verlo.lat"}}},
      {id:owner,validations:{BI:{value:"AR:12345678"},EM:{value:"owner@verlo.lat"}}},
    ]}
  })
  expect(actual).toEqual([owner,tenant])
  expect(reads).toBe(1)
})

test("valid initial signer bindings avoid any extra provider call",async()=>{
  const spec=expectedSigners("owner@verlo.lat","tenant@verlo.lat",{owner_dni:"12345678",tenant_dni:"23456789"})!
  const actual=await resolveSignaturaSignerIds({
    id:"00000000-0000-4000-8000-000000000004",
    signatures:[
      {id:tenant,validations:{BI:{value:"AR:23456789"}}},
      {id:owner,validations:{BI:{value:"AR:12345678"}}},
    ],
  },spec,async()=>{throw Error("Unnecessary provider request")})
  expect(actual).toEqual([owner,tenant])
})

test("metadata recovery refuses mismatched document ID or ambiguous biometric identity",async()=>{
  const spec=expectedSigners("owner@verlo.lat","tenant@verlo.lat",{owner_dni:"12345678",tenant_dni:"23456789"})!
  const created={id:"00000000-0000-4000-8000-000000000004",signatures:[{id:owner},{id:tenant}]}
  expect(await resolveSignaturaSignerIds(created,spec,async()=>({
    id:"00000000-0000-4000-8000-000000000005",
    signatures:[{id:owner,validations:{BI:{value:"AR:12345678"}}},{id:tenant,validations:{BI:{value:"AR:23456789"}}}],
  }))).toBeNull()
  expect(await resolveSignaturaSignerIds(created,spec,async()=>({
    id:created.id,
    signatures:[{id:owner,validations:{BI:{value:"AR:12345678"}}},{id:tenant,validations:{BI:{value:"AR:12345678"}}}],
  }))).toBeNull()
})

test("commercial signer binding uses read-only recovery, not charged document recreation",()=>{
  const s=source("app/api/signatura/contract-signing/route.ts")
  expect(s).toContain("resolveSignaturaSignerIds(created,signerSpecs,getSignaturaDocument)")
  expect(s).toContain("created.id")
  expect(s.indexOf("createSignaturaDocument({")).toBeLessThan(s.indexOf("resolveSignaturaSignerIds("))
})

test("contract agreement must not activate rental or show final celebration before signing",()=>{
 const agree=source("app/api/closing-agree/route.ts")
 const closing=source("app/cierre/[token]/page.tsx")
 const finalPage=source("app/final/[token]/page.tsx")
 const finalGate=source("app/api/closing-final-status/route.ts")
 const reconcile=source("lib/signatura/contract-reconcile-service.ts")
 expect(agree).toContain('"pending_signature"')
 expect(agree).toContain('signature_required:')
 expect(agree).toContain('flow_closed:\n        false')
 expect(agree).not.toContain('status:\n                "active"')
 expect(closing).not.toContain('window.location.href =\n    `/final/')
 expect(closing).toContain("PENDIENTE DE FIRMA")
 expect(closing).toContain("CONTINUAR A LAS FIRMAS")
 expect(finalPage).toContain('fetch("/api/closing-final-status"')
 expect(finalGate).toContain('signed?.status === "completed"')
 expect(finalGate).toContain('rental?.status === "active"')
 expect(reconcile).toContain('status:"active",activated_at:')
})

test("three-party uncertified signer binding and legal clause cannot create a paid document",()=>{
 const sign=source("app/api/signatura/contract-signing/route.ts")
 expect(sign).toContain('process.env.SIGNATURA_SIGNER_BINDING_CERTIFIED === "true"')
 expect(sign).toContain('process.env.SIGNATURA_GUARANTOR_CLAUSE_APPROVED === "true"')
 expect(sign).toContain('signatura_three_party_certification_pending')
 expect(sign.indexOf("signatura_three_party_certification_pending")).toBeLessThan(sign.indexOf('createSignaturaDocument({'))
 expect(sign).toContain('guarantor_signature_ready')
})

test("personal guarantee requires 3 different Signatura signers and approved dossier",()=>{
 const preflight=source("lib/identik/traditional-signing-preflight.ts")
 const signing=source("app/api/signatura/contract-signing/route.ts")
 expect(preflight).toContain("needsPersonalGuarantor && guarantors?.length !== 1")
 expect(preflight).toContain('guarantors[0].review_status !== "approved"')
 expect(signing).toContain("guarantor?ids[2]:null")
 const signers=expectedSigners("owner@verlo.lat","tenant@verlo.lat",
   {owner_dni:"12345678",tenant_dni:"23456789"},
   {email:"garante@verlo.lat",dni:"34567890"})
 expect(signers?.map(item=>item.role)).toEqual(["owner","tenant","guarantor"])
 expect(expectedSigners("owner@verlo.lat","tenant@verlo.lat",
   {owner_dni:"12345678",tenant_dni:"23456789"},
   {email:"garante@verlo.lat",dni:"23456789"})).toBeNull()
})

test("caucion without personal guarantor has exactly 2 signers and requires authenticated approval of exact contract version",()=>{
 const preflight=source("lib/identik/traditional-signing-preflight.ts")
 const policy=source("lib/powermarket/signing-approval.ts")
 const sign=source("app/api/signatura/contract-signing/route.ts")
 expect(preflight).toContain("checkPowerMarketSigningApproval")
 expect(policy).toContain("getPowerMarketOperationApproval")
 expect(source("lib/powermarket/operation-approval.ts")).toContain("contract_content_sha256")
 expect(source("lib/powermarket/operation-approval.ts")).toContain("actor_user_id")
 expect(sign).toContain("guarantor?ids[2]:null")
 const signers=expectedSigners("owner@verlo.lat","tenant@verlo.lat",
   {owner_dni:"12345678",tenant_dni:"23456789"})
 expect(signers?.map(item=>item.role)).toEqual(["owner","tenant"])
})

test("new guarantor contract clause defines obligations without provisional promises",()=>{
 const generate=source("app/api/closing-generate/route.ts")
 expect(generate).toContain("FIANZA PERSONAL DEL GARANTE")
 expect(generate).toContain("alquileres y actualizaciones pactadas")
 expect(generate).toContain("artículo 1225")
 expect(generate).toContain("no constituye por sí misma hipoteca")
 expect(generate).not.toContain("La obligación del garante se regirá por el contrato definitivo que deberá firmar.")
 expect(generate).not.toContain("La obligación del garante requiere definición expresa de su alcance")
 expect(generate).toContain('tenant_agreed_at:\n            null')
 expect(generate).toContain('owner_agreed_at:\n            null')
})

test("guarantor revision requires owner consent and retains prior agreement as archive",()=>{
  const reopen=source("app/api/closing-reopen-guarantee/route.ts")
  const closing=source("app/cierre/[token]/page.tsx")
  expect(reopen).toContain('access.role !== "owner"')
  expect(reopen).toContain("body?.confirmed !== true")
  expect(reopen).toContain('rpc("verlo_reopen_agreed_contract_for_guarantee"')
  expect(closing).toContain("REVISAR Y REGENERAR CONTRATO")
  expect(closing).toContain("await load(false)")
  expect(closing).toContain("setShowContractForm(true)")
})

test("new contract signatures use biometric DNI alone and preserve the provider return URL",()=>{
  const create=source("app/api/signatura/contract-signing/route.ts")
  const adapter=source("lib/signatura/client.ts")
  expect(create).toContain('validations:{BI:"AR:"+signer.dni}')
  expect(create).not.toContain('validations:{BI:"AR:"+signer.dni,EM:signer.email}')
  expect(create).toContain("complete_url:completeUrl")
  expect(adapter).toContain('...(args.complete_url ? { complete_url: args.complete_url } : {})')
  expect(create).toContain('eq("notification_action","DS")')
  expect(create).toContain("signedByYou:true")
  const view=source("components/signatura/MySignaturaContractSigning.tsx")
  expect(view).toContain("signedByYou")
  expect(view).toContain("window.setInterval")
  expect(view).toContain("No necesitás repetirla")
})
