import { NextRequest, NextResponse, after } from "next/server"
import { recordOperationalIncident } from "@/lib/monitoring/operational-incidents"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

/** Daily recovery, not the primary delivery mechanism.
 * Post-match emails are dispatched after each business action, immediately.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok:false, error:"Unauthorized" }, { status:401 })
  }
  if (process.env.VERCEL_ENV !== "production" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "main" ||
      process.env.VERLO_EMAIL_QUEUE_CAPTURE_ENABLED !== "true" ||
      process.env.VERLO_EMAIL_CUTOVER_APPROVED !== "true" ||
      process.env.VERLO_EMAIL_DISPATCH_ENABLED !== "true" ||
      process.env.VERLO_ZEPTO_EMAIL_LIVE !== "true") {
    return NextResponse.json({ ok:true, enabled:false, queued_only:true })
  }

  try {
    const response = await fetch("https://verlo.lat/api/admin/email-dispatch", {
      method: "POST",
      headers: { authorization:`Bearer ${secret}` },
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    })
    if (!response.ok) after(() => recordOperationalIncident("email_recovery_failure"))
    if (!response.ok) return NextResponse.json(
      { ok:false, error:"Email recovery dispatch failed" }, { status:503 }
    )
    // No recipient details or provider tokens in cron output.
    return NextResponse.json({ ok:true, enabled:true })
  } catch {
    after(() => recordOperationalIncident("email_recovery_failure"))
    return NextResponse.json({ ok:false, error:"Email recovery network failure" }, { status:503 })
  }
}
