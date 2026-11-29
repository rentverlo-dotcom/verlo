import { NextResponse } from "next/server"

/**
 * Retired swipe-era endpoint. It accepted client-controlled actor identifiers
 * and performed privileged writes without verifying a VERLO session.
 * Modern VERLO matching and guarantor flows do not use this route.
 */
export async function POST() {
  return NextResponse.json(
    { ok: false, error: "LEGACY_ENDPOINT_DISABLED" },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  )
}
