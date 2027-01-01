import { readContractCaucion } from "@/lib/direct-contact/contract-caucion"
import type { SupabaseClient } from "@supabase/supabase-js"
import { getPowerMarketOperationApproval } from "@/lib/powermarket/operation-approval"

export type SigningApproval = { allowed: boolean; reason: string; applicationId?: string; reviewId?: string }

type CaucionStatus = SigningApproval & { applicationId?: string }

/**
 * Stage 1 - caucion eligibility only. PowerMarket assesses the applicant
 * BEFORE any rental contract exists. No contract-text decision is required.
 */
export async function checkPowerMarketCaucionEligibility(
  db: SupabaseClient,
  tenantLeadId: string,
  contractId?: string,
): Promise<CaucionStatus> {
  const { data: applications, error } = contractId ? await readContractCaucion(db,contractId,tenantLeadId,"id,status,decision_expires_at",{exclude:["draft"]}) : await db.from("caucion_applications")
    .select("id,status,decision_expires_at")
    .eq("tenant_lead_id", tenantLeadId)
    .neq("status", "draft")
    .order("created_at", { ascending: false }).limit(2)

  if (error) return { allowed: false, reason: "caucion_lookup_unavailable" }
  if (!applications?.length) return { allowed: true, reason: "no_caucion" }
  if (applications.length !== 1) return { allowed: false, reason: "ambiguous_caucion" }

  const application = applications[0]
  if (!["prequalified", "alternative_offered"].includes(application.status))
    return { allowed: false, reason: "caucion_not_approved" }

  if (application.decision_expires_at &&
      (!Number.isFinite(Date.parse(application.decision_expires_at)) ||
        Date.parse(application.decision_expires_at) <= Date.now()))
    return { allowed: false, reason: "caucion_expired" }

  return { allowed: true, reason: "caucion_approved", applicationId: application.id }
}

/**
 * Stage 2 - BEFORE creating or exposing a signature, require PowerMarket's
 * authenticated approval of the exact contract version for THIS tenant.
 * Prequalification alone must NEVER unlock a signature. Partner payment is tracked separately.
 * A contract without any caucion keeps its ordinary signing requirements.
 */
export async function checkPowerMarketSigningApproval(
  db: SupabaseClient,
  params: { contractId: string; tenantLeadId: string; contractContent: string },
): Promise<SigningApproval> {
  if (!params.contractId || !params.tenantLeadId || !params.contractContent)
    return { allowed: false, reason: "contract_not_available" }

  const eligibility = await checkPowerMarketCaucionEligibility(db, params.tenantLeadId, params.contractId)
  if (!eligibility.allowed || eligibility.reason === "no_caucion") return eligibility
  if (!eligibility.applicationId) return { allowed: false, reason: "caucion_lookup_unavailable" }

  // PowerMarket is the collector. Its authenticated "Operación aprobada" event
  // authorizes VERLO to resume THIS immutable contract, without forcing
  // VERLO to record or simulate the partner's payment or issue a policy.
  const approval = await getPowerMarketOperationApproval(db, {
    applicationId: eligibility.applicationId,
    contractId: params.contractId,
    contractContent: params.contractContent,
  })
  return { ...approval, applicationId: eligibility.applicationId }
}
