import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { authorizeTemporaryWrite } from "@/lib/temporarios/write-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const fail = (status: number, error: string) =>
  NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store" } })

/** Never issue a public signed URL. Serve only an authenticated party's archived PDF. */
export async function GET(req: NextRequest) {
  const matchId = req.nextUrl.searchParams.get("matchId") || ""
  if (!uuid.test(matchId)) return fail(400, "Coincidencia inválida")
  const auth = await authorizeTemporaryWrite(req, "tenant")
  if ("error" in auth) return fail(auth.status, auth.error)
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return fail(503, "Servicio no disponible")
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: match } = await db.from("temporary_matches")
    .select("temporary_properties!inner(owner_user_id),temporary_demands!inner(tenant_user_id)")
    .eq("id", matchId).maybeSingle()
  const owner = Array.isArray(match?.temporary_properties) ? match.temporary_properties[0] : match?.temporary_properties
  const tenant = Array.isArray(match?.temporary_demands) ? match.temporary_demands[0] : match?.temporary_demands
  if (!owner?.owner_user_id || !tenant?.tenant_user_id ||
      ![owner.owner_user_id, tenant.tenant_user_id].includes(auth.userId))
    return fail(403, "Sin acceso al contrato")
  const { data: reservation } = await db.from("temporary_reservations")
    .select("id").eq("match_id", matchId).maybeSingle()
  if (!reservation) return fail(404, "Reserva no encontrada")
  const { data: contract } = await db.from("temporary_contracts")
    .select("id").eq("reservation_id", reservation.id).maybeSingle()
  if (!contract) return fail(404, "Contrato no encontrado")
  const { data: signing } = await db.from("signatura_temporary_contract_signings")
    .select("status,archived_pdf_key").eq("temporary_contract_id", contract.id).maybeSingle()
  if (signing?.status !== "completed" || !signing.archived_pdf_key ||
      !signing.archived_pdf_key.startsWith("signatura/temporarios/" + contract.id + "/") ||
      !signing.archived_pdf_key.endsWith("-signed.pdf"))
    return fail(404, "Contrato firmado todavía no disponible")
  const { data: file, error } = await db.storage.from("private-documents").download(signing.archived_pdf_key)
  if (error || !file) return fail(503, "Documento firmado no disponible")
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes.length < 100 || bytes.length > 50 * 1024 * 1024 ||
      Buffer.from(bytes.subarray(0, 5)).toString("ascii") !== "%PDF-")
    return fail(503, "Documento firmado inválido")
  return new NextResponse(bytes, { status: 200, headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": 'attachment; filename="verlo-temporarios-firmado.pdf"',
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
  } })
}
