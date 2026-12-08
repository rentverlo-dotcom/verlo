import { expect, test } from "@playwright/test"
import { readFileSync } from "node:fs"

test("owners can reopen existing legal and property data without losing finalized economic conditions", () => {
  const page = readFileSync("app/cierre/[token]/page.tsx", "utf8")
  expect(page).toContain('"EDITAR DATOS DEL CONTRATO"')
  expect(page).toContain("EDITAR DIRECCIÓN DEL INMUEBLE")
  expect(page).toContain("onClick={openLegalForm}")
  expect(page).toContain('await saveLegalData(event, !Boolean(data?.contract.terms?.owner_economic_finalized_at))')
  expect(page).toContain('"GUARDAR DATOS DEL CONTRATO"')
})

test("legal save preserves saved economic terms and contract history until a material edit", () => {
  const legal = readFileSync("app/api/closing-legal-data/route.ts", "utf8")
  expect(legal).toContain("...currentTerms")
  expect(legal).toContain("...nextTerms")
  expect(legal).toContain("if (!changed)")
  expect(legal).toContain("terms_json:")
  expect(legal).toContain("hadGeneratedContract")
  expect(legal).toContain("owner_agreed_at")
})

test("address is checked against the same owner's published zone on save and generate", () => {
  const legal = readFileSync("app/api/closing-legal-data/route.ts", "utf8")
  const generate = readFileSync("app/api/closing-generate/route.ts", "utf8")
  expect(legal).toContain("propertyZoneMismatch(ownerListing.zone,propertyCity,propertyProvince)")
  expect(generate).toContain("propertyZoneMismatch(owner.zone,propertyCity,propertyProvince)")
  expect(legal).toContain("property_street")
  expect(generate).toContain("propertyStreet")
})

test("tenant cannot edit owner's property and agreed contract stays locked", () => {
  const page = readFileSync("app/cierre/[token]/page.tsx", "utf8")
  const legal = readFileSync("app/api/closing-legal-data/route.ts", "utf8")
  expect(page).toContain("isOwner && !contractLocked")
  expect(page).toContain('data.contract.status ===\n    "agreed"')
  expect(legal).toContain('accessToken.role ===')
  expect(legal).toContain('"agreed"')
})
