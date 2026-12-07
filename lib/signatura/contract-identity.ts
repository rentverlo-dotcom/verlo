/** A Signatura biometric match is tied to the exact agreed-document DNI, not a
 * positional array index or an arbitrary completed selfie. No PII is logged. */
export function normalizeArgentineDni(input: unknown): string | null {
  if (typeof input !== "string") return null
  const digits = input.replace(/[^0-9]/g, "")
  return digits.length >= 6 && digits.length <= 9 ? digits : null
}

export type ExpectedSigner = {
  role: "owner" | "tenant" | "guarantor"
  email: string
  dni: string
}

export function expectedSigners(
  ownerEmail: string,
  tenantEmail: string,
  terms: unknown,
  guarantor?: { email: string; dni: string } | null,
): ExpectedSigner[] | null {
  if (!terms || typeof terms !== "object" || Array.isArray(terms)) return null
  const data = terms as Record<string, unknown>
  const ownerDni = normalizeArgentineDni(data.owner_dni)
  const tenantDni = normalizeArgentineDni(data.tenant_dni)
  if (!ownerDni || !tenantDni) return null
  const result: ExpectedSigner[] = [
    { role: "owner", email: ownerEmail.trim().toLowerCase(), dni: ownerDni },
    { role: "tenant", email: tenantEmail.trim().toLowerCase(), dni: tenantDni },
  ]
  if (guarantor) {
    const dni = normalizeArgentineDni(guarantor.dni)
    if (!dni) return null
    result.push({ role: "guarantor", email: guarantor.email.trim().toLowerCase(), dni })
  }
  // An identity/email may only occupy one contractual signer slot.
  if (new Set(result.map(s => s.dni)).size !== result.length ||
      new Set(result.map(s => s.email)).size !== result.length ||
      result.some(s => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email))) return null
  return result
}

type ProviderSignature = {
  id?: unknown
  validations?: {
    BI?: { value?: unknown; validated?: unknown }
    EM?: { value?: unknown }
  }
}

/** Map by provider-returned immutable biometric DNI, never array position or
 * monthly-plan-only sequential order. Missing/ambiguous mapping fails closed. */
export function bindSignaturaIds(signatures: ProviderSignature[], expected: ExpectedSigner[]): string[] | null {
  if (signatures.length !== expected.length) return null
  const seen = new Set<string>()
  const ids = expected.map(s => {
    const matches = signatures.filter(item => {
      const value = item.validations?.BI?.value
      const bioDni = typeof value === "string" && /^AR:/i.test(value) ? normalizeArgentineDni(value) : null
      const mail = item.validations?.EM?.value
      return bioDni === s.dni && (mail == null || (typeof mail === "string" && mail.trim().toLowerCase() === s.email))
    })
    if (matches.length !== 1 || typeof matches[0].id !== "string" ||
        !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(matches[0].id) ||
        seen.has(matches[0].id)) return ""
    seen.add(matches[0].id)
    return matches[0].id
  })
  return ids.every(Boolean) ? ids : null
}

/** The provider supplies the document number on its authenticated biometrics
 * endpoint after completion. Never accept signed status or photo URLs alone. */
export function biometricDniMatches(result: unknown, expectedDni: string): boolean {
  if (!result || typeof result !== "object" || Array.isArray(result)) return false
  const value=(result as Record<string, unknown>).document_number
  const actual=normalizeArgentineDni(value)
  const expected=normalizeArgentineDni(expectedDni)
  if (!actual || !expected) return false
  // Argentine DNI of 6-7 digits may be returned by the biometric provider
  // with leading zeroes (8-digit presentation). Those are the SAME legal DNI.
  // Never accept truncated digits, different digits, or other ID formats.
  return actual.padStart(8,"0")===expected.padStart(8,"0")
}


/** Recover signer metadata from the EXISTING document, never by creating a new one.
 * Signatura can return signature IDs without their validation values during
 * creation. Only the authenticated document-detail API may complete the map.
 * Reject a mismatching document and any incomplete or ambiguous identity.
 */
export async function resolveSignaturaSignerIds(
  created: { id: string; signatures?: ProviderSignature[] },
  expected: ExpectedSigner[],
  readDocument: (documentId: string) => Promise<{ id: string; signatures?: ProviderSignature[] }>,
): Promise<string[] | null> {
  const initial = bindSignaturaIds(created.signatures || [], expected)
  if (initial) return initial

  // This is read-only and cannot consume another document-creation credit.
  const detail = await readDocument(created.id)
  if (detail.id !== created.id) return null
  return bindSignaturaIds(detail.signatures || [], expected)
}
