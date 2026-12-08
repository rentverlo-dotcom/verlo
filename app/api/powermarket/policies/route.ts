import { NextRequest, NextResponse } from "next/server"
import { dispatchPowerMarketNotifications } from "@/lib/powermarket/dispatch-notifications"
import { createClient } from "@supabase/supabase-js"
import { checkPowerMarketCaucionEligibility } from "@/lib/powermarket/signing-approval"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)

async function authorize(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const header = req.headers.get("authorization") || ""
  if (!url || !anon || !key || !header.startsWith("Bearer ")) return null
  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: user, error } = await auth.auth.getUser(header.slice(7).trim())
  if (error || !user.user) return null
  const { data: partner } = await db.from("caucion_partner_users")
    .select("active").eq("partner", "powermarket").eq("user_id", user.user.id).maybeSingle()
  return partner?.active ? { db, actorId: user.user.id } : null
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await authorize(req)
    if (!ctx) return NextResponse.json({ error: "No autorizado" }, { status: 403 })
    const applicationId = req.nextUrl.searchParams.get("application_id") || ""
    if (!isUuid(applicationId)) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 })
    const { data, error } = await ctx.db.from("caucion_policies")
      .select("id,application_id,lead_contract_id,quote_id,status,insurer_name,policy_number,issued_at,created_at")
      .eq("application_id", applicationId).order("created_at", { ascending: false }).limit(30)
    if (error) throw error
    return NextResponse.json({ ok: true, policies: data || [] }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("PowerMarket policy lookup failed", error)
    return NextResponse.json({ error: "No se pudieron consultar las pólizas" }, { status: 500 })
  }
}

/** Starts an internal policy record, not an insurer emission or payment. */
export async function POST(req: NextRequest) {
  try {
    const ctx = await authorize(req)
    if (!ctx) return NextResponse.json({ error: "No autorizado" }, { status: 403 })
    const body = await req.json().catch(() => null)
    const quoteId = String(body?.quote_id || "")
    const contractId = String(body?.lead_contract_id || "")
    if (!isUuid(quoteId) || !isUuid(contractId))
      return NextResponse.json({ error: "Cotización o contrato inválido" }, { status: 400 })

    const { data: quote, error: quoteError } = await ctx.db.from("caucion_quotes")
      .select("id,application_id,status,valid_until").eq("id", quoteId).maybeSingle()
    if (quoteError || !quote) return NextResponse.json({ error: "Cotización inexistente" }, { status: 404 })
    if (quote.status !== "accepted" || !quote.valid_until || Date.parse(quote.valid_until) <= Date.now())
      return NextResponse.json({ error: "Se requiere una cotización aceptada y vigente" }, { status: 409 })

    const { data: application, error: appError } = await ctx.db.from("caucion_applications")
      .select("id,tenant_lead_id,status").eq("id", quote.application_id).maybeSingle()
    const { data: contract, error: contractError } = await ctx.db.from("lead_contracts")
      .select("id,tenant_lead_id,content").eq("id", contractId).maybeSingle()
    if (appError || contractError || !application || !contract ||
        application.tenant_lead_id !== contract.tenant_lead_id ||
        !["prequalified", "alternative_offered"].includes(application.status))
      return NextResponse.json({ error: "La operación no corresponde a la caución aprobada" }, { status: 409 })

    // The partner approves caucion eligibility, never the contractual text.
    // Keep the tenant/contract association and caucion-state check server-side.
    if (typeof contract.content !== "string")
      return NextResponse.json({ error: "Contrato no disponible" }, { status: 409 })
    const approval = await checkPowerMarketCaucionEligibility(ctx.db, application.tenant_lead_id)
    if (!approval.allowed || approval.reason === "no_caucion" || approval.applicationId !== application.id)
      return NextResponse.json({ error: "La caución no tiene aprobación vigente" }, { status: 409 })

    const { data: existing, error: existingError } = await ctx.db.from("caucion_policies")
      .select("id").eq("application_id", application.id).eq("lead_contract_id", contractId).limit(1)
    if (existingError) throw existingError
    if (existing?.length) return NextResponse.json({ ok: true, already_exists: true, policy_id: existing[0].id })

    const { data: policy, error: insertError } = await ctx.db.from("caucion_policies")
      .insert({ application_id: application.id, quote_id: quote.id, lead_contract_id: contractId, status: "pending" })
      .select("id,status").single()
    if (insertError) throw insertError
    await dispatchPowerMarketNotifications({ table: "caucion_policies", id: policy.id, status: "pending" })
    return NextResponse.json({ ok: true, policy, emitted: false, paid: false }, { status: 201 })
  } catch (error) {
    console.error("PowerMarket policy initialization failed", error)
    return NextResponse.json({ error: "No se pudo iniciar el registro de póliza" }, { status: 500 })
  }
}

