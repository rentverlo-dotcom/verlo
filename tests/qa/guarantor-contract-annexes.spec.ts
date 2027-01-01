import {test,expect} from "@playwright/test"
import {createHash} from "node:crypto"
import {readFileSync} from "node:fs"
import {createCaucionContractPdf} from "../../lib/powermarket/contract-pdf"
import {manifestMatches,annexManifest,annexDescription} from "../../lib/contracts/guarantor-annexes"
const read=(p:string)=>readFileSync(p,"utf8")

test("guarantor annexes are bound to generated contract and current dossier revision",()=>{
 const generated=read("app/api/closing-generate/route.ts")
 const signing=read("app/api/signatura/contract-signing/route.ts")
 expect(generated).toContain("loadApprovedAnnexes")
 expect(generated).toContain("guarantor_annex_manifest:approvedAnnexes")
 expect(generated).toContain("annexDescription(approvedAnnexes)")
 expect(signing).toContain("manifestMatches")
 expect(signing.indexOf("loadApprovedAnnexes")).toBeLessThan(signing.indexOf(".insert({lead_contract_id:id"))
 expect(signing).toContain("...attachments.map")
})
test("PDF embeds whole document inside associated Filespec and does not change the legal text hash",()=>{
 const content=Buffer.from("%PDF-1.4\nsample fake document for annex QA\n"+"A".repeat(160))
 const sha=createHash("sha256").update(content).digest("hex")
 const text="CONTRATO DE LOCACIÓN DE VIVIENDA\n\nANEXO_01.pdf - "+sha
 const pdf=createCaucionContractPdf({documentText:text,version:1,
  sha256:createHash("sha256").update(text).digest("hex"),contractId:"00000000-0000-4000-8000-000000000000",
  attachments:[{filename:"ANEXO_01.pdf",mimeType:"application/pdf",content,sha256:sha}]})
 expect(pdf.subarray(0,8).toString("ascii")).toBe("%PDF-1.7")
 expect(pdf.toString("latin1")).toContain("/EmbeddedFiles")
 expect(pdf.toString("latin1")).toContain("/AFRelationship /Supplement")
 expect(pdf.includes(content)).toBe(true)
})
test("manifest checks exact document revision and excludes private identity photos",()=>{
 const helper=read("lib/contracts/guarantor-annexes.ts")
 const source=read("lib/signatura/contract-reconcile-service.ts")
 expect(helper).toContain('["deed","income","ownership_report","inhibition_report"]')
 expect(helper).not.toContain('"identity","income"')
 expect(helper).toContain("35*1024*1024")
 expect(source).toContain("El manifiesto del contrato no coincide con los documentos originales.")
 const meta={id:"abc",kind:"income",filename:"ANEXO_01.pdf",
  originalName:"test.pdf",mimeType:"application/pdf",bytes:200,sha256:"a".repeat(64)}
 expect(manifestMatches([meta],[meta])).toBe(true)
 expect(manifestMatches([{...meta,sha256:"b".repeat(64)}],[meta])).toBe(false)
 expect(annexManifest([{...meta,content:Buffer.alloc(200)}])).toEqual([meta])
})

test("signed evidence preserves verified original annexes and immutable provider PDF",()=>{
 const route=read("lib/signatura/contract-reconcile-service.ts")
 expect(route).toContain("loadApprovedAnnexes")
 expect(route).toContain("manifestMatches(recordedAnnexes,annexManifest(originalAnnexes))")
 expect(route).toContain("annexes:originalAnnexes")
 expect(route).toContain("signedPdf:archivedPdf")
 expect(route).toContain("embeddedInSignedPdf:false")
 expect(route).toContain("upsert:false")
})

test("contract-facing annex titles remain clean, while technical hashes stay internal",()=>{
 const item={
  id:"11111111-1111-4111-8111-111111111111",
  kind:"deed",filename:"ANEXO_01.pdf",originalName:"escritura.pdf",
  mimeType:"application/pdf",bytes:1024,sha256:"a".repeat(64)
 }
 const printable=annexDescription([item])
 expect(printable).toContain("ANEXOS DOCUMENTALES DE LA GARANTÍA")
 expect(printable).toContain("Anexo 1. Escritura o título de propiedad.")
 expect(printable).not.toContain(item.sha256)
 expect(printable).not.toMatch(/SHA[- ]?256|huella|hash/i)
 expect(printable).not.toContain("ANEXO_01.pdf")
 expect(annexManifest([{...item,content:Buffer.alloc(1024)}])[0].sha256).toBe(item.sha256)
 expect(read("app/api/closing-generate/route.ts")).not.toContain("identificados mediante SHA-256")
})

test("an explicitly approved guarantee is not vetoed by historical publication preferences",()=>{
 const generated=read("app/api/closing-generate/route.ts")
 expect(generated).toContain('signer.review_status !== "approved"')
 expect(generated).toContain("signer.approved_revision !== signer.document_revision")
 expect(generated).not.toContain("La garantía del garante no coincide con las aceptadas por el propietario al publicar.")
 expect(generated).not.toContain('acceptedTypes.includes(code)')
})
test("owner has immediate visible navigation to contract form after conditions are ready",()=>{
 const page=read("app/cierre/[token]/page.tsx")
 expect(page).toContain('id="owner-contract-next-action"')
 expect(page).not.toContain("IR A GENERAR CONTRATO")
 expect(page).toContain('id="owner-contract-conditions"')
 expect(page).toContain('document.getElementById("owner-contract-conditions")?.scrollIntoView')
})
