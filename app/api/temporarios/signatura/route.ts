import { NextRequest, NextResponse } from "next/server"
import { createHash } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { authorizeTemporaryWrite } from "@/lib/temporarios/write-auth"
import { signaturaEnvironment, signaturaContractCreationAllowed, temporarySignaturaReturnUrl } from "@/lib/signatura/availability"
import { createSignaturaDocument, getSignaturaDocument, getSignaturaSigningUrl } from "@/lib/signatura/client"
import { expectedSigners, resolveSignaturaSignerIds } from "@/lib/signatura/contract-identity"
import { kickTemporaryOperationalNotifications } from "@/lib/temporarios/dispatch-operational-notifications"
import { createTemporaryContractPdf, verifyTemporaryContractText } from "@/lib/temporarios/contract-pdf"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const reply = (data: object, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })

async function context(req: NextRequest, matchId: string) {
  if (!uuid.test(matchId)) return { error: reply({ ok: false, error: "Coincidencia inválida" }, 400) }
  const auth = await authorizeTemporaryWrite(req, "tenant")
  if ("error" in auth) return { error: reply({ ok: false, error: auth.error }, auth.status) }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return { error: reply({ ok: false, error: "Servicio no disponible" }, 503) }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: match, error: matchError } = await db.from("temporary_matches")
    .select("id,temporary_properties!inner(owner_user_id),temporary_demands!inner(tenant_user_id)")
    .eq("id", matchId).maybeSingle()
  if (matchError || !match) return { error: reply({ ok: false, error: "Expediente no encontrado" }, 404) }
  const prop = Array.isArray(match.temporary_properties) ? match.temporary_properties[0] : match.temporary_properties
  const demand = Array.isArray(match.temporary_demands) ? match.temporary_demands[0] : match.temporary_demands
  const ownerId = prop?.owner_user_id, tenantId = demand?.tenant_user_id
  if (!ownerId || !tenantId || ownerId === tenantId || ![ownerId, tenantId].includes(auth.userId))
    return { error: reply({ ok: false, error: "Sin acceso al expediente" }, 403) }
  const { data: reservation, error: reservationError } = await db.from("temporary_reservations")
    .select("id,status,agreed_terms_owner_at,agreed_terms_tenant_at").eq("match_id", matchId).maybeSingle()
  if (reservationError || !reservation) return { error: reply({ ok: false, error: "Reserva no disponible" }, 404) }
  const { data: contract, error: contractError } = await db.from("temporary_contracts")
    .select("id,status,version,document_text,document_sha256,owner_agreed_at,tenant_agreed_at,legal_data")
    .eq("reservation_id", reservation.id).maybeSingle()
  if (contractError || !contract) return { error: reply({ ok: false, error: "Contrato no disponible" }, 404) }
  const role = auth.userId === ownerId ? "owner" : "tenant"
  const legal = contract.legal_data as { owner?: { document?: string }, tenant?: { document?: string } } | null
  const terms = { owner_dni: legal?.owner?.document, tenant_dni: legal?.tenant?.document }
  return { db, auth, role, ownerId, tenantId, reservation, contract, terms }
}

function signingReady(c: { contract: { status: string; owner_agreed_at: string | null; tenant_agreed_at: string | null; document_text: string | null; document_sha256: string | null }; reservation: { status: string; agreed_terms_owner_at: string | null; agreed_terms_tenant_at: string | null } }) {
  const { contract, reservation } = c
  return contract.status === "agreed" && !!contract.owner_agreed_at &&
    !!contract.tenant_agreed_at && !!reservation.agreed_terms_owner_at &&
    !!reservation.agreed_terms_tenant_at &&
    ["fee_paid", "deposit_pending", "ready_to_block", "confirmed"].includes(reservation.status) &&
    typeof contract.document_text === "string" &&
    typeof contract.document_sha256 === "string" &&
    verifyTemporaryContractText(contract.document_text, contract.document_sha256)
}

