import { NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase/admin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Check the current browser's push endpoint for the exact authorized rental lead.
// A shared device can contain multiple VERLO accounts: never say "active" for another lead.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  const token = typeof body?.token === "string" ? body.token.trim() : ""
  const role = body?.role
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : ""
  if (!token || !endpoint || !["tenant", "owner"].includes(role))
    return NextResponse.json({ok:false,error:"Invalid status request"}, {status:400})

  let leadId: string | null = null
  let revokedAt: string | null = null
  let expiresAt: string | null = null
  if (role === "tenant") {
    const { data, error } = await supabaseAdmin.from("tenant_matches_access_tokens")
      .select("tenant_lead_id,revoked_at,expires_at").eq("token",token).maybeSingle()
    if (error || !data) return NextResponse.json({ok:false,error:"Invalid tenant access"},{status:403})
    leadId = data.tenant_lead_id
    revokedAt = data.revoked_at
    expiresAt = data.expires_at
  } else {
    const { data, error } = await supabaseAdmin.from("owner_candidates_access_tokens")
      .select("owner_lead_id,revoked_at,expires_at").eq("token",token).maybeSingle()
    if (error || !data) return NextResponse.json({ok:false,error:"Invalid owner access"},{status:403})
    leadId = data.owner_lead_id
    revokedAt = data.revoked_at
    expiresAt = data.expires_at
  }
  if (!leadId || revokedAt || (expiresAt && Date.parse(expiresAt) < Date.now()))
    return NextResponse.json({ok:false,error:"Invalid or expired access"}, {status:403})

  const { data: subscription, error: subError } = await supabaseAdmin
    .from("push_subscriptions").select("lead_id,role,revoked_at")
    .eq("endpoint", endpoint).maybeSingle()
  if (subError) return NextResponse.json({ok:false,error:"Push status unavailable"}, {status:503})

  return NextResponse.json({
    ok:true,
    active:Boolean(subscription && !subscription.revoked_at &&
      subscription.lead_id === leadId && subscription.role === role),
  }, {headers:{"Cache-Control":"no-store"}})
}
