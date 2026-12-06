import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase/admin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const response = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } })

/** Final congratulations require a complete, archived, verified Signatura contract.
 * Agreement, rental row, and a browser callback are NOT proof of signature.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const token = String(body?.token || "").trim()
  if (!/^[a-f0-9]{64}$/i.test(token)) return response({ ok: false }, 400)
  const { data: access, error: accessError } = await supabaseAdmin
    .from("lead_contract_access_tokens")
    .select("contract_id,lead_id,role,revoked_at,expires_at")
    .eq("token", token).maybeSingle()
  if (accessError || !access || !["owner","tenant"].includes(access.role) ||
    access.revoked_at || (access.expires_at && new Date(access.expires_at).getTime() < Date.now()))
    return response({ ok: false }, 403)
  const { data: contract, error: contractError } = await supabaseAdmin
    .from("lead_contracts").select("id,owner_lead_id,tenant_lead_id,owner_agreed_at,tenant_agreed_at")
    .eq("id", access.contract_id).maybeSingle()
  if (contractError || !contract ||
    contract[access.role === "owner" ? "owner_lead_id" : "tenant_lead_id"] !== access.lead_id)
    return response({ ok: false }, 404)
  const { data: signed, error: signedError } = await supabaseAdmin
    .from("signatura_contract_signings")
    .select("status,document_id,completed_at,archived_pdf_key,guarantor_email,guarantor_signature_id")
    .eq("lead_contract_id", contract.id).maybeSingle()
  if (signedError) return response({ ok: false }, 503)
  const { data: rentals, error: rentalError } = await supabaseAdmin
    .from("rentals").select("status,activated_at").eq("lead_contract_id", contract.id).limit(1)
  if (rentalError) return response({ ok: false }, 503)
  const rental = rentals?.[0]
  const completed = Boolean(contract.owner_agreed_at && contract.tenant_agreed_at &&
    signed?.status === "completed" && signed.document_id && signed.completed_at &&
    signed.archived_pdf_key?.startsWith(`signatura/contracts/${contract.id}/`) &&
    signed.archived_pdf_key.endsWith("-signed.pdf") &&
    (!signed.guarantor_email || signed.guarantor_signature_id) &&
    rental?.status === "active" && rental.activated_at)
  return response({ ok: true, signed: completed })
}
