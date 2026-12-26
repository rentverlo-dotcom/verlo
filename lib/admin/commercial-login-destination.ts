// Routing only: the commercial APIs still independently enforce authorization.
export const COMMERCIAL_LOGIN_PATH = "/control/seguimiento"

const allowedCommercialLoginEmails = new Set([
  "juanoddone29@gmail.com",
  "aedevincenzi@gmail.com",
])

export function isCommercialLoginIdentity(user: {
  email?: string | null
  email_confirmed_at?: string | null
  is_anonymous?: boolean
} | null | undefined) {
  return Boolean(user && !user.is_anonymous && user.email_confirmed_at &&
    allowedCommercialLoginEmails.has(user.email?.trim().toLowerCase() ?? ""))
}

// No external paths, nested control URLs, or arbitrary redirects.
export function requestedCommercialLogin(next: string | null | undefined) {
  return next === "/control" || next === COMMERCIAL_LOGIN_PATH
}

export function commercialLoginDestination(user: Parameters<typeof isCommercialLoginIdentity>[0], next: string | null | undefined) {
  return requestedCommercialLogin(next) && isCommercialLoginIdentity(user)
    ? COMMERCIAL_LOGIN_PATH
    : null
}
