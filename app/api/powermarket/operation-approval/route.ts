import { createHash } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { notifyLeadOnce } from "@/lib/lead-notifications"
import { getPowerMarketOperationApproval, operationApprovalKey } from "@/lib/powermarket/operation-approval"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const respond = (data: object, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })

async function authorize(req: NextRequest) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim()
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!token || !url || !anon || !key) return null
  const options = { auth: { persistSession: false, autoRefreshToken: false } }
  const auth = createClient(url, anon, options)
  const db = createClient(url, key, options)
  const { data: { user }, error } = await auth.auth.getUser(token)
  if (error || !user?.id || !user.email_confirmed_at) return null
  const { data: partner } = await db.from("caucion_partner_users")
    .select("active").eq("user_id", user.id).eq("partner", "powermarket").maybeSingle()
  return partner?.active ? { db, userId: user.id } : null
}

async function resolveReview(ctx: NonNullable<Awaited<ReturnType<typeof authorize>>>, reviewId: string) {
  if (!uuid.test(reviewId)) return null
  const { data: review, error: reviewError } = await ctx.db.from("caucion_contract_reviews")
    .select("id,application_id,lead_contract_id,contract_content_sha256,status")
    .eq("id", reviewId).maybeSingle()
  if (reviewError || !review || review.status === "superseded") return null
  const { data: application, error: appError } = await ctx.db.from("caucion_applications")
    .select("id,tenant_lead_id,status,decision_expires_at").eq("id", review.application_id).maybeSingle()
  if (appError || !application || !["prequalified", "alternative_offered"].includes(application.status) ||
    (application.decision_expires_at && Date.parse(application.decision_expires_at) <= Date.now())) return null
  const { data: contract, error: contractError } = await ctx.db.from("lead_contracts")
    .select("id,tenant_lead_id,owner_lead_id,content,status")
    .eq("id", review.lead_contract_id).maybeSingle()
  if (contractError || !contract || contract.tenant_lead_id !== application.tenant_lead_id ||
    !["generated", "agreed"].includes(contract.status) || !contract.owner_lead_id || !contract.content) return null
  const hash = createHash("sha256").update(contract.content, "utf8").digest("hex")
  if (hash !== review.contract_content_sha256) return null
  const approval = await getPowerMarketOperationApproval(ctx.db, {
    applicationId: application.id, contractId: contract.id, contractContent: contract.content,
  })
  return { review, application, contract, hash, approval }
}

export async function GET(req: NextRequest) {
  const ctx = await authorize(req)
  if (!ctx) return respond({ error: "Operador no autorizado" }, 403)
  const reviewId = req.nextUrl.searchParams.get("review_id") || ""
  const record = await resolveReview(ctx, reviewId)
  if (!record) return respond({ error: "Contrato no elegible para aprobación" }, 409)
  return respond({ ok: true, approved: record.approval.allowed })
}

/**
 * PowerMarket's authenticated and idempotent operational approval.
 * It does not modify contractual text, accept on behalf of signers, issue
 * a policy, charge anyone, or set a payment receipt inside VERLO.
 */
export async function POST(req: NextRequest) {
  const ctx = await authorize(req)
  if (!ctx) return respond({ error: "Operador no autorizado" }, 403)
  const body = await req.json().catch(() => ({}))
  if (body.action !== "approve_operation") return respond({ error: "Acción inválida" }, 400)
  const record = await resolveReview(ctx, String(body.review_id || ""))
  if (!record) return respond({ error: "El contrato cambió o la caución ya no está vigente" }, 409)

  if (!record.approval.allowed) {
    const { error: approvalError } = await ctx.db.from("caucion_events").insert({
      application_id: record.application.id,
      event_key: operationApprovalKey(record.review.id),
      event_type: "operation_approved",
      actor_user_id: ctx.userId,
      payload: {
        review_id: record.review.id, contract_id: record.contract.id,
        contract_sha256: record.hash, source: "powermarket_partner",
      },
    })
    if (approvalError && approvalError.code !== "23505") {
      console.error("powermarket_operation_approval_failed", { code: approvalError.code })
      return respond({ error: "No se pudo registrar la aprobación" }, 503)
    }
  }
  // Revalidate the canonical, version-bound committed event before notifying.
  const verified = await getPowerMarketOperationApproval(ctx.db, {
    applicationId: record.application.id,
    contractId: record.contract.id, contractContent: record.contract.content,
  })
  if (!verified.allowed) return respond({ error: "La aprobación no pudo verificarse" }, 503)

  const participantIds = [
    { role: "tenant", id: record.contract.tenant_lead_id },
    { role: "owner", id: record.contract.owner_lead_id },
  ] as const
  const notices: Record<string, string> = {}
  for (const person of participantIds) {
    try {
      const sent = await notifyLeadOnce({
        eventKey: "powermarket:operation_approved:" + record.review.id + ":" + person.role,
        eventType: "powermarket_operation_approved",
        leadId: person.id,
        entityType: "contract",
        entityId: record.contract.id,
        title: "Tu operación de alquiler fue aprobada",
        body: person.role === "tenant"
          ? "PowerMarket aprobó tu operación. Entrá a Mi VERLO para revisar y aceptar el contrato y continuar hacia la firma."
          : "PowerMarket aprobó la caución del inquilino. Entrá a Mi VERLO para revisar y aceptar el contrato y continuar hacia la firma.",
        url: "/mi-verlo",
        skipWhatsApp: true,
      })
      notices[person.role] = sent?.ok ? "processed" : "pending_retry"
    } catch {
      notices[person.role] = "pending_retry"
    }
  }
  return respond({ ok: true, approved: true, already_approved: record.approval.allowed,
    notification_status: notices, next: "/mi-verlo" })
}
