import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js"
import { signaturaEnvironment } from "@/lib/signatura/availability"

/**
 * One verified Auth account owns one Signatura identity, regardless of
 * its current role: tenant, owner or guarantor.
 * Never derive identity from a client-supplied role, email or lead ID.
 */
export async function requireSignaturaPerson(token: string): Promise<{
  user: User
  db: SupabaseClient
} | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!signaturaEnvironment() || !url || !anon || !secret || !token) return null
  const auth = createClient(url, anon, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data: { user }, error } = await auth.auth.getUser(token)
  if (error || !user?.id || !user.email || !user.email_confirmed_at) return null
  const db = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } })
  return { user, db }
}

export function getSignaturaBearer(request: Request): string | null {
  return request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1] || null
}