/** GET exposes only the currently authenticated person's own signing link. */
export async function GET(req: NextRequest) {
  const c = await context(req, req.nextUrl.searchParams.get("matchId") || "")
  if ("error" in c) return c.error
  const { data: signing, error } = await c.db.from("signatura_temporary_contract_signings")
    .select("status,document_id,document_sha256,owner_signature_id,tenant_signature_id,owner_email,tenant_email")
    .eq("temporary_contract_id", c.contract.id).maybeSingle()
  if (error) return reply({ ok: false, error: "Firma no disponible" }, 503)
  if (!signing) {
    const eligible = signingReady(c)
    const enabled = Boolean(signaturaEnvironment()) && signaturaContractCreationAllowed() &&
      process.env.SIGNATURA_TEMPORARY_CONTRACT_ENABLED === "true"
    return reply({ ok: true, status: eligible && enabled ? "ready" : "blocked",
      reason: !eligible ? "contract_or_payment_pending" : !enabled ? "signature_not_enabled" : null, role: c.role })
  }
  const expectedEmail = c.role === "owner" ? signing.owner_email : signing.tenant_email
  if (c.auth.email !== expectedEmail)
    return reply({ ok: true, status: "blocked", role: c.role })
  if (!signingReady(c) || signing.document_sha256 !== c.contract.document_sha256)
    return reply({ ok: true, status: "blocked", role: c.role })
  if (signing.status === "completed") return reply({ ok: true, status: "completed", role: c.role })
  if (signing.status !== "pending" || !signing.document_id)
    return reply({ ok: true, status: "manual_review_required", role: c.role })
  if (!signaturaEnvironment()) return reply({ ok: true, status: "blocked", role: c.role })
  const signatureId = c.role === "owner" ? signing.owner_signature_id : signing.tenant_signature_id
  if (!signatureId) return reply({ ok: true, status: "manual_review_required", role: c.role })
  try {
    const signingUrl = await getSignaturaSigningUrl(signing.document_id, signatureId)
    return reply({ ok: true, status: "pending", signingUrl, role: c.role })
  } catch { return reply({ ok: false, error: "Signatura no disponible" }, 502) }
}

