import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { supabaseAdmin } from "@/lib/supabase/admin"
import { matchEmailHash, matchUnsubscribeUrl } from "@/lib/notifications/match-email-preferences"
import { personalizedMatchAccessUrl } from "@/lib/notifications/personalized-match-access"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const VALID_STATUSES = ["new", "reviewed", "contacted", "converted"]
const VALID_ADMIN_EMAILS = new Set(["juanoddone29@gmail.com", "juanmanueloddone74@gmail.com"])
const HEADERS = { "Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff" }

function csvCell(input: string): string {
  // Spreadsheet injection hardening, including whitespace-prefixed formulas.
  const unsafe = /^[\s\u0000-\u001f]*[=+@-]/u.test(input)
  const safe = (unsafe ? "'" : "") + input.replace(/[\r\n]+/g, " ").trim()
  return '"' + safe.replace(/"/g, '""') + '"'
}

export async function GET(req: NextRequest) {
  if (process.env.VERCEL_ENV !== "production" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "main" ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://bmgrpcqrdvwculrisasi.supabase.co") {
    return NextResponse.json({ ok: false }, { status: 404, headers: HEADERS })
  }
  const authorization = req.headers.get("authorization") || ""
  if (!authorization.startsWith("Bearer ")) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers: HEADERS })
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return NextResponse.json({ ok: false, error: "Auth unavailable" }, { status: 503, headers: HEADERS })
  const auth = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data: authData, error: authError } = await auth.auth.getUser(authorization.slice(7).trim())
  if (authError || !authData?.user || !VALID_ADMIN_EMAILS.has((authData.user.email || "").toLowerCase())) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403, headers: HEADERS })
  }
  try {
    // Never email here. This is an export for a separately authorized campaigns provider.
    // The query covers production's full match population, not a sample or just 100 rows.
    const [{ data: matches, error: matchError }, { data: leads, error: leadError }] = await Promise.all([
      supabaseAdmin.from("lead_matches").select("tenant_lead_id,owner_lead_id,status,score")
        .in("status", VALID_STATUSES).gte("score", 80).limit(3000),
      supabaseAdmin.from("lead_intake").select("id,email,full_name,role").limit(3000),
    ])
    if (matchError || leadError || !matches || !leads) throw new Error("Database query failed")
    if (matches.length === 3000 || leads.length === 3000) {
      return NextResponse.json({ ok: false, error: "Export limit reached; pagination required" }, { status: 409, headers: HEADERS })
    }
    const leadById = new Map(leads.map(l => [String(l.id), l]))
    const contacts = new Map<string, { email: string; name: string; roles: Set<string>; matches: number }>()
    for (const match of matches) {
      for (const [leadId, role] of [[match.tenant_lead_id, "tenant"], [match.owner_lead_id, "owner"]] as const) {
        const lead = leadById.get(String(leadId))
        const email = String(lead?.email || "").toLowerCase().trim()
        if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.endsWith("@example.com")) continue
        const fullName = String(lead?.full_name || "").trim()
        const firstName = fullName.split(/\s+/)[0] || "Hola"
        const current = contacts.get(email)
        if (current) {
          current.matches += 1
          current.roles.add(role)
          if (current.name === "Hola" && firstName !== "Hola") current.name = firstName
        } else {
          contacts.set(email, { email, name: firstName, roles: new Set([role]), matches: 1 })
        }
      }
    }
    // One service-role lookup for all opted-out recipients. Fail closed if it fails.
    const unique = Array.from(contacts.values()).sort((a, b) => a.email.localeCompare(b.email))
    const hashes = unique.map(p => matchEmailHash(p.email))
    const { data: preferences, error: preferenceError } = hashes.length
      ? await supabaseAdmin.from("verlo_email_preferences")
          .select("email_hash,match_emails_enabled")
          .in("email_hash", hashes)
      : { data: [], error: null }
    if (preferenceError || !preferences) throw new Error("Cannot verify unsubscribes")
    const blocked = new Set(preferences.filter(p => p.match_emails_enabled === false).map(p => p.email_hash))
    const eligible = unique.filter(p => !blocked.has(matchEmailHash(p.email)))
    const rows = [
      ["email", "nombre", "url_mi_verlo", "url_baja", "tipo", "coincidencias"].map(csvCell).join(","),
      ...eligible.map(p => [
        p.email, p.name, personalizedMatchAccessUrl(p.email),
        matchUnsubscribeUrl(p.email), [...p.roles].join("+"), String(p.matches),
      ].map(csvCell).join(",")),
    ]
    return new NextResponse("\uFEFF" + rows.join("\r\n"), {
      headers: {
        ...HEADERS,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="verlo-reactivacion-destinatarios.csv"',
      },
    })
  } catch {
    return NextResponse.json({ ok: false, error: "Could not safely prepare campaign export" }, { status: 503, headers: HEADERS })
  }
}
