import { createHash } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { getPowerMarketOperationApproval, operationApprovalKey } from "@/lib/powermarket/operation-approval"
import { notifyLeadOnce } from "@/lib/lead-notifications"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const reply = (data: object, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })

async function authorize(req: NextRequest) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim()
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!token || !url || !anon || !service) return null
  const options = { auth: { persistSession: false, autoRefreshToken: false } }
  const auth = createClient(url, anon, options)
  const db = createClient(url, service, options)
  const { data, error } = await auth.auth.getUser(token)
  if (error || !data.user?.id || !data.user.email_confirmed_at) return null
  const { data: partner } = await db.from("caucion_partner_users")
    .select("active").eq("user_id", data.user.id).eq("partner", "powermarket").maybeSingle()
  return partner?.active ? { db, actor: data.user.id } : null
}

async function loadOperation(db: NonNullable<Awaited<ReturnType<typeof authorize>>>["db"], reviewId: string) {
  const { data: review, error: reviewError } = await db.from("caucion_contract_reviews")
    .select("id,application_id,lead_contract_id,status,contract_content_sha256,private_pdf_key")
    .eq("id", reviewId).maybeSingle()
  if (reviewError || !review || review.status === "superseded") return null
  const { data: application } = await db.from("caucion_applications")
    .select("id,tenant_lead_id,status,decision_expires_at")
    .eq("id", review.application_id).maybeSingle()
  const { data: contract } = await db.from("lead_contracts")
    .select("id,tenant_lead_id,owner_lead_id,status,content,tenant_agreed_at,owner_agreed_at")
    .eq("id", review.lead_contract_id).maybeSingle()
  if (!application || !contract || application.tenant_lead_id !== contract.tenant_lead_id ||
      !["prequalified", "alternative_offered"].includes(application.status) ||
      !["generated", "agreed"].includes(contract.status) ||
      !contract.content || !contract.owner_lead_id ||
      (application.decision_expires_at &&
       (!Number.isFinite(Date.parse(application.decision_expires_at)) ||
        Date.parse(application.decision_expires_at) <= Date.now()))) return null
  const hash = createHash("sha256").update(contract.content, "utf8").digest("hex")
  if (hash !== review.contract_content_sha256 ||
      !review.private_pdf_key?.startsWith("powermarket/contracts/" + application.id + "/" + contract.id + "/"))
    return null
  const { data: bucket } = await db.storage.getBucket("tenant-documents")
  if (!bucket || bucket.public) return null
  const { data: stored } = await db.storage.from("tenant-documents").info(review.private_pdf_key)
  if (!stored) return null
  return { application, contract, review, hash }
}

async function deliver(tenantId: string, ownerId: string, reviewId: string, contractId: string, tenantAgreed: boolean, ownerAgreed: boolean) {
  // Unique keys prevent duplicates even when the authenticated operator retries.
  // Each channel is independent: a push failure cannot cancel a queued email.
  const failures: string[] = []
  for (const [role, leadId] of [["tenant", tenantId], ["owner", ownerId]] as const) {
    try {
      await notifyLeadOnce({
        eventKey: "powermarket_operation_approved:" + reviewId + ":" + role,
        eventType: "powermarket_operation_approved",
        leadId,
        entityType: "contract",
        entityId: contractId,
        title: tenantAgreed && ownerAgreed ? "Caución aprobada · revisá tu firma" : "Caución aprobada · falta aceptar el contrato",
        body: tenantAgreed && ownerAgreed
          ? "La caución y las aceptaciones del contrato están registradas. Ingresá a Mi VERLO: verificaremos los demás requisitos para que puedas firmar."
          : role === "tenant"
            ? tenantAgreed
              ? "La caución fue aprobada. Tu aceptación ya está registrada; falta la aceptación del propietario. Consultá el estado en Mi VERLO."
              : "La caución fue aprobada. Revisá y aceptá el contrato desde Mi VERLO para continuar."
            : ownerAgreed
              ? "La caución fue aprobada. Tu aceptación ya está registrada; falta la del inquilino. Consultá Mi VERLO."
              : "La caución fue aprobada. Revisá y aceptá el contrato desde Mi VERLO para continuar.",
        url: "/mi-verlo", skipWhatsApp: true,
      })
    } catch (error) {
      failures.push(role)
      console.error("PowerMarket operation approved notification failed", {
        role, error: error instanceof Error ? error.name : "unknown",
      })
    }
  }
  return failures
}

/** Operator decision bound to a specific current contract version. */
export async function POST(req: NextRequest) {
  try {
    const ctx = await authorize(req)
    if (!ctx) return reply({ ok: false, error: "Operador PowerMarket no autorizado" }, 403)
    const body = await req.json().catch(() => ({}))
    const reviewId = String(body?.review_id || "")
    if (!uuid.test(reviewId) || body?.acknowledged !== true)
      return reply({ ok: false, error: "Confirmá que PowerMarket aprobó la operación" }, 400)
    const operation = await loadOperation(ctx.db, reviewId)
    if (!operation) return reply({ ok: false, error: "Contrato o precalificación sin vigencia" }, 409)

    const { application, contract, hash } = operation
    const { data: viewed, error: viewError } = await ctx.db.from("caucion_events")
      .select("id")
      .eq("application_id", application.id)
      .eq("event_key", "powermarket:contract_viewed:" + reviewId + ":" + ctx.actor)
      .eq("event_type", "contract_viewed")
      .maybeSingle()
    if (viewError || !viewed)
      return reply({ ok: false, error: "Primero abrí y revisá el contrato vigente desde PowerMarket." }, 409)

    const existing = await getPowerMarketOperationApproval(ctx.db, {
      applicationId: application.id, contractId: contract.id, contractContent: contract.content,
    })
    if (!existing.allowed && existing.reason !== "operation_not_approved")
      return reply({ ok: false, error: "No es posible aprobar una revisión desactualizada" }, 409)

    if (!existing.allowed) {
      const { error: insertError } = await ctx.db.from("caucion_events").insert({
        application_id: application.id,
        event_key: operationApprovalKey(reviewId),
        event_type: "operation_approved",
        actor_user_id: ctx.actor,
        payload: { review_id: reviewId, contract_id: contract.id, contract_sha256: hash },
      })
      if (insertError && insertError.code !== "23505") {
        console.error("PowerMarket operation approval failed", { code: insertError.code })
        return reply({ ok: false, error: "No se pudo registrar la aprobación" }, 503)
      }
    }
    const verified = await getPowerMarketOperationApproval(ctx.db, {
      applicationId: application.id, contractId: contract.id, contractContent: contract.content,
    })
    if (!verified.allowed) return reply({ ok: false, error: "No se confirmó la autorización" }, 503)
    const notificationFailures = await deliver(
      contract.tenant_lead_id, contract.owner_lead_id, reviewId, contract.id,
      Boolean(contract.tenant_agreed_at), Boolean(contract.owner_agreed_at),
    )
    return reply({
      ok: true, operation_approved: true, contract_id: contract.id,
      notification_dispatch_attempted: true, notification_errors: notificationFailures,
      next: "/mi-verlo",
    })
  } catch (error) {
    console.error("PowerMarket operation approval unexpected failure", {
      type: error instanceof Error ? error.name : "unknown",
    })
    return reply({ ok: false, error: "No se pudo confirmar la operación" }, 500)
  }
}
