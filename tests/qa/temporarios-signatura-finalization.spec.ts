import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"
import ts from "typescript"
import { expectedSigners, resolveSignaturaSignerIds, biometricDniMatches } from "../../lib/signatura/contract-identity"

const source = (path: string) => readFileSync(path, "utf8")
const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0")
const base = "app/api/temporarios/signatura/"

test("temporary signing UI and all endpoints parse as valid TypeScript before deployment", () => {
  for (const path of [
    "app/temporarios/contrato/ContractScreen.tsx",
    "app/api/temporarios/signatura/route.ts",
    "app/api/temporarios/signatura/reconcile/route.ts",
    "app/api/temporarios/signatura/signed-pdf/route.ts",
    "lib/signatura/availability.ts",
  ]) {
    const jsx = path.endsWith(".tsx")
    const parsed = ts.createSourceFile(path, source(path), ts.ScriptTarget.Latest, true, jsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    expect(parsed.parseDiagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n")), path).toEqual([])
  }
})

test("owner and tenant bind to their own DNI even if Signatura returns reversed order", async () => {
  const expected = expectedSigners("owner@example.com", "tenant@example.com", {
    owner_dni: "12.345.678", tenant_dni: "23.456.789",
  })
  expect(expected).toHaveLength(2)
  const signed = await resolveSignaturaSignerIds({
    id: id(99), signatures: [{id:id(2)}, {id:id(1)}],
  }, expected!, async (documentId) => ({
    id: documentId,
    signatures: [
      {id:id(2), validations:{BI:{value:"AR:23456789"}, EM:{value:"tenant@example.com"}}},
      {id:id(1), validations:{BI:{value:"AR:12345678"}, EM:{value:"owner@example.com"}}},
    ],
  }))
  expect(signed).toEqual([id(1), id(2)])
  expect(biometricDniMatches({document_number:"23456789"},"12345678")).toBe(false)
})

test("temporarios never treats bilateral acceptance as provider-completed contract", () => {
  const contracts = source("app/api/temporarios/contracts/route.ts")
  const signing = source(base + "route.ts")
  const reconcile = source(base + "reconcile/route.ts")
  expect(contracts).toContain('status: "agreed"')
  expect(signing).toContain('contract.status === "agreed"')
  expect(signing).toContain("createSignaturaDocument({")
  expect(reconcile).toContain('doc.status !== "CO"')
  expect(reconcile).toContain("biometricDniMatches")
  expect(reconcile).toContain('status: "completed"')
  expect(reconcile.indexOf("downloadSignaturaEvidence(")).toBeLessThan(reconcile.indexOf('status: "completed"'))
  expect(source("app/temporarios/contrato/ContractScreen.tsx")).toContain("La firma biométrica mediante Signatura es obligatoria")
})

test("temporary contract creation is paid-credit safe and never creates a second document for retries", () => {
  const signing = source(base + "route.ts")
  expect(signing.indexOf('.from("signatura_temporary_contract_signings")')).toBeLessThan(signing.indexOf("createSignaturaDocument({"))
  expect(signing).toContain("resolveSignaturaSignerIds(created, specs, getSignaturaDocument)")
  expect(signing).not.toContain("order: 1")
  expect(signing).not.toContain("invite_channel")
  expect(signing).toContain("SIGNATURA_SIGNER_BINDING_CERTIFIED")
  expect(signing).toContain("SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED")
  expect(signing).toContain("SIGNATURA_TEMPORARY_CONTRACT_ENABLED")
  expect(signing).toContain("temporarySignaturaReturnUrl()")
})

test("each signer sees only their own URL; archived PDF requires authorized party", () => {
  const signing = source(base + "route.ts")
  const download = source(base + "signed-pdf/route.ts")
  expect(signing).toContain('c.role === "owner" ? signing.owner_signature_id : signing.tenant_signature_id')
  expect(signing).toContain("c.auth.email !== expectedEmail")
  expect(signing).toContain("getSignaturaSigningUrl(signing.document_id, signatureId)")
  expect(download).toContain("authorizeTemporaryWrite(req")
  expect(download).toContain("auth.userId")
  expect(download).toContain('signing?.status !== "completed"')
  expect(download).toContain('db.storage.from("private-documents")')
  expect(download).toContain('"Cache-Control": "private, no-store, max-age=0"')
})

test("provider confirmation requires two independent signed biometric events and immutable evidence", () => {
  const reconcile = source(base + "reconcile/route.ts")
  expect(reconcile).toContain('notification_action", "DS"')
  expect(reconcile).toContain("signatures.every")
  expect(reconcile).toContain("getSignaturaBiometrics(id)")
  expect(reconcile).toContain("biometricDniMatches")
  for (const kind of ['"document"', '"pdf-certificate"', '"zipfile"']) expect(reconcile).toContain(kind)
  expect(reconcile).toContain("upsert: false")
})

test("temporary signing notices are transactional and idempotently queued", () => {
  const signing = source(base + "route.ts")
  const templates = source("lib/notifications/verlo-email-templates.ts")
  expect(templates).toContain('signature_ready: ["Tu contrato temporario')
  expect(signing).toContain('eventKey: "signatura_temporary:" + c.contract.id + ":" + role')
  expect(signing).toContain('area: "temporarios"')
  expect(signing).toContain('url: "https://verlo.lat/temporarios/mi-verlo"')
  expect(signing.indexOf('status: "pending", updated_at:')).toBeLessThan(signing.indexOf("enqueueVerloEmailSafely"))
})
