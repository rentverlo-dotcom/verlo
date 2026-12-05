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
 expect(signing).toContain("attachments:attachments.map")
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
 const source=read("app/api/signatura/contract-reconcile/route.ts")
 expect(helper).toContain('["deed","income","ownership_report","inhibition_report"]')
 expect(helper).not.toContain('"identity","income"')
 expect(helper).toContain("35*1024*1024")
 expect(source).toContain("El PDF firmado perdió o modificó anexos")
 const meta={id:"abc",kind:"income",filename:"ANEXO_01.pdf",
  originalName:"test.pdf",mimeType:"application/pdf",bytes:200,sha256:"a".repeat(64)}
 expect(manifestMatches([meta],[meta])).toBe(true)
 expect(manifestMatches([{...meta,sha256:"b".repeat(64)}],[meta])).toBe(false)
 expect(annexManifest([{...meta,content:Buffer.alloc(200)}])).toEqual([meta])
})

test("signed PDF reconciliation verifies approved original bytes, not filenames alone",()=>{
 const route=read("app/api/signatura/contract-reconcile/route.ts")
 expect(route).toContain("loadApprovedAnnexes")
 expect(route).toContain("manifestMatches(recordedAnnexes,annexManifest(originals))")
 expect(route).toContain("pdf.includes(item.content)")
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
