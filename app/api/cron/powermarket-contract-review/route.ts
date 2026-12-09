import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase/admin"
import { autoPublishPowerMarketReview } from "@/lib/powermarket/auto-publish-review"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

// Bounded, idempotent backstop for eligible contracts generated before
// automatic publishing was available (or while it was disabled).
// It NEVER changes a contract, payment, or caucion decision.
async function reconcile(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }
  if (process.env.POWERMARKET_CONTRACT_REVIEW_AUTO_PUBLISH_ENABLED !== "true") {
    return NextResponse.json({ ok: false, error: "Auto publication disabled" }, { status: 503 })
  }

  const { data: applications, error } = await supabaseAdmin
    .from("caucion_applications")
    .select("id,tenant_lead_id")
    .in("status", ["under_review", "prequalified", "alternative_offered"])
    .not("tenant_lead_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(10)
  if (error) {
    console.error("Caucion reconciliation lookup failed", error.message)
    return NextResponse.json({ ok: false, error: "Application lookup failed" }, { status: 503 })
  }

  const outcomes: Record<string, number> = {}
  for (const application of applications ?? []) {
    // Never pick an arbitrary contract when this lead has multiple contracts.
    const { data: contracts, error: contractError } = await supabaseAdmin
      .from("lead_contracts")
      .select("id,content,status")
      .eq("tenant_lead_id", application.tenant_lead_id)
      .in("status", ["generated", "agreed", "ready_to_sign", "signed"])
      .order("updated_at", { ascending: false })
      .limit(2)
    if (contractError) {
      outcomes.contract_lookup_failed = (outcomes.contract_lookup_failed ?? 0) + 1
      continue
    }
    if (contracts?.length !== 1 || !contracts[0].content?.trim()) {
      outcomes.missing_or_ambiguous_contract = (outcomes.missing_or_ambiguous_contract ?? 0) + 1
      continue
    }
    try {
      const result = await autoPublishPowerMarketReview(supabaseAdmin, {
        tenantLeadId: application.tenant_lead_id,
        contractId: contracts[0].id,
        contractContent: contracts[0].content,
      })
      outcomes[result.status] = (outcomes[result.status] ?? 0) + 1
      if (result.status === "failed") {
        console.error("Caucion reconciliation publish failed", result.detail)
      }
    } catch (cause) {
      outcomes.failed = (outcomes.failed ?? 0) + 1
      console.error("Caucion reconciliation unexpected error", cause)
    }
  }
  return NextResponse.json({ ok: !outcomes.failed && !outcomes.contract_lookup_failed && !outcomes.missing_or_ambiguous_contract, processed: (applications ?? []).length, outcomes })
}

export const GET = reconcile
export const POST = reconcile
