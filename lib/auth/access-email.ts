import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

type Flow = 'login' | 'activation' | 'legacy_login' | 'legacy_intake'
type Status = 'requested' | 'accepted' | 'rejected' | 'rate_limited'
type AccessOptions = { shouldCreateUser: boolean; emailRedirectTo: string; data?: Record<string, unknown> }
type Attempt = { id: string; email: string; flow: Flow; requested_at: string; status: Status; resolved_at: string | null; error_code: string | null }
type Result = { ok: true } | { ok: false; status: number; error: string }

async function saveAttempt(db: SupabaseClient, attempt: Attempt) {
  try {
    const { error } = await db.from('verlo_auth_access_attempts').upsert(attempt, { onConflict: 'id' })
    if (error) console.warn('Auth access audit write failed', attempt.id, attempt.status)
  } catch {
    // The observability table must never prevent a valid user from logging in.
    console.warn('Auth access audit unavailable', attempt.id, attempt.status)
  }
}

function attemptFor(email: string, flow: Flow): Attempt {
  return { id: randomUUID(), email, flow, requested_at: new Date().toISOString(), status: 'requested', resolved_at: null, error_code: null }
}

export async function recordAccessLookupFailure(db: SupabaseClient, email: string, flow: Flow) {
  const attempt = attemptFor(email, flow)
  await saveAttempt(db, { ...attempt, status: 'rejected', resolved_at: new Date().toISOString(), error_code: 'lead_lookup_failed' })
}

export async function requestAccessEmail(db: SupabaseClient, email: string, options: AccessOptions, flow: Flow): Promise<Result> {
  const attempt = attemptFor(email, flow)
  await saveAttempt(db, attempt)
  let status: Status = 'accepted'
  let code: string | null = null
  try {
    const { error } = await db.auth.signInWithOtp({ email, options })
    if (error) {
      const providerCode = typeof error.code === 'string' && /^[a-z0-9_]{1,64}$/i.test(error.code) ? error.code : 'auth_error'
      const limited = error.status === 429 || providerCode === 'over_email_send_rate_limit' || providerCode === 'over_request_rate_limit'
      status = limited ? 'rate_limited' : 'rejected'
      code = providerCode
    }
  } catch {
    status = 'rejected'
    code = 'request_exception'
  }
  await saveAttempt(db, { ...attempt, status, error_code: code, resolved_at: new Date().toISOString() })
  if (status === 'accepted') return { ok: true }
  if (status === 'rate_limited') return { ok: false, status: 429, error: 'Alcanzamos un límite temporal de envío. Esperá antes de pedir otro enlace y abrí únicamente el último correo.' }
  return { ok: false, status: 502, error: 'No pudimos solicitar el envío del acceso. Intentá nuevamente más tarde o contactá a soporte.' }
}
