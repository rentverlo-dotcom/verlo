import { test, expect } from "@playwright/test"
import { createHash } from "node:crypto"
import { mkdirSync, writeFileSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { createCaucionContractPdf } from "../lib/powermarket/contract-pdf"
import { createTemporaryContractPdf } from "../lib/temporarios/contract-pdf"
import { traditionalContractPurpose, traditionalContractTitle, traditionalContractDestination } from "../lib/contracts/traditional-purpose"

const hash = (value: string) => createHash("sha256").update(value, "utf8").digest("hex")
const pdfOf = (content: string) => createCaucionContractPdf({
  documentText: content, version: 1, sha256: hash(content),
  contractId: "11111111-1111-4111-8111-111111111111",
})

test("PowerMarket PDF contains complete Spanish contractual clauses with WinAnsi encoding", () => {
  const clauses = [
    "CLÁUSULA PRIMERA — LOCACIÓN",
    "El señor José Muñoz, DNI 12.345.678, alquila en CABA.",
    "El canon será de $ 350.000, más expensas, depósito y actualización.",
    "Las partes aceptan las condiciones: «únicamente»; año 2026.",
  ]
  const content = clauses.join("\n\n")
  const pdf = pdfOf(content)
  const body = pdf.toString("latin1")
  expect(body.startsWith("%PDF-1.4")).toBeTruthy()
  expect(body.trimEnd().endsWith("%%EOF")).toBeTruthy()
  expect(body).toContain("xref")
  expect(body).not.toContain("SHA-256 del texto contractual:")
  expect(body).toContain("/Subtype /Image")
  expect(body).toContain("/Logo")
  expect(body).toContain("/Times-Italic")
  expect(body).toContain("verlo")
  expect(body).toContain("José Muñoz")
  expect(body).toContain("CLÁUSULA PRIMERA \x97 LOCACIÓN")
  for (const text of ["canon será", "más expensas", "depósito", "actualización", "2026"]) {
    expect(body).toContain(text)
  }
  expect(pdf.length).toBeGreaterThan(900)
})

test("PowerMarket PDF keeps repeated spaces and explicit line breaks", () => {
  const text = "DNI: 12  345   678\nDOMICILIO: Calle 123\n\nImporte: $  100.000"
  const pdf = pdfOf(text).toString("latin1")
  expect(pdf).toContain("DNI: 12  345   678")
  expect(pdf).toContain("DOMICILIO: Calle 123")
  expect(pdf).toContain("Importe: $  100.000")
})

test("PowerMarket PDF renders real LF and CRLF separators without rejecting newline characters", () => {
  const text = ["PRIMERA — OBJETO", "El inmueble está en Olivos.", "SEGUNDA — PRECIO"].join("\n") + "\r\nFin del contrato."
  const pdf = pdfOf(text).toString("latin1")
  expect(pdf).toContain("PRIMERA \x97 OBJETO")
  expect(pdf).toContain("El inmueble está en Olivos.")
  expect(pdf).toContain("SEGUNDA \x97 PRECIO")
  expect(pdf).toContain("Fin del contrato.")
})

test("PowerMarket PDF fails closed for unsupported characters rather than changing legal text", () => {
  expect(() => pdfOf("Contrato con carácter no WinAnsi: 漢")).toThrow(/no representable/)
})

test("PowerMarket PDF paginates long paragraphs without an artificial signing page", () => {
  const content = Array.from({ length: 90 }, (_, index) =>
    `Cláusula ${index + 1}: alquiler temporario únicamente en Argentina.`).join("\n\n")
  const pdf = pdfOf(content).toString("latin1")
  expect((pdf.match(/\/Type \/Page \/Parent/g) || []).length).toBeGreaterThan(2)
  expect(pdf).not.toContain("ESPACIOS RESERVADOS PARA FIRMA")
  expect(pdf).not.toContain("Firma y aclaración")
  expect(pdf).toContain("Cláusula 90")
})


test("VERLO branded PDF keeps legal wording and no visible technical hash or C2PA", () => {
  const clauses = Array.from({ length: 27 }, (_, i) => `Cláusula ${i + 1}: Se acuerda el alquiler mensual y las condiciones particulares del inmueble.`).join("\n\n")
  const pdf = pdfOf(clauses).toString("latin1")
  expect(pdf).toContain("Cláusula 27")
  expect(pdf).not.toContain("SHA-256 del texto contractual")
  expect(pdf).not.toContain("C2PA")
  expect(pdf).not.toContain("ESPACIOS RESERVADOS PARA FIRMA")
  expect(pdf).not.toContain("Firma y aclaración")
  expect(pdf).toContain("/Logo")
  expect(pdf).toContain("/Subtype /Image")
  expect(pdf).toContain("Contrato VERLO")
  expect(pdf).toContain("verlo")
})


test("traditional form types use correct contractual purpose and prohibit misleading housing titles", () => {
  for (const type of ["apartment", "house", "ph", "Departamento", "Casa", "PH"]) {
    expect(traditionalContractTitle(traditionalContractPurpose(type))).toBe("CONTRATO DE LOCACIÓN DE VIVIENDA")
  }
  expect(traditionalContractTitle(traditionalContractPurpose("room"))).toBe("CONTRATO DE LOCACIÓN DE HABITACIÓN")
  const commercial = traditionalContractPurpose("local")
  expect(traditionalContractTitle(commercial)).toBe("CONTRATO DE LOCACIÓN COMERCIAL")
  expect(traditionalContractDestination(commercial).use).not.toContain("vivienda propia")
  expect(traditionalContractTitle(traditionalContractPurpose("Oficina"))).toBe("CONTRATO DE LOCACIÓN DE OFICINA")
  expect(traditionalContractTitle(traditionalContractPurpose("Otro"))).toBe("CONTRATO DE LOCACIÓN DE INMUEBLE")
  expect(traditionalContractDestination(traditionalContractPurpose("Oficina")).use).toContain("oficina")
  expect(traditionalContractDestination(traditionalContractPurpose("Otro")).use).toContain("destino específico")
  expect(() => traditionalContractPurpose("unknown-commercial")).toThrow()
})

test("PDF VerloBrand header reflects actual commercial and room document titles", () => {
  for (const type of ["local", "room", "ph", "Oficina", "Otro"]) {
    const title = traditionalContractTitle(traditionalContractPurpose(type))
    const text = title + "\n\nPRIMERA — OBJETO\nEl contrato respeta el destino previsto."
    const pdf = pdfOf(text).toString("latin1")
    expect(pdf.match(new RegExp(title, "g"))?.length).toBeGreaterThanOrEqual(2)
    if (type === "local") expect(pdf).not.toContain("CONTRATO DE LOCACIÓN DE VIVIENDA")
    expect(pdf).toContain("/Logo")
  }
})

test("temporarios PDF shares exact VerloBrand visuals with separate temporary agreement title", () => {
  const content = "CONTRATO DE ESTADÍA TEMPORARIA\n\nLas partes acuerdan la reserva temporal de la propiedad."
  const pdf = createTemporaryContractPdf({ documentText: content, sha256: hash(content), version: 1,
    contractId: "11111111-1111-4111-8111-111111111111" }).toString("latin1")
  expect(pdf).toContain("CONTRATO DE ESTADÍA TEMPORARIA")
  expect(pdf).toContain("/Logo")
  expect(pdf).not.toContain("SHA-256 del texto contractual")
  expect(pdf).not.toContain("ESPACIOS RESERVADOS PARA FIRMA")
  expect(pdf).not.toContain("Firma y aclaración")
})


test("QA evidence: visual PDF examples for all five real owner form types and temporarios", () => {
  // These clearly labeled synthetic samples prove the actual PDF heading/layout;
  // they do NOT certify an end-to-end commercial contract or replace legal review.
  mkdirSync("qa-evidence", { recursive: true })
  const variants = [
    ["casa", "house"], ["departamento", "apartment"], ["PH", "ph"],
    ["habitacion", "room"], ["local", "local"],
  ] as const
  for (const [label, formType] of variants) {
    const purpose = traditionalContractPurpose(formType)
    const title = traditionalContractTitle(purpose)
    const destination = traditionalContractDestination(purpose)
    const content = [
      title,
      "",
      "MUESTRA VISUAL SINTÉTICA DE QA — NO ES UN CONTRATO PARA FIRMAR",
      "",
      "PRIMERA — OBJETO",
      "Las partes identifican el inmueble de prueba ubicado en Olivos, Buenos Aires.",
      "",
      "SEGUNDA — DESTINO",
      destination.use,
      "", destination.restrictions,
      "", destination.occupation,
    ].join("\n")
    const pdf = pdfOf(content)
    const rendered = pdf.toString("latin1")
    expect(rendered).toContain(title)
    expect(rendered).toContain("/Logo")
    expect(rendered).not.toContain("SHA-256 del texto contractual")
    if (formType === "local") expect(rendered).not.toContain("CONTRATO DE LOCACIÓN DE VIVIENDA")
    writeFileSync(`qa-evidence/VERLO-QA-${label}-MUESTRA-VISUAL.pdf`, pdf)
  }
  const temporaryText = [
    "CONTRATO DE ESTADÍA TEMPORARIA", "",
    "MUESTRA VISUAL SINTÉTICA DE QA — NO ES UN CONTRATO PARA FIRMAR", "",
    "PRIMERA — OBJETO", "Las partes acuerdan una estadía temporaria de prueba.",
  ].join("\n")
  const temporary = createTemporaryContractPdf({ documentText: temporaryText, version: 1,
    sha256: hash(temporaryText), contractId: "11111111-1111-4111-8111-111111111111" })
  expect(temporary.toString("latin1")).toContain("CONTRATO DE ESTADÍA TEMPORARIA")
  writeFileSync("qa-evidence/VERLO-QA-temporarios-MUESTRA-VISUAL.pdf", temporary)
})

test("Identik preflight: PDFs from VERLO have exactly one revision, no C2PA or previous signatures", () => {
  const full = [
    "CONTRATO DE LOCACIÓN DE VIVIENDA",
    ...Array.from({ length: 27 }, (_, i) => `CLÁUSULA ${i + 1} — ACUERDO DE LAS PARTES\nLas partes aceptan las condiciones particulares del alquiler.`),
  ].join("\n\n")
  const documents = [
    pdfOf(full),
    createTemporaryContractPdf({ documentText: "CONTRATO DE ESTADÍA TEMPORARIA\n\nCondiciones de estadía acordadas.", version: 1,
      sha256: hash("CONTRATO DE ESTADÍA TEMPORARIA\n\nCondiciones de estadía acordadas."),
      contractId: "11111111-1111-4111-8111-111111111111" }),
  ]
  for (const document of documents) {
    const raw = document.toString("latin1")
    expect(raw.startsWith("%PDF-1.4")).toBeTruthy()
    expect((raw.match(/\bstartxref\b/g) || []).length).toBe(1)
    expect((raw.match(/%%EOF/g) || []).length).toBe(1)
    expect((raw.match(/\btrailer\b/g) || []).length).toBe(1)
    for (const forbidden of ["C2PA", "/Metadata", "/AcroForm", "/Encrypt", "/ByteRange", "/Sig ", "/Prev ", "/Annots"]) {
      expect(raw).not.toContain(forbidden)
    }
    expect(document.length).toBeLessThan(50 * 1024 * 1024)
  }
})

test("owner V2 publishing persists the original PH and local enum values", () => {
  const source = readFileSync(
    join(process.cwd(), "app/propietario/publicar-v2/page.tsx"),
    "utf8",
  )
  const mapping = source.match(/const propertyTypeMap = \{([\s\S]*?)\}\s+as const/)
  expect(mapping).not.toBeNull()
  expect(mapping![1]).toMatch(/local:\s*["']local["']/)
  expect(mapping![1]).toMatch(/ph:\s*["']ph["']/)
  expect(source).toContain("property_type: safePropertyType")
})

test("QA: complete traditional contract template retains 27 ordered nonempty legal sections", () => {
  const source = readFileSync(join(process.cwd(), "app/api/closing-generate/route.ts"), "utf8")
  const start = source.indexOf("const content = `")
  const end = source.indexOf("`.trim()", start)
  expect(start).toBeGreaterThan(-1)
  expect(end).toBeGreaterThan(start)
  const content = source.slice(start, end)
  const headers = [
    "PRIMERA", "SEGUNDA", "TERCERA", "CUARTA", "QUINTA", "SEXTA",
    "SÉPTIMA", "OCTAVA", "NOVENA", "DÉCIMA", "DÉCIMA PRIMERA",
    "DÉCIMA SEGUNDA", "DÉCIMA TERCERA", "DÉCIMA CUARTA",
    "DÉCIMA QUINTA", "DÉCIMA SEXTA", "DÉCIMA SÉPTIMA",
    "DÉCIMA OCTAVA", "DÉCIMA NOVENA", "VIGÉSIMA",
    "VIGÉSIMA PRIMERA", "VIGÉSIMA SEGUNDA", "VIGÉSIMA TERCERA",
    "VIGÉSIMA CUARTA", "VIGÉSIMA QUINTA", "VIGÉSIMA SEXTA",
    "VIGÉSIMA SÉPTIMA",
  ]
  const lines = content.split("\n").map(x => x.trim())
  let previous = -1
  for (const header of headers) {
    const indices = lines.flatMap((x, i) => x.startsWith(header + " — ") ? [i] : [])
    expect(indices, header + " must occur exactly once").toHaveLength(1)
    expect(indices[0]).toBeGreaterThan(previous)
    previous = indices[0]
  }
  expect(lines.some(x => x === "DATOS PRINCIPALES DEL CONTRATO")).toBeTruthy()
  expect(content).toContain("${destination.use}")
  expect(content).toContain("${destination.restrictions}")
  expect(content).toContain("${destination.occupation}")
  expect(content).toContain("${contractTitle}")
})

test("QA: complete contract template selects correct residential commercial and room legal destinations", () => {
  for (const [formType, title, useWord] of [
    ["Departamento", "CONTRATO DE LOCACIÓN DE VIVIENDA", "vivienda propia"],
    ["Casa", "CONTRATO DE LOCACIÓN DE VIVIENDA", "vivienda propia"],
    ["PH", "CONTRATO DE LOCACIÓN DE VIVIENDA", "vivienda propia"],
    ["Local", "CONTRATO DE LOCACIÓN COMERCIAL", "actividad comercial"],
    ["Habitación", "CONTRATO DE LOCACIÓN DE HABITACIÓN", "habitación"],
  ]) {
    const purpose = traditionalContractPurpose(formType)
    expect(traditionalContractTitle(purpose)).toBe(title)
    expect(traditionalContractDestination(purpose).use).toContain(useWord)
    const pdf = pdfOf([title, "PRIMERA — OBJETO", traditionalContractDestination(purpose).use].join("\n\n")).toString("latin1")
    expect(pdf).toContain(title)
    expect(pdf).toContain("/Logo")
  }
})

test("QA: temporary contract has all existing substantive paragraphs and independent owner payment rule", () => {
  const source = readFileSync(join(process.cwd(), "app/api/temporarios/contracts/route.ts"), "utf8")
  for (const section of [
    "OBJETO Y DESTINO:", "ENTREGA Y DEVOLUCIÓN:",
    "OBLIGACIONES DE LA PERSONA PROPIETARIA:",
    "OBLIGACIONES DE LA PERSONA HUÉSPED:",
    "DAÑOS:", "DEPÓSITO:", "CANCELACIÓN Y MODIFICACIONES:",
    "INCUMPLIMIENTOS Y CONTROVERSIAS:", "INTERVENCIÓN DE VERLO:",
  ]) expect(source).toContain(section)
  expect(source).toContain("El pago del alojamiento y cualquier depósito acordado se realizan directamente entre las partes, fuera de VERLO.")
  expect(source).toContain('].join("\\n\\n")')
  const pdfSource = readFileSync(join(process.cwd(), "app/api/temporarios/contracts/pdf/route.ts"), "utf8")
  expect(pdfSource).toContain("verifyTemporaryContractText")
  expect(pdfSource).toContain("createTemporaryContractPdf")
})
