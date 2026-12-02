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
  expect(reconcile.indexOf("downloadSignaturaEvidence(")).toBeLessThan(reconcile.lastIndexOf('status: "completed"'))
  expect(source("app/temporarios/contrato/ContractScreen.tsx")).toContain("Para finalizar el contrato, ambas partes deberán validar su identidad")
})

test("temporary contract creation is paid-credit safe and never creates a second document for retries", () => {
  const signing = source(base + "route.ts")
  expect(signing.indexOf('.from("signatura_temporary_contract_signings")')).toBeLessThan(signing.indexOf("createSignaturaDocument({"))
  expect(signing).toContain("resolveSignaturaSignerIds(created, specs, getSignaturaDocument)")
  expect(signing).not.toContain("order: 1")
  expect(signing).not.toContain("invite_channel")
  expect(signing).toContain("SIGNATURA_SIGNER_BINDING_CERTIFIED")
  expect(source(base + "reconcile/route.ts")).toContain("SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED")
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

test("temporary signing notices use one transactional event for both email and web push", () => {
  const signing = source(base + "route.ts")
  const notifications = source("app/api/temporarios/notifications/dispatch/route.ts")
  const push = source("sql/temporarios_push_outbox.sql")
  expect(signing).toContain('event_type: "temporary_action_required"')
  expect(signing).toContain('event_key: "temporary:signature_ready:" + c.contract.id + ":" + role')
  expect(signing).toContain("recipient_user_id: recipient")
  expect(signing).toContain("reservation_id: c.reservation.id")
  expect(signing).not.toContain("enqueueVerloEmailSafely")
  expect(notifications).toContain('"temporary_action_required"')
  expect(push).toContain("temporary_notification_push_enqueue")
  expect(push).toContain("after insert on public.temporary_notification_outbox")
})

test("all costly signing gates appear before creation and invalid return cannot reserve a document", () => {
  const signing = source(base + "route.ts")
  const get = signing.slice(signing.indexOf("export async function GET"), signing.indexOf("export async function POST"))
  expect(source(base + "reconcile/route.ts")).toContain("SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED")
  expect(get).toContain("SIGNATURA_SIGNER_BINDING_CERTIFIED")
  expect(signing.indexOf("returnUrl = temporarySignaturaReturnUrl()"))
    .toBeLessThan(signing.indexOf('.insert({ temporary_contract_id:'))
  expect(signing.indexOf("hash !== c.contract.document_sha256"))
    .toBeLessThan(signing.indexOf('.insert({ temporary_contract_id:'))
})

test("Signatura UI does not conceal disabled service and refreshes after external signing", () => {
  const ui = source("app/temporarios/contrato/ContractScreen.tsx")
  expect(ui).toContain('status:"unavailable"')
  expect(ui).toContain('reason==="signature_not_enabled"')
  expect(ui).toContain('visibilitychange')
  expect(ui).toContain('window.addEventListener("focus",refresh)')
})

test("identity declaration validates trusted return URL before paid reservation", () => {
  const identity = source("app/api/signatura/identity-start/route.ts")
  expect(identity.indexOf("returnUrl = signaturaReturnUrl()"))
    .toBeLessThan(identity.indexOf('.from("signatura_tenant_identity_bindings")\n    .insert('))
  expect(identity).toContain("complete_url: returnUrl")
})

test("traditional signing status explains specific user-facing blockers", () => {
  const ui = source("components/signatura/MySignaturaContractSigning.tsx")
  expect(ui).toContain('item.status==="blocked"')
  expect(ui).toContain("caucion_payment_not_confirmed")
  expect(ui).toContain("verlo_payment_not_verified")
  expect(ui).toContain("guarantor_owner_review_pending")
})

test("reservation and Signatura trigger immediate email+push only after DB commit", () => {
  const kick = source("lib/temporarios/dispatch-operational-notifications.ts")
  const confirm = source("app/api/temporarios/reservations/confirm/route.ts")
  const signing = source(base + "route.ts")
  expect(kick).toContain('process.env.VERCEL_ENV !== "production"')
  expect(kick).toContain('process.env.VERCEL_GIT_COMMIT_REF !== "main"')
  expect(kick).toContain('process.env.TEMPORARY_NOTIFICATION_DELIVERY_ENABLED !== "true"')
  expect(kick).toContain('"/api/temporarios/notifications/dispatch"')
  expect(kick).toContain('"/api/temporarios/push/dispatch"')
  expect(kick).toContain("Promise.allSettled")
  expect(confirm.indexOf('if (data?.status === "confirmed") kickTemporaryOperationalNotifications()'))
    .toBeGreaterThan(confirm.indexOf('db.rpc("temporary_confirm_reservation"'))
  expect(signing.indexOf("kickTemporaryOperationalNotifications()"))
    .toBeGreaterThan(signing.indexOf("temporary_notification_outbox"))
  expect(signing).toContain('event_key: "temporary:signature_ready:"')
})

test("production incident monitor detects unresolved temporary and traditional Signatura evidence", () => {
  const monitor = source("app/api/cron/operations-health/route.ts")
  expect(monitor).toContain('.from("signatura_contract_signings")')
  expect(monitor).toContain('.from("signatura_temporary_contract_signings")')
  expect(monitor).toContain('"reconciliation_required"')
  expect(monitor).toContain("signature_evidence_stalled")
})
