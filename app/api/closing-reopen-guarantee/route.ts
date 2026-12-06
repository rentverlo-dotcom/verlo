import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase/admin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const respond = (data: object, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })

/**
 * Owner-initiated revision of a previously accepted but UNSIGNED
 * personal-guarantor contract. A single database transaction preserves
 * the old contract and both consents before reopening the existing form.
 * Never touches tenant payment, price, approved dossier or Signatura credits.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const token = String(body?.token || "").trim()
    if (!/^[0-9a-f]{64}$/i.test(token) || body?.confirmed !== true)
      return respond({ ok: false, error: "Confirmación inválida" }, 400)

    const { data: access, error: accessError } = await supabaseAdmin
      .from("lead_contract_access_tokens")
      .select("contract_id,lead_id,role,revoked_at,expires_at")
      .eq("token", token).maybeSingle()
    if (accessError || !access || access.role !== "owner" || access.revoked_at ||
      (access.expires_at && new Date(access.expires_at).getTime() < Date.now()))
      return respond({ ok: false, error: "Acceso denegado" }, 403)

    const { data: contract, error: contractError } = await supabaseAdmin
      .from("lead_contracts")
      .select("id,status,owner_lead_id")
      .eq("id", access.contract_id).maybeSingle()
    if (contractError || !contract || contract.owner_lead_id !== access.lead_id)
      return respond({ ok: false, error: "Contrato no disponible" }, 404)

    const { data: changed, error } = await supabaseAdmin
      .rpc("verlo_reopen_agreed_contract_for_guarantee", { p_id: contract.id })
    if (error) {
      console.error("guarantor contract reopening failed", { code: error.code })
      return respond({ ok: false, error: "No pudimos reabrir el contrato de manera segura." }, 503)
    }
    if (changed !== true)
      return respond({ ok: false, error: "El contrato no reúne las condiciones para una nueva revisión. Comprobá que no haya firmas iniciadas." }, 409)

    return respond({
      ok: true,
      status: "draft",
      message: "Versión anterior conservada. Generá el contrato corregido y solicitá nuevamente las aceptaciones de las partes.",
    })
  } catch {
    return respond({ ok: false, error: "No pudimos verificar esta solicitud" }, 503)
  }
}
