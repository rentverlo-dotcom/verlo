import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { createHash } from "node:crypto"
import { autoPublishPowerMarketReview } from "@/lib/powermarket/auto-publish-review"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function clients() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !anon || !service) throw new Error("Missing Supabase configuration")
  return {
    auth: createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }),
    db: createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } }),
  }
}

async function authorize(req: NextRequest) {
  const bearer = req.headers.get("authorization") || ""
  if (!bearer.startsWith("Bearer ")) return null
  const { auth, db } = clients()
  const { data, error } = await auth.auth.getUser(bearer.slice(7).trim())
  if (error || !data.user) return null
  const { data: partner } = await db.from("caucion_partner_users").select("active")
    .eq("user_id", data.user.id).eq("partner", "powermarket").maybeSingle()
  if (!partner?.active) return null
  return { db, userId: data.user.id }
}

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)

export async function GET(req: NextRequest) {
  try {
    const ctx = await authorize(req)
    if (!ctx) return NextResponse.json({ error: "No autorizado" }, { status: 403 })
    const applicationId = req.nextUrl.searchParams.get("application_id") || ""
    if (!isUuid(applicationId)) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 })
    const { data, error } = await ctx.db.from("caucion_contract_reviews")
      .select("id,application_id,lead_contract_id,pdf_sha256,contract_content_sha256,version,status,partner_note,reviewed_at,created_at")
      .eq("application_id", applicationId).order("version", { ascending: false }).limit(50)
    if (error) throw error
    const contracts = Array.from(new Set((data || []).map(row => row.lead_contract_id)))
    const { data: currentContracts, error: contractError } = contracts.length
      ? await ctx.db.from("lead_contracts").select("id,content").in("id", contracts)
      : { data: [], error: null }
    if (contractError) throw contractError
    const currentHashes = new Map((currentContracts || []).map(contract =>
      [contract.id, typeof contract.content === "string"
        ? createHash("sha256").update(contract.content, "utf8").digest("hex") : null]))
    const eventKeys = (data || []).flatMap(row => ["powermarket:operation_approved:" + row.id, "powermarket:contract_viewed:" + row.id + ":" + ctx.userId, "powermarket:certificate:" + row.id])
    const { data: approvedEvents, error: approvalsError } = eventKeys.length
      ? await ctx.db.from("caucion_events")
          .select("event_key,actor_user_id,event_type,payload")
          .eq("application_id", applicationId)
          .in("event_type", ["operation_approved", "contract_viewed", "certificate_uploaded"])
          .in("event_key", eventKeys)
      : { data: [], error: null }
    if (approvalsError) throw approvalsError
    const approvals = new Map((approvedEvents || []).map(row => [row.event_key, row]))
    const reviews = (data || []).map(({contract_content_sha256, ...review}) => ({
      ...review,
      current: review.status !== "superseded" &&
        currentHashes.get(review.lead_contract_id) === contract_content_sha256,
      viewed_by_operator: Boolean(
        approvals.get("powermarket:contract_viewed:" + review.id + ":" + ctx.userId)?.actor_user_id === ctx.userId &&
        approvals.get("powermarket:contract_viewed:" + review.id + ":" + ctx.userId)?.payload?.review_id === review.id &&
        approvals.get("powermarket:contract_viewed:" + review.id + ":" + ctx.userId)?.payload?.contract_sha256 === contract_content_sha256
      ),
      certificate_available: Boolean(
        review.status !== "superseded" &&
        currentHashes.get(review.lead_contract_id) === contract_content_sha256 &&
        approvals.get("powermarket:certificate:" + review.id)?.actor_user_id &&
        approvals.get("powermarket:certificate:" + review.id)?.payload?.review_id === review.id &&
        approvals.get("powermarket:certificate:" + review.id)?.payload?.contract_id === review.lead_contract_id
      ),
      operation_approved: Boolean(
        review.status !== "superseded" &&
        currentHashes.get(review.lead_contract_id) === contract_content_sha256 &&
        approvals.get("powermarket:operation_approved:" + review.id)?.actor_user_id &&
        approvals.get("powermarket:operation_approved:" + review.id)?.payload?.review_id === review.id &&
        approvals.get("powermarket:operation_approved:" + review.id)?.payload?.contract_id === review.lead_contract_id &&
        approvals.get("powermarket:operation_approved:" + review.id)?.payload?.contract_sha256 === contract_content_sha256
      )
    }))
    return NextResponse.json({ ok: true, reviews }, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    console.error("PowerMarket contract review GET failed", e)
    return NextResponse.json({ error: "No se pudieron consultar las revisiones" }, { status: 500 })
  }
}


/**
 * Partner-authenticated fallback: if the event-triggered publication was
 * interrupted, recover only the contract belonging to the chosen application.
 * No contract, payment, signing or caucion decision is modified.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await authorize(req)
    if (!ctx) return NextResponse.json({ error: "No autorizado" }, { status: 403 })
    const input = await req.json().catch(() => ({}))
    const applicationId = String(input?.application_id || "")
    if (!isUuid(applicationId)) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 })
    const { data: application, error: applicationError } = await ctx.db
      .from("caucion_applications").select("id,tenant_lead_id,status")
      .eq("id", applicationId).maybeSingle()
    if (applicationError || !application) return NextResponse.json({ error: "Solicitud no disponible" }, { status: 404 })
    if (!["under_review", "prequalified", "alternative_offered"].includes(application.status)) {
      return NextResponse.json({ error: "La solicitud no está habilitada para publicar contrato" }, { status: 409 })
    }
    const { data: contracts, error: contractError } = await ctx.db
      .from("lead_contracts").select("id,content,status")
      .eq("tenant_lead_id", application.tenant_lead_id)
      .in("status", ["generated", "agreed"]).limit(2)
    if (contractError) throw contractError
    if (contracts?.length !== 1 || !contracts[0].content?.trim()) {
      return NextResponse.json({ error: "El contrato todavía no está generado o hay más de uno asociado" }, { status: 409 })
    }
    const published = await autoPublishPowerMarketReview(ctx.db, {
      tenantLeadId: application.tenant_lead_id,
      contractId: contracts[0].id,
      contractContent: contracts[0].content,
    })
    if (published.status === "failed" || published.status === "disabled") {
      console.error("PowerMarket review synchronization incomplete", published)
      return NextResponse.json({ error: "No se pudo sincronizar el contrato", status: published.status }, { status: 503 })
    }
    return NextResponse.json({ ok: true, status: published.status }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("PowerMarket review sync failed", error)
    return NextResponse.json({ error: "No se pudo sincronizar el contrato" }, { status: 500 })
  }
}

/** Contract PDFs are view-only for PowerMarket.  Contractual acceptance is
 * exclusively between tenant and owner; the partner only decides caucion.
 * Explicitly block direct API callers as well as hiding the old UI actions.
 */
export async function PATCH() {
  return NextResponse.json(
    { error: "CONTRACT_REVIEW_DECISIONS_DISABLED" },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  )
}
