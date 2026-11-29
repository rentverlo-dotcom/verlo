import { NextResponse } from "next/server"

export const runtime = "nodejs"

/**
 * The matching engine may discover multiple properties/candidates at once.
 * Do NOT notify once per matched row: VERLO sends one recipient-level digest
 * per day from /api/cron/match-digest. This endpoint is called by lead intake
 * for compatibility and intentionally performs no customer lookup or delivery.
 *
 * All post-match actions (interest, verification, documents, signing, payments)
 * remain separate event-driven notifications.
 */
export async function POST(request: Request) {
  const payload = await request.json().catch(() => null) as { match_id?: unknown } | null
  const matchId = payload?.match_id
  if (typeof matchId !== "string" || !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(matchId)) {
    return NextResponse.json({ ok: false, error: "Invalid match_id" }, { status: 400 })
  }

  return NextResponse.json({
    ok: true,
    match_id: matchId,
    queued_for_daily_digest: true,
    notifications: {
      tenant: { ok: true, mode: "daily_digest", immediate_send: false },
      owner: { ok: true, mode: "daily_digest", immediate_send: false },
    },
  }, { headers: { "Cache-Control": "no-store" } })
}
