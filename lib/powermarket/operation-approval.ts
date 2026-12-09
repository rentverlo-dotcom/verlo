import { createHash } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"

export const operationApprovalKey = (reviewId: string) => "powermarket:operation_approved:" + reviewId

/** Approval is an operational authorization, NOT contractual acceptance or payment. */
export async function getPowerMarketOperationApproval(
  db: SupabaseClient, params: { applicationId: string; contractId: string; contractContent: string },
): Promise<{ allowed: boolean; reason: string; reviewId?: string }> {
  if (!params.applicationId || !params.contractId || !params.contractContent)
    return { allowed: false, reason: "contract_not_available" }

  const hash = createHash("sha256").update(params.contractContent, "utf8").digest("hex")
  const { data: reviews, error: reviewError } = await db.from("caucion_contract_reviews")
    .select("id,contract_content_sha256,status")
    .eq("application_id", params.applicationId).eq("lead_contract_id", params.contractId)
    .neq("status", "superseded").order("version", { ascending: false }).limit(2)
  if (reviewError) return { allowed: false, reason: "operation_review_lookup_failed" }
  if (reviews?.length !== 1 || reviews[0].contract_content_sha256 !== hash)
    return { allowed: false, reason: "operation_contract_review_pending" }

  const key = operationApprovalKey(reviews[0].id)
  const { data: approval, error } = await db.from("caucion_events")
    .select("id,event_type,payload,actor_user_id")
    .eq("application_id", params.applicationId).eq("event_key", key)
    .eq("event_type", "operation_approved").maybeSingle()
  if (error) return { allowed: false, reason: "operation_approval_lookup_failed" }
  if (!approval?.actor_user_id || approval.payload?.contract_id !== params.contractId ||
      approval.payload?.contract_sha256 !== hash || approval.payload?.review_id !== reviews[0].id)
    return { allowed: false, reason: "operation_not_approved" }
  return { allowed: true, reason: "operation_approved", reviewId: reviews[0].id }
}
