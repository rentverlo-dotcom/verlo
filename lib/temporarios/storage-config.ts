/**
 * VERLO Temporarios — independent storage configuration.
 *
 * Production shares the same Cloudflare R2 bucket and credentials already
 * used by traditional rentals, but keeps different key paths and per-owner
 * authorization. QA remains strictly isolated with separate test credentials.
 */
export type TemporaryStorageConfig = {
  bucket: string
  accountId: string
  accessKeyId: string
  secretAccessKey: string
  publicUrl: string | null
}

export function getTemporaryStorageConfig(
  env: Record<string, string | undefined>,
): TemporaryStorageConfig | null {
  const isPreview = env.VERCEL_ENV === "preview" &&
    ["feature/temporarios", "qa/verlo-e2e"].includes(env.VERCEL_GIT_COMMIT_REF || "")
  const isProduction = env.VERCEL_ENV === "production" &&
    env.TEMPORARY_PUBLIC_ENABLED === "true" &&
    env.TEMPORARY_DB_WRITES_ENABLED === "true"
  if (!isPreview && !isProduction) return null

  // En producción, Temporarios utiliza exactamente el R2 ya operativo de
  // Permanentes. No hay un segundo juego de claves ni flag de fotos.
  // El prefijo de las keys es exclusivo de Temporarios y cada endpoint
  // comprueba ownership antes de firmar uploads o lecturas.
  if (isProduction) {
    const bucket = env.R2_BUCKET?.trim() || "verlo"
    const accountId = env.R2_ACCOUNT_ID?.trim()
    const accessKeyId = env.R2_ACCESS_KEY_ID?.trim()
    const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim()
    if (!bucket || !accountId || !accessKeyId || !secretAccessKey) return null
    return { bucket, accountId, accessKeyId, secretAccessKey, publicUrl: null }
  }
  const isQa = env.VERCEL_ENV === "preview" &&
    env.VERCEL_GIT_COMMIT_REF === "qa/verlo-e2e"
  // QA must NEVER inherit shared Preview/feature credentials or upload flags.
  const prefix = isQa ? "TEMPORARY_QA_R2_" : "TEMPORARY_R2_"
  if (env[prefix + "UPLOADS_ENABLED"] !== "true") return null
  if (isQa &&
      env.NEXT_PUBLIC_SUPABASE_URL !== "https://anptswspguyotnasoacq.supabase.co")
    return null
  const bucket = env[prefix + "BUCKET"]?.trim()
  const accountId = env[prefix + "ACCOUNT_ID"]?.trim()
  const accessKeyId = env[prefix + "ACCESS_KEY_ID"]?.trim()
  const secretAccessKey = env[prefix + "SECRET_ACCESS_KEY"]?.trim()
  if (!bucket || !accountId || !accessKeyId || !secretAccessKey) return null
  if (bucket === "verlo" || bucket === env.R2_BUCKET) return null
  if (accessKeyId === env.R2_ACCESS_KEY_ID || secretAccessKey === env.R2_SECRET_ACCESS_KEY) return null
  return {
    bucket,
    accountId,
    accessKeyId,
    secretAccessKey,
    publicUrl: env.TEMPORARY_R2_PUBLIC_URL?.trim() || null,
  }
}
