import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"
import { propertyZoneMismatch } from "../../lib/contracts/property-location"

test("the real Ushuaia case is blocked without guessing an exact street", () => {
  const listing = "USHUAIA, Ushuaia, Tierra del Fuego, Antártida e Islas del Atlántico Sur"
  expect(propertyZoneMismatch(listing, "vicente lopez", "Buenos Aires")).toContain("provincia")
  expect(propertyZoneMismatch(listing, "Ushuaia", "Tierra del Fuego")).toBeNull()
  expect(propertyZoneMismatch(listing, "Río Grande", "Tierra del Fuego")).toContain("localidad")
})

test("ordinary city/neighbourhood listings do not impose a fake city", () => {
  expect(propertyZoneMismatch("Olivos, Vicente López, Buenos Aires", "Vicente López", "Buenos Aires")).toBeNull()
  expect(propertyZoneMismatch("Olivos, Vicente López, Buenos Aires", "Vicente López", "Córdoba")).not.toBeNull()
  expect(propertyZoneMismatch("CABA", "Buenos Aires", "Ciudad Autónoma de Buenos Aires")).toBeNull()
})

test("server validates the current listing at input and contract generation", () => {
  const legal = readFileSync("app/api/closing-legal-data/route.ts", "utf8")
  const generation = readFileSync("app/api/closing-generate/route.ts", "utf8")
  const view = readFileSync("app/api/closing-view/route.ts", "utf8")
  expect(legal).toContain("propertyZoneMismatch(ownerListing.zone,propertyCity,propertyProvince)")
  expect(generation).toContain("propertyZoneMismatch(owner.zone,propertyCity,propertyProvince)")
  expect(view).toContain("property_location_warning:propertyLocationError")
})

test("PowerMarket legal-data CTA has a visible form without guarantor invitation", () => {
  const page = readFileSync("app/cierre/[token]/page.tsx", "utf8")
  expect(page).toContain("isOwner || Boolean(data.caucion) || hasInvitedGuarantor")
  expect(page).toContain('action === "Completar mis datos"')
  expect(page).toContain("setShowLegalForm(true)")
})

test("verified DNI lookup uses auth user ID, not nullable email column", () => {
  const resolver=readFileSync("lib/signatura/verified-tenant-document.ts","utf8")
  expect(resolver).toContain('rpc("verlo_identity_auth_user_for_email"')
  expect(resolver).toContain('.eq("tenant_user_id", authUserId)')
  expect(resolver).not.toContain('.eq("tenant_email", email)')
  expect(resolver).toContain("validated !== true")
})
