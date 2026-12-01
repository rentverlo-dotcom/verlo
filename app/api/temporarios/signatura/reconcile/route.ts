import { NextRequest, NextResponse } from "next/server"
import { createHash } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { authorizeTemporaryWrite } from "@/lib/temporarios/write-auth"
import { expectedSigners, biometricDniMatches } from "@/lib/signatura/contract-identity"
import { getSignaturaDocument, getSignaturaBiometrics, downloadSignaturaEvidence } from "@/lib/signatura/client"
import { verifyTemporaryContractText } from "@/lib/temporarios/contract-pdf"
import { signaturaEnvironment } from "@/lib/signatura/availability"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const reply = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } })

/** Read-only verification until all signers and evidence are proven; never trust webhook alone. */
export async function POST(req: NextRequest) {
  if (!signaturaEnvironment()) return reply({ ok: false, error: "No disponible" }, 503)
  const auth = await authorizeTemporaryWrite(req, "tenant")
  if ("error" in auth) return reply({ ok: false, error: auth.error }, auth.status)
  const body = await req.json().catch(() => null)
  if (!uuid.test(body?.matchId || "")) return reply({ ok: false, error: "Coincidencia inválida" }, 400)
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return reply({ ok: false, error: "Servicio no disponible" }, 503)
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: match } = await db.from("temporary_matches")
    .select("temporary_properties!inner(owner_user_id),temporary_demands!inner(tenant_user_id)")
    .eq("id", body.matchId).maybeSingle()
  const owner = Array.isArray(match?.temporary_properties) ? match.temporary_properties[0] : match?.temporary_properties
  const tenant = Array.isArray(match?.temporary_demands) ? match.temporary_demands[0] : match?.temporary_demands
  if (!owner?.owner_user_id || !tenant?.tenant_user_id ||
      ![owner.owner_user_id, tenant.tenant_user_id].includes(auth.userId))
    return reply({ ok: false, error: "Sin acceso al expediente" }, 403)
  const { data: reservation } = await db.from("temporary_reservations")
    .select("id").eq("match_id", body.matchId).maybeSingle()
  if (!reservation) return reply({ ok: false, error: "Reserva no encontrada" }, 404)
  const { data: contract } = await db.from("temporary_contracts")
    .select("id,status,document_text,document_sha256,legal_data")
    .eq("reservation_id", reservation.id).maybeSingle()
  if (!contract) return reply({ ok: false, error: "Contrato no disponible" }, 404)
  const { data: record, error } = await db.from("signatura_temporary_contract_signings")
    .select("id,status,document_id,document_sha256,owner_signature_id,tenant_signature_id")
    .eq("temporary_contract_id", contract.id).maybeSingle()
  if (error) return reply({ ok: false, error: "Registro de firmas no disponible" }, 503)
  if (!record) return reply({ ok: true, status: "not_started" })
  if (record.status === "completed") return reply({ ok: true, status: "completed" })
  if (record.status !== "pending" || !record.document_id ||
      !record.owner_signature_id || !record.tenant_signature_id)
    return reply({ ok: false, error: "Reconciliación manual requerida" }, 409)
  if (contract.status !== "agreed" || !verifyTemporaryContractText(contract.document_text || "", record.document_sha256) ||
      record.document_sha256 !== contract.document_sha256)
    return reply({ ok: false, error: "Versión contractual modificada" }, 409)
  const signatures = [record.owner_signature_id, record.tenant_signature_id]
  const { data: events, error: eventsError } = await db.from("signatura_webhook_events")
    .select("signature_id").eq("document_id", record.document_id)
    .eq("notification_action", "DS").in("signature_id", signatures)
  if (eventsError) return reply({ ok: false, error: "Evidencias webhook no disponibles" }, 503)
  if (!signatures.every(id => (events || []).some(event => event.signature_id === id)))
    return reply({ ok: true, status: "pending", reason: "signer_webhook_pending" })
  if (process.env.SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED !== "true")
    return reply({ ok: true, status: "pending", reason: "identity_binding_certification_pending" })
  const [ownerUser, tenantUser] = await Promise.all([
    db.auth.admin.getUserById(owner.owner_user_id), db.auth.admin.getUserById(tenant.tenant_user_id),
  ])
  const legal = contract.legal_data as { owner?: { document?: string }, tenant?: { document?: string } } | null
  const expected = expectedSigners(ownerUser.data.user?.email || "", tenantUser.data.user?.email || "",
    { owner_dni: legal?.owner?.document, tenant_dni: legal?.tenant?.document })
  if (!expected || expected.length !== 2) return reply({ ok: false, error: "Identidad contractual no verificable" }, 409)
  let pdf: Buffer, certificate: Buffer, evidence: Buffer
  try {
    const doc = await getSignaturaDocument(record.document_id)
    if (doc.id !== record.document_id || doc.status !== "CO")
      return reply({ ok: true, status: "pending", reason: "provider_not_completed" })
    for (let i = 0; i < 2; i++) {
      const id = signatures[i]
      const signer = doc.signatures?.find(s => s.id === id)
      const bi = (signer as typeof signer & { validations?: { BI?: { validated?: boolean } } })?.validations?.BI
      if (signer?.status !== "CO" || bi?.validated !== true)
        return reply({ ok: true, status: "pending", reason: "biometrics_not_confirmed" })
      if (!biometricDniMatches(await getSignaturaBiometrics(id), expected[i].dni))
        return reply({ ok: false, error: "DNI no coincide con contrato" }, 409)
    }
    ;[pdf, certificate, evidence] = await Promise.all([
      downloadSignaturaEvidence(record.document_id, "document"),
      downloadSignaturaEvidence(record.document_id, "pdf-certificate"),
      downloadSignaturaEvidence(record.document_id, "zipfile"),
    ])
  } catch { return reply({ ok: false, error: "Signatura no disponible para verificar" }, 502) }
  const max = 50 * 1024 * 1024
  if (pdf.length < 100 || pdf.length > max || !pdf.subarray(0, 5).equals(Buffer.from("%PDF-")) ||
      certificate.length < 100 || certificate.length > max ||
      !certificate.subarray(0, 5).equals(Buffer.from("%PDF-")) ||
      evidence.length < 100 || evidence.length > max ||
      !evidence.subarray(0, 2).equals(Buffer.from("PK")))
    return reply({ ok: false, error: "Evidencia firmada inválida" }, 502)
  const path = "signatura/temporarios/" + contract.id + "/" + record.document_id + "-signed.pdf"
  const artifacts = [
    { path, content: pdf, contentType: "application/pdf" },
    { path: "signatura/temporarios/" + contract.id + "/" + record.document_id + "-certificate.pdf",
      content: certificate, contentType: "application/pdf" },
    { path: "signatura/temporarios/" + contract.id + "/" + record.document_id + "-evidence.zip",
      content: evidence, contentType: "application/zip" },
  ]
  for (const item of artifacts) {
    const bucket = db.storage.from("private-documents")
    const { error: uploadError } = await bucket.upload(item.path, item.content,
      { contentType: item.contentType, upsert: false })
    if (uploadError) {
      const { data: existing, error: readError } = await bucket.download(item.path)
      if (readError || !existing) return reply({ ok: false, error: "Archivo privado no disponible" }, 503)
      const saved = Buffer.from(await existing.arrayBuffer())
      const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex")
      if (digest(saved) !== digest(item.content)) return reply({ ok: false, error: "Conflicto de evidencia" }, 409)
    }
  }
  const { data: updated, error: updateError } = await db.from("signatura_temporary_contract_signings")
    .update({ status: "completed", completed_at: new Date().toISOString(),
      archived_pdf_key: path, updated_at: new Date().toISOString() })
    .eq("id", record.id).eq("status", "pending").eq("document_sha256", record.document_sha256)
    .eq("document_id", record.document_id).select("id").maybeSingle()
  if (updateError) return reply({ ok: false, error: "Archivo listo; actualización pendiente" }, 503)
  return reply({ ok: true, status: updated ? "completed" : "already_processed" })
}