/** Explicit action from either party. Unique DB reservation prevents duplicate paid creations. */
export async function POST(req: NextRequest) {
  if (!signaturaEnvironment() || !signaturaContractCreationAllowed() ||
      process.env.SIGNATURA_TEMPORARY_CONTRACT_ENABLED !== "true")
    return reply({ ok: false, error: "Firma temporaria aún no habilitada" }, 503)
  const body = await req.json().catch(() => null)
  if (body?.acknowledged !== true || typeof body?.matchId !== "string")
    return reply({ ok: false, error: "Confirmación explícita requerida" }, 400)
  const c = await context(req, body.matchId)
  if ("error" in c) return c.error
  if (!signingReady(c)) return reply({ ok: false, error: "Falta aceptación, integridad o pago del contrato" }, 409)
  // First live document uses strict provider signer-ID mapping. A mismatch
  // fails closed and cannot create another billed document automatically.
  // Biometrics are independently certified during reconciliation, after actual provider proof.
  // Creation stays protected by the signer-ID mapping gate and billable-document uniqueness.
  const [ownerUser, tenantUser] = await Promise.all([c.db.auth.admin.getUserById(c.ownerId), c.db.auth.admin.getUserById(c.tenantId)])
  const emails = !ownerUser.error && !tenantUser.error && ownerUser.data.user?.email && tenantUser.data.user?.email
    ? { ownerEmail: ownerUser.data.user.email.trim().toLowerCase(), tenantEmail: tenantUser.data.user.email.trim().toLowerCase() } : null
  if (!emails) return reply({ ok: false, error: "Cuentas de firmantes no verificadas" }, 409)
  const specs = expectedSigners(emails.ownerEmail, emails.tenantEmail, c.terms)
  if (!specs || specs.length !== 2) return reply({ ok: false, error: "Datos DNI o correos inconsistentes" }, 409)
  const immutableText = c.contract.document_text
  if (typeof immutableText !== "string" || typeof c.contract.document_sha256 !== "string")
    return reply({ ok: false, error: "Documento contractual inválido" }, 409)
  // Validate external return URL BEFORE reserving the unique paid-document slot.
  // Otherwise invalid Preview configuration permanently traps a free attempt.
  let returnUrl: string
  try { returnUrl = temporarySignaturaReturnUrl() }
  catch { return reply({ ok: false, error: "Retorno de Signatura no configurado" }, 503) }
  const hash = createHash("sha256").update(immutableText, "utf8").digest("hex")
  if (hash !== c.contract.document_sha256)
    return reply({ ok: false, error: "Documento contractual modificado" }, 409)
  const { data: reserved, error: reserveError } = await c.db.from("signatura_temporary_contract_signings")
    .insert({ temporary_contract_id: c.contract.id, document_sha256: hash,
      owner_email: emails.ownerEmail, tenant_email: emails.tenantEmail,
      started_by_user_id: c.auth.userId, status: "reserved" }).select("id").single()
  if (reserveError || !reserved)
    return reply({ ok: false, error: "Ya hay un proceso de firma; revisá Mi VERLO" }, 409)
  try {
    const pdf = createTemporaryContractPdf({ documentText: immutableText,
      version: c.contract.version, sha256: hash, contractId: c.contract.id })
    const created = await createSignaturaDocument({
      title: signaturaEnvironment() === "production"
        ? "VERLO - Contrato de estadía temporaria" : "VERLO QA - Contrato de estadía temporaria",
      pdf,
      // Only the biometric DNI verification is required. VERLO owns all invitations.
      signatures: specs.map(s => ({ validations: { BI: "AR:" + s.dni } })),
      complete_url: returnUrl,
    })
    if (!uuid.test(created.id || "")) return reply({ ok: false, error: "Documento externo pendiente de recuperación manual" }, 503)
    const { data: linked, error: linkError } = await c.db.from("signatura_temporary_contract_signings")
      .update({ document_id: created.id, updated_at: new Date().toISOString() })
      .eq("id", reserved.id).eq("status", "reserved").is("document_id", null).select("id").maybeSingle()
    if (linkError || !linked) return reply({ ok: false, error: "Documento emitido; requiere recuperación manual" }, 503)
    const ids = await resolveSignaturaSignerIds(created, specs, getSignaturaDocument)
    if (!ids) {
      await c.db.from("signatura_temporary_contract_signings")
        .update({ status: "reconciliation_required", updated_at: new Date().toISOString() })
        .eq("id", reserved.id).eq("status", "reserved")
      return reply({ ok: false, error: "Firmantes sin vinculación verificable; requiere revisión" }, 503)
    }
    const { data: saved, error: saveError } = await c.db.from("signatura_temporary_contract_signings")
      .update({ owner_signature_id: ids[0], tenant_signature_id: ids[1],
        status: "pending", updated_at: new Date().toISOString() })
      .eq("id", reserved.id).eq("status", "reserved").eq("document_id", created.id)
      .select("id").maybeSingle()
    if (saveError || !saved) return reply({ ok: false, error: "Documento emitido; requiere recuperación manual" }, 503)
    // One existing Temporarios event feeds BOTH email and the push outbox.
    // Reservation/match identity is checked again by the delivery worker.
    // Unique keys avoid repeated alerts when the paid document is revisited.
    for (const [role, recipient] of [["owner", c.ownerId], ["tenant", c.tenantId]] as const) {
      const { error: notificationError } = await c.db.from("temporary_notification_outbox").insert({
        event_key: "temporary:signature_ready:" + c.contract.id + ":" + role,
        event_type: "temporary_action_required",
        reservation_id: c.reservation.id,
        recipient_user_id: recipient,
        recipient_role: role,
        payload: {
          match_id: body.matchId,
          action_text: "Validá tu identidad y firmá el contrato de estadía temporaria en Signatura",
        },
      })
      if (notificationError && notificationError.code !== "23505") {
        // The document is already billable; never re-create it because of an alert failure.
        console.error("Temporary signature notification enqueue failed", {
          role, code: notificationError.code || "unknown",
        })
      }
    }
    kickTemporaryOperationalNotifications()
    return reply({ ok: true, status: "pending" }, 201)
  } catch {
    return reply({ ok: false, error: "Resultado del proveedor incierto; no repetir el cargo" }, 503)
  }
}
