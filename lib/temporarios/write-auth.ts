
import { createClient } from "@supabase/supabase-js"

type Role = "owner" | "tenant"

type AuthResult =
  | { ok: true; userId: string; email: string }
  | { ok: false; status: number; error: string }

/**
 * Autorización permanente de VERLO Temporarios.
 *
 * - Solo se habilita en el Preview autorizado o en producción
 *   cuando Temporarios esté expresamente habilitado.
 * - Verifica la identidad mediante Supabase Auth.
 * - No utiliza listas manuales de usuarios QA.
 * - Cada endpoint o RPC debe verificar que el usuario tenga
 *   permiso para operar sobre el recurso solicitado.
 */
export async function authorizeTemporaryWrite(
  request: Request,
  _role: Role
): Promise<AuthResult> {
  const isPreview =
    process.env.VERCEL_ENV === "preview" &&
    process.env.VERCEL_GIT_COMMIT_REF === "feature/temporarios"

  const isProduction =
    process.env.VERCEL_ENV === "production" &&
    process.env.TEMPORARY_PUBLIC_ENABLED === "true"

  // Isolated E2E: two real Supabase Auth accounts in QA DB, exclusively
  // synthetic example.com emails. This does not enable customer writes.
  const isQa = process.env.VERCEL_ENV === "preview" &&
    (process.env.VERCEL_GIT_COMMIT_REF === "qa/verlo-e2e" ||
      (process.env.VERCEL_GIT_COMMIT_REF === "fix/temporarios-signatura-contracts" &&
       process.env.SIGNATURA_QA_ENABLED === "true")) &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === "https://anptswspguyotnasoacq.supabase.co"

  if (
    (!isPreview && !isProduction && !isQa) ||
    (!isQa && process.env.TEMPORARY_DB_WRITES_ENABLED !== "true")
  ) {
    return {
      ok: false,
      status: 503,
      error: "Temporary writes are disabled",
    }
  }

  const bearer = request.headers.get("authorization") || ""

  if (!bearer.startsWith("Bearer ") || bearer.length > 4096) {
    return {
      ok: false,
      status: 401,
      error: "Authentication required",
    }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!url || !anon) {
    return {
      ok: false,
      status: 503,
      error: "Authentication unavailable",
    }
  }

  const client = createClient(url, anon, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  const { data, error } = await client.auth.getUser(bearer.slice(7))

  if (
    error ||
    !data.user?.id ||
    !data.user.email_confirmed_at ||
    !data.user.email
  ) {
    return {
      ok: false,
      status: 401,
      error: "Verified login required",
    }
  }

  if (isQa && !data.user.email.toLowerCase().endsWith("@example.com")) {
    return { ok: false, status: 403, error: "QA users only" }
  }

  return {
    ok: true,
    userId: data.user.id,
    email: data.user.email.toLowerCase(),
  }
}

