import { createClient } from "@supabase/supabase-js"
import type { NextRequest } from "next/server"
import { signaturaEnvironment } from "@/lib/signatura/availability"

/**
 * Contract signers (owner, tenant, or an accepted guarantor) authenticate using
 * their own Supabase account. The optional guarantor enrollment flags must not
 * block ordinary tenant/owner signatures.
 *
 * Contract and signer-specific authorization is enforced independently by
 * loadSignaturaContractParticipants. No service-role secret reaches the client.
 */
export async function requireSignaturaContractActor(request: NextRequest) {
  if (!signaturaEnvironment()) return null
  const bearer = request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1]
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!bearer || !url || !anon || !service) return null

  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: { user }, error } = await auth.auth.getUser(bearer)
  if (error || !user?.email_confirmed_at || !user.email) return null

  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
  return { user, email: user.email.trim().toLowerCase(), db }
}
