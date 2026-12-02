/** Explicit, fail-closed environment boundary for Signatura. */
const QA_URL = "https://anptswspguyotnasoacq.supabase.co"
const PROD_URL = "https://bmgrpcqrdvwculrisasi.supabase.co"

export function signaturaEnvironment(): "qa" | "production" | null {
  const env = process.env.VERCEL_ENV
  const ref = process.env.VERCEL_GIT_COMMIT_REF
  const db = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (env === "production" && ref === "main" && db === PROD_URL &&
      process.env.SIGNATURA_PRODUCTION_ENABLED === "true") return "production"
  if (env === "preview" && db === QA_URL &&
      (ref === "feature/signatura-qa-integration" ||
       ((ref === "qa/verlo-e2e" || ref === "fix/temporarios-signatura-contracts") && process.env.SIGNATURA_QA_ENABLED === "true"))) return "qa"
  return null
}

export function signaturaContractCreationAllowed(): boolean {
  const env = signaturaEnvironment()
  return (env === "qa" && process.env.SIGNATURA_CONTRACT_QA_ENABLED === "true") ||
    (env === "production" && process.env.SIGNATURA_CONTRACT_PRODUCTION_ENABLED === "true")
}

/** Temporarios returns to its own Mi VERLO, without changing traditional links. */
export function temporarySignaturaReturnUrl(): string {
  const url = new URL(signaturaReturnUrl())
  url.pathname = "/temporarios/mi-verlo"
  url.search = ""
  url.hash = ""
  return url.toString()
}

export function signaturaReturnUrl(): string {
  const env = signaturaEnvironment()
  if (env === "production") return "https://verlo.lat/mi-verlo"
  if (env !== "qa") throw new Error("Signatura unavailable")
  const host = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL || ""
  if (!/^([a-z0-9-]+\.)+vercel\.app$/i.test(host)) throw new Error("Untrusted QA return host")
  return "https://" + host + "/mi-verlo"
}