/** Only the partner can advance internal workflow. No payment/emission claims here. */
export async function PATCH(req: NextRequest) {
  try {
    const ctx = await authorize(req)
    if (!ctx) return NextResponse.json({ error: "No autorizado" }, { status: 403 })
    const body = await req.json().catch(() => null)
    const id = String(body?.policy_id || "")
    const next = String(body?.status || "")
    if (!isUuid(id) || !["final_review", "payment_pending"].includes(next))
      return NextResponse.json({ error: "Estado inválido. No se permite declarar pagos ni emisiones desde esta API." }, { status: 400 })
    const { data: policy, error: lookupError } = await ctx.db.from("caucion_policies")
      .select("id,status,application_id,lead_contract_id,quote_id").eq("id", id).maybeSingle()
    if (lookupError || !policy) return NextResponse.json({ error: "Registro inexistente" }, { status: 404 })
    const allowed = (policy.status === "pending" && next === "final_review") ||
      (policy.status === "final_review" && next === "payment_pending")
    if (!allowed) return NextResponse.json({ error: "Transición de estado no permitida" }, { status: 409 })
    // A policy cannot progress if the caucion, tenant/contract relationship or quote becomes invalid.
    const { data: contract, error: contractError } = await ctx.db.from("lead_contracts")
      .select("id,tenant_lead_id,content").eq("id", policy.lead_contract_id).maybeSingle()
    const { data: application, error: appError } = await ctx.db.from("caucion_applications")
      .select("tenant_lead_id,status").eq("id", policy.application_id).maybeSingle()
    if (contractError || appError || !contract || !application ||
        typeof contract.content !== "string" ||
        contract.tenant_lead_id !== application.tenant_lead_id) {
      return NextResponse.json({ error: "El contrato o la solicitud ya no son válidos" }, { status: 409 })
    }
    const approval = await checkPowerMarketCaucionEligibility(ctx.db, application.tenant_lead_id)
    if (!approval.allowed || approval.reason === "no_caucion" || approval.applicationId !== policy.application_id)
      return NextResponse.json({ error: "La aprobación de caución ya no está vigente" }, { status: 409 })
    const { data: acceptedQuote, error: quoteError } = await ctx.db.from("caucion_quotes")
      .select("status,valid_until").eq("id", policy.quote_id).maybeSingle()
    if (quoteError || !acceptedQuote || acceptedQuote.status !== "accepted" ||
        !acceptedQuote.valid_until || Date.parse(acceptedQuote.valid_until) <= Date.now())
      return NextResponse.json({ error: "La cotización aceptada ya no está vigente" }, { status: 409 })

    const { data: updated, error } = await ctx.db.from("caucion_policies")
      .update({ status: next, updated_at: new Date().toISOString() })
      .eq("id", id).eq("status", policy.status).select("id,status").maybeSingle()
    if (error) throw error
    if (!updated) return NextResponse.json({ error: "El registro cambió. Volvé a consultar." }, { status: 409 })
    await dispatchPowerMarketNotifications({ table: "caucion_policies", id: updated.id, status: next })
    return NextResponse.json({ ok: true, policy: updated, paid: false, emitted: false },
      { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("PowerMarket policy status failed", error)
    return NextResponse.json({ error: "No se pudo actualizar el registro" }, { status: 500 })
  }
}
