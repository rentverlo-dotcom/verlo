import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase/admin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function reply(data: Record<string, unknown>, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })
}

/** Tenant-only reconciliation. Never trust Mercado Pago redirect parameters.
 * Only the merchant API's verified approved transaction unlocks the contract.
 * This does NOT create a payment or checkout, and never charges again.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const token = String(body?.token || "").trim()
    if (!/^[a-f0-9]{64}$/i.test(token)) return reply({ ok: false, error: "Acceso inválido" }, 400)

    const { data: access, error: accessError } = await supabaseAdmin
      .from("lead_contract_access_tokens")
      .select("contract_id,lead_id,role,revoked_at,expires_at")
      .eq("token", token).maybeSingle()
    if (accessError || !access || access.role !== "tenant" || access.revoked_at ||
      (access.expires_at && new Date(access.expires_at).getTime() < Date.now()))
      return reply({ ok: false, error: "No autorizado" }, 403)

    const { data: contract, error: contractError } = await supabaseAdmin
      .from("lead_contracts").select("id,lead_match_id,tenant_lead_id")
      .eq("id", access.contract_id).maybeSingle()
    if (contractError || !contract || contract.tenant_lead_id !== access.lead_id)
      return reply({ ok: false, error: "Contrato no disponible" }, 404)

    const { data: match, error: matchError } = await supabaseAdmin
      .from("lead_matches").select("id,tenant_paid_at,tenant_lead_id")
      .eq("id", contract.lead_match_id).maybeSingle()
    if (matchError || !match || match.tenant_lead_id !== access.lead_id)
      return reply({ ok: false, error: "Operación no disponible" }, 404)
    if (match.tenant_paid_at) return reply({ ok: true, status: "approved", already_paid: true })

    const { data: attempts, error: attemptsError } = await supabaseAdmin
      .from("lead_payments")
      .select("id,amount,currency,status,provider,provider_payment_id,approved_at")
      .eq("lead_contract_id", contract.id).eq("lead_match_id", match.id)
      .eq("tenant_lead_id", access.lead_id).eq("provider", "mercadopago")
      .order("created_at", { ascending: false }).limit(10)
    if (attemptsError) throw attemptsError
    const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN
    if (!accessToken) return reply({ ok: false, error: "Mercado Pago no disponible" }, 503)

    for (const attempt of attempts || []) {
      if (attempt.status === "approved" && attempt.approved_at) {
        // Payment already verified and recorded: repair the missing match marker.
        const result = await supabaseAdmin.from("lead_matches")
          .update({ tenant_paid_at: attempt.approved_at })
          .eq("id", match.id).eq("tenant_lead_id", access.lead_id)
          .is("tenant_paid_at", null)
        if (result.error) throw result.error
        return reply({ ok: true, status: "approved", repaired: true })
      }

      // Search only THIS attempt's external_reference, using the merchant credentials.
      const searchUrl = new URL("https://api.mercadopago.com/v1/payments/search")
      searchUrl.searchParams.set("external_reference", attempt.id)
      searchUrl.searchParams.set("sort", "date_created")
      searchUrl.searchParams.set("criteria", "desc")
      searchUrl.searchParams.set("limit", "10")
      const searchResponse = await fetch(searchUrl, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        cache: "no-store",
      })
      if (!searchResponse.ok) {
        console.error("mp reconciliation lookup failed", searchResponse.status)
        return reply({ ok: false, error: "No se pudo consultar la acreditación en Mercado Pago. No vuelvas a pagar." }, 502)
      }
      const search = await searchResponse.json().catch(() => null)
      const candidates: unknown[] = Array.isArray(search?.results) ? search.results : []
      for (const result of candidates) {
        if (!result || typeof result !== "object") continue
        const summary = result as Record<string, unknown>
        if (summary.status !== "approved" || !summary.id) continue

        // Fetch the exact MP payment from its trusted API, not the browser return.
        const paymentResponse = await fetch(
          `https://api.mercadopago.com/v1/payments/${encodeURIComponent(String(summary.id))}`,
          { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
        )
        if (!paymentResponse.ok) continue
        const mp = await paymentResponse.json().catch(() => null)
        if (!mp || mp.status !== "approved" ||
          String(mp.external_reference || "") !== attempt.id ||
          String(mp.currency_id || "") !== attempt.currency ||
          Number(mp.transaction_amount) !== Number(attempt.amount) ||
          (attempt.provider_payment_id && String(mp.id) !== attempt.provider_payment_id)) continue

        const approvedAt = String(mp.date_approved || new Date().toISOString())
        const { error: updateError } = await supabaseAdmin.from("lead_payments")
          .update({
            status: "approved", provider_payment_id: String(mp.id),
            approved_at: approvedAt, raw_payload: mp,
            updated_at: new Date().toISOString(),
          }).eq("id", attempt.id).neq("status", "approved")
        if (updateError) throw updateError

        const { error: markError } = await supabaseAdmin.from("lead_matches")
          .update({ tenant_paid_at: approvedAt })
          .eq("id", match.id).eq("tenant_lead_id", access.lead_id)
          .is("tenant_paid_at", null)
        if (markError) throw markError

        return reply({ ok: true, status: "approved", reconciled: true })
      }
    }
    return reply({ ok: true, status: "pending" })
  } catch (error) {
    console.error("mp reconciliation error", error)
    return reply({ ok: false, error: "No pudimos verificar el cobro. No vuelvas a pagar." }, 503)
  }
}
