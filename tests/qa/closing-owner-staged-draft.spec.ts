import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"

const page = () => readFileSync("app/cierre/[token]/page.tsx", "utf8")
const legal = () => readFileSync("app/api/closing-legal-data/route.ts", "utf8")
const draft = () => readFileSync("app/api/closing-economic-draft/route.ts", "utf8")
const view = () => readFileSync("app/api/closing-view/route.ts", "utf8")
const generate = () => readFileSync("app/api/closing-generate/route.ts", "utf8")

test("owner step one saves legal, property, signing and furnishing before continuing", () => {
  const source = page()
  expect(source).toContain("await saveLegalData(event, !Boolean(data?.contract.terms?.owner_economic_finalized_at))")
  expect(source).toContain('"/api/closing-legal-data"')
  expect(source).toContain("...ownerLegalForm")
  expect(source).toContain("...propertyLegalForm")
  expect(source).toContain("...signingForm")
  expect(source).toContain("...furnishingForm")
  expect(source).toContain('"GUARDAR Y CONTINUAR"')
  expect(source).toContain('"GUARDAR DATOS DEL CONTRATO"')
  expect(source).toContain("await load(false)")
  expect(legal()).toContain("terms_json:")
})

test("owner's economic draft stays separate from document generation and guarantee logic", () => {
  const source = draft()
  expect(source).toContain('access.role !== "owner"')
  expect(source).toContain("contract.owner_lead_id !== access.lead_id")
  expect(source).toContain('contract.status !== "draft"')
  expect(source).toContain('owner_economic_draft: draft')
  expect(source).toContain('eq("updated_at", contract.updated_at)')
  expect(source).not.toContain("generatedAt")
  expect(source).not.toContain("enqueueVerloEmail")
  expect(source.indexOf("if (finalize && !current.owner_economic_finalized_at)")).toBeLessThan(source.indexOf('.from("contract_guarantors")'))
  expect(source.indexOf("if (finalize && !current.owner_economic_finalized_at)")).toBeLessThan(source.indexOf("await notifyLeadOnce("))
  expect(generate()).toContain("El propietario debe aprobar la garantía y los documentos vigentes antes de generar el contrato.")
})

test("owner can resume saved economic conditions while tenant cannot access owner draft", () => {
  const source = page()
  expect(source).toContain('"/api/closing-economic-draft"')
  expect(source).toContain("owner_economic_draft")
  expect(source).toContain("GUARDAR BORRADOR Y SALIR")
  expect(source).toContain("Condiciones guardadas como borrador.")
  expect(view()).toContain('key !== "owner_economic_draft"')
  expect(source).toContain("onSubmit={\n                      generateContract")
})

test("economic stage has one explanation, retains both guarantee inputs", () => {
  const source = page()
  expect(source).not.toContain("Definí el acuerdo final")
  expect(source).not.toContain("Falta completar información")
  expect(source).toContain("Paso 2 de 2")
  expect(source).toContain("guarantee_type:")
  expect(source).toContain("guarantee_details:")
  expect(source).toContain("GENERAR CONTRATO")
})
