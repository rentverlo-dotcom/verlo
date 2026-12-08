import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { economicTermsComplete } from "@/lib/contracts/closing-guidance"
import { notifyLeadOnce } from "@/lib/lead-notifications"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const fields = [
  "monthly_price", "deposit", "start_date", "end_date",
  "adjustment_method", "expenses", "services", "payment_method",
  "payment_details", "guarantee_type", "guarantee_details",
  "pets_policy", "insurance_terms", "special_conditions",
] as const

function reply(body: object, status = 200) {
  return NextResponse.json(body, {
    status, headers: { "Cache-Control": "no-store" },
  })
}

/**
 * Save a PRIVATE, owner-only economic-form draft without producing a contract,
 * activating guarantees, charging payment, or sending notifications.
 * Only a draft contract with no existing generated content may be updated.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const token = typeof body?.token === "string" ? body.token.trim() : ""
    const proposed = body?.draft
    const finalize = body?.finalize === true
    if (token.length < 20 || token.length > 300 ||
        !proposed || typeof proposed !== "object" || Array.isArray(proposed))
      return reply({ ok: false, error: "Borrador inválido." }, 400)

    const draft: Record<string, string> = {}
    for (const field of fields) {
      const value = proposed[field]
      if (typeof value !== "string" || value.length > 5000)
        return reply({ ok: false, error: "Revisá los datos del borrador." }, 400)
      draft[field] = field === "guarantee_type" || field === "guarantee_details" ? "" : value
    }
    if (JSON.stringify(draft).length > 30000)
      return reply({ ok: false, error: "Borrador demasiado extenso." }, 400)
    if (finalize && !economicTermsComplete(draft))
      return reply({ ok: false, error: "Completá alquiler, depósito, fechas y actualización para finalizar tus condiciones." }, 400)
    if(finalize && ["expenses","services","payment_method","pets_policy","insurance_terms"]
      .some(key=>!draft[key]?.trim()))
      return reply({ok:false,error:"Completá los campos de gastos, servicios, pago, mascotas y seguro antes de finalizar."},400)

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return reply({ ok: false, error: "Servicio no disponible." }, 503)
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: access, error: accessError } = await db
      .from("lead_contract_access_tokens")
      .select("contract_id,lead_id,role,expires_at,revoked_at")
      .eq("token", token).maybeSingle()
    if (accessError || !access || access.role !== "owner" || access.revoked_at ||
        (access.expires_at && Date.parse(access.expires_at) < Date.now()))
      return reply({ ok: false, error: "Acceso al cierre no autorizado." }, 403)

    // A tenant or a different owner must never mutate this contract.
    // Optimistic timestamp matching prevents clobbering concurrent legal saves.
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: contract, error: loadError } = await db
        .from("lead_contracts")
        .select("id,owner_lead_id,tenant_lead_id,status,content,terms_json,updated_at")
        .eq("id", access.contract_id).maybeSingle()
      if (loadError || !contract) return reply({ ok: false, error: "Contrato no disponible." }, 404)
      if (contract.owner_lead_id !== access.lead_id)
        return reply({ ok: false, error: "Este cierre no corresponde al propietario." }, 403)
      if (contract.status !== "draft" || contract.content)
        return reply({ ok: false, error: "Este contrato ya no admite borradores." }, 409)

      const current = contract.terms_json &&
        typeof contract.terms_json === "object" && !Array.isArray(contract.terms_json)
          ? contract.terms_json as Record<string, unknown> : {}
      if (JSON.stringify(current.owner_economic_draft) === JSON.stringify(draft) &&
          (!finalize || (current.owner_economic_finalized_at &&
            economicTermsComplete(current.owner_economic_draft))))
        return reply({ ok: true, saved: true, finalized: Boolean(current.owner_economic_finalized_at), unchanged: true })

      const unchanged = JSON.stringify(current.owner_economic_draft) === JSON.stringify(draft)
      const finalizedAt = finalize ? new Date().toISOString()
        : unchanged ? current.owner_economic_finalized_at || null : null

      const { data: saved, error: saveError } = await db
        .from("lead_contracts")
        .update({
          terms_json: {
            ...current, owner_economic_draft: draft,
            owner_economic_finalized_at: finalizedAt,
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", contract.id)
        .eq("status", "draft")
        .is("content", null)
        .eq("updated_at", contract.updated_at)
        .select("id").maybeSingle()
      if (saveError) return reply({ ok: false, error: "No pudimos guardar el borrador." }, 503)
      if (saved) {
        // Distinct paths for EVERY traditional contract: PowerMarket caucion
        // never asks the tenant to invite a personal guarantor.
        // A saved draft is not a handoff. First finalize only, one event key.
        if (finalize && !current.owner_economic_finalized_at) {
          try {
            const { data: caucionApplications, error: caucionError } = await db
              .from("caucion_applications")
              .select("id,status")
              .eq("tenant_lead_id", contract.tenant_lead_id)
              .not("status", "in", "(draft,withdrawn,expired)")
              .order("created_at", { ascending: false }).limit(2)
            if (caucionError) throw caucionError
            // If insurance selection is ambiguous, do not send a misleading
            // personal-guarantor CTA.
            if ((caucionApplications || []).length > 1)
              throw new Error("Ambiguous active caucion applications")
            const hasCaucion = Boolean(caucionApplications?.length)
            let shouldNotify = hasCaucion
            if (!hasCaucion) {
              const { data: guarantors, error: guarantorError } = await db
                .from("contract_guarantors").select("id")
                .eq("lead_contract_id", contract.id).limit(1)
              if (guarantorError) throw guarantorError
              shouldNotify = !guarantors?.length
            }
            if (shouldNotify) {
              await notifyLeadOnce({
                eventKey: "owner_conditions_completed:tenant:" + contract.id,
                eventType: "owner_conditions_completed",
                leadId: contract.tenant_lead_id,
                entityType: "contract", entityId: contract.id,
                title: "VERLO · El propietario completó sus condiciones",
                body: hasCaucion
                  ? "El propietario completó las condiciones. Tu garantía se gestiona con PowerMarket; entrá a Mi VERLO para completar tus datos legales y seguir la preparación del contrato. No necesitás invitar un garante."
                  : "Tu alquiler está avanzando. Invitá a tu garante desde Mi VERLO para continuar.",
                url: "/mi-verlo",
              })
            }
          } catch (error) {
            console.error("Closing handoff notification failed", error)
          }
        }
        return reply({ ok: true, saved: true, finalized: finalize })
      }
    }
    return reply({ ok: false, error: "Los datos cambiaron. Actualizá el cierre antes de guardar." }, 409)
  } catch (error) {
    console.error("closing-economic-draft error:", error)
    return reply({ ok: false, error: "No pudimos guardar las condiciones." }, 503)
  }
}
