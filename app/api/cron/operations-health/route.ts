import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase/admin"
import {
  recordOperationalIncident,
  recoverOperationalIncidentAlerts,
  type OperationalIncidentCategory,
} from "@/lib/monitoring/operational-incidents"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

/** Read-only inspection of real operational queues. Never sends customer emails,
 * pushes, contracts, invoices or provider requests.
 * Hobby runs at most daily; event-triggered incident alerts are immediate.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  if (process.env.VERCEL_ENV !== "production" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "main") {
    return NextResponse.json({ ok: true, enabled: false })
  }

  const cutoff = new Date(Date.now() - 45 * 60_000).toISOString()
  const results: Array<{ category: OperationalIncidentCategory; affected: boolean }> = []
  const checks: Array<{
    table: string; category: OperationalIncidentCategory; statuses: string[];
  }> = [
    { table: "verlo_email_outbox", category: "email_outbox_stalled",
      statuses: ["pending", "processing", "failed", "unknown"] },
    { table: "temporary_notification_outbox", category: "temporary_outbox_stalled",
      statuses: ["pending", "processing", "failed"] },
  ]

  for (const check of checks) {
    const { data, error } = await supabaseAdmin.from(check.table)
      .select("id").in("status", check.statuses)
      .lt("created_at", cutoff).limit(1)
    if (error) {
      console.error("VERLO monitor queue lookup failed", { table: check.table, code: error.code })
      return NextResponse.json({ ok: false, error: "Monitoring database unavailable" }, { status: 503 })
    }
    const affected = !!data?.length
    results.push({ category: check.category, affected })
    if (affected) await recordOperationalIncident(check.category)
  }

  // A pending signature is not automatically a bug: signers may take days.
  // Only explicit manual-reconciliation failures trigger an operational alarm.
  const [traditional, temporary] = await Promise.all([
    supabaseAdmin.from("signatura_contract_signings").select("id")
      .eq("status", "reconciliation_required").limit(1),
    supabaseAdmin.from("signatura_temporary_contract_signings").select("id")
      .eq("status", "reconciliation_required").limit(1),
  ])
  if (traditional.error || temporary.error) {
    console.error("VERLO monitor signing lookup failed", {
      traditional: traditional.error?.code || null,
      temporary: temporary.error?.code || null,
    })
    return NextResponse.json({ ok: false, error: "Monitoring database unavailable" }, { status: 503 })
  }
  const stalled = !!traditional.data?.length || !!temporary.data?.length
  results.push({ category: "signature_evidence_stalled", affected: stalled })
  if (stalled) await recordOperationalIncident("signature_evidence_stalled")

  await recoverOperationalIncidentAlerts()
  return NextResponse.json({
    ok: true, checked: results.length,
    incidents: results.filter(x => x.affected).map(x => x.category),
  }, { headers: { "Cache-Control": "no-store" } })
}
