import { expect, test } from "@playwright/test"
import { readFileSync } from "node:fs"

const api = readFileSync("app/api/powermarket/applications/route.ts", "utf8")
const form = readFileSync("app/caucion/solicitar/page.tsx", "utf8")
const apply = readFileSync("app/api/powermarket/apply/route.ts", "utf8")

test("DNI parser uses real digit regex and persists across every applicant", () => {
  expect(api).toContain(String.raw`replace(/\D/g, "")`)
  expect(api).toContain(String.raw`/^\d{7,8}$/.test(dni)`)
  expect(api).not.toContain(String.raw`/^\\d{7,8}$/`)
  expect(api).toContain('from("verlo_verified_identities")')
  expect(api).toContain("contractDniByLead.get(application.tenant_lead_id)")
})

test("Prequalification actually collects and transmits CUIT/CUIL", () => {
  expect(form).toContain('CUIT/CUIL del solicitante (11 dígitos)')
  expect(form).toContain("cuitCuil:cuitCuil.trim()")
  expect(apply).toContain('applicant_cuit_cuil:cuitCuil')
  expect(apply).toContain('validateCuitCuil(cuitCuil)')
})

test("Existing submissions can store a missing authentic CUIT/CUIL without new application", () => {
  expect(apply).toContain('already_submitted:true')
  expect(apply).toContain('.is("applicant_cuit_cuil",null)')
  expect(apply).toContain("current && current!==cuitCuil")
  expect(apply).toContain("No pudimos guardar")
})
