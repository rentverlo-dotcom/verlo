import type { SupabaseClient } from "@supabase/supabase-js"
import { getSignaturaBiometrics, getSignaturaDocument } from "@/lib/signatura/client"
import { normalizeArgentineDni } from "@/lib/signatura/contract-identity"

/**
 * Read the DNI from the tenant's EXISTING, provider-verified Signatura
 * declaration. Never create a new signature, trust a manually entered DNI,
 * or expose the provider's photos or entire biometric response.
 * Persist only the document number in a private, RLS-protected binding.
 */
export async function resolveVerifiedTenantDni(
  db: SupabaseClient,
  tenantEmail: string,
): Promise<string | null> {
  const email = tenantEmail.trim().toLowerCase()
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null

  const { data: bindings, error } = await db.from("signatura_tenant_identity_bindings")
    .select("tenant_user_id,signatura_document_id,signatura_signature_id,verification_status,verified_document_number")
    .eq("tenant_email", email).eq("verification_status", "verified").limit(2)
  if (error) throw new Error("identity_lookup_unavailable")
  if (!bindings || bindings.length !== 1) return null
  const binding = bindings[0]
  if (!binding.signatura_document_id || !binding.signatura_signature_id) return null
  const cached = normalizeArgentineDni(binding.verified_document_number)
  if (cached) return cached

  // Re-validate the SAME original declaration against the provider.
  const doc = await getSignaturaDocument(binding.signatura_document_id)
  const signature = doc.signatures?.find(s => s.id === binding.signatura_signature_id) as
    | {status?: string; validations?: {BI?: {validated?: boolean}}} | undefined
  if (doc.id !== binding.signatura_document_id || doc.status !== "CO" ||
      signature?.status !== "CO" || signature?.validations?.BI?.validated !== true) {
    return null
  }

  const biometrics = await getSignaturaBiometrics(binding.signatura_signature_id)
  if (!biometrics || typeof biometrics !== "object" || Array.isArray(biometrics)) return null
  const rawDni = (biometrics as Record<string, unknown>).document_number
  const dni = normalizeArgentineDni(rawDni)
  if (!dni) return null

  const { error: saveError } = await db.from("signatura_tenant_identity_bindings")
    .update({ verified_document_number: dni, document_number_verified_at: new Date().toISOString() })
    .eq("tenant_user_id", binding.tenant_user_id)
    .eq("signatura_document_id", binding.signatura_document_id)
    .eq("signatura_signature_id", binding.signatura_signature_id)
    .eq("verification_status", "verified")
  if (saveError) throw new Error("identity_persistence_unavailable")
  return dni
}
