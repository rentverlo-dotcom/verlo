import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"
import ts from "typescript"

const source = (path: string) => readFileSync(path, "utf8")

test("Signatura explains evidence and consent without drawn signatures", () => {
  const signer = source("components/signatura/MySignaturaContractSigning.tsx")
  expect(signer).toContain("¿Por qué no se dibuja una firma?")
  expect(signer).toContain("aceptó este contrato y no otro")
  expect(signer).toContain("puede copiarse y pegarse en otro documento")
  expect(signer).toContain("certificado de firma electrónica")
  expect(signer).toContain("validación de identidad")
  expect(signer).not.toContain("certificado de firma digital")
})

test("pre-signature contract PDF has no fabricated manuscript signature page", () => {
  const pdf = source("lib/powermarket/contract-pdf.ts")
  expect(pdf).not.toContain("ESPACIOS RESERVADOS PARA FIRMA")
  expect(pdf).not.toContain("Firma y aclaración")
  expect(pdf).not.toContain("Copia previa a la firma")
  expect(pdf).not.toContain("pages.push({ lines: [], signature: true })")
  expect(pdf).toContain("Documento contractual")
  expect(pdf).toContain("args.sha256")
})

test("public contract screens do not reveal a technical hash", () => {
  const permanent = source("app/contracts/[id]/page.tsx")
  const temporary = source("app/temporarios/contrato/ContractScreen.tsx")
  expect(permanent).not.toContain("Hash de integridad:")
  expect(permanent).toContain("FIRMADO ELECTRÓNICAMENTE")
  expect(temporary).not.toContain("Huella de integridad SHA-256:")
  expect(source("app/api/temporarios/contracts/route.ts")).toContain("sha256")
})

test("closed contract does not direct users to print and hand-sign", () => {
  const closing = source("app/cierre/[token]/page.tsx")
  expect(closing).not.toContain("imprimirlo y firmarlo formalmente")
  expect(closing).toContain("mediante validación de identidad y aceptación del documento exacto en Signatura")
  const actual = source("app/api/signatura/contract-signing/route.ts")
  expect(actual).toContain("SIGNATURA_SIGNER_BINDING_CERTIFIED")
  expect(actual).toContain("checkTraditionalSigningReadiness")
})

test("contract and signing TSX must parse before preview deployment", () => {
  for (const path of [
    "app/contracts/[id]/page.tsx",
    "app/temporarios/contrato/ContractScreen.tsx",
    "components/signatura/MySignaturaContractSigning.tsx",
    "app/cierre/[token]/page.tsx",
  ]) {
    const parsed = ts.createSourceFile(path, source(path), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    expect(parsed.parseDiagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n")), path).toEqual([])
  }
})
