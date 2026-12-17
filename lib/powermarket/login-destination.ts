export function isPowerMarketPartnerEmail(email: string | null | undefined) {
  return email?.trim().toLowerCase() === "mpagoto@pmb.com.ar"
}

// Routing convenience only. Every private PowerMarket API still independently
// verifies the Supabase token and active caucion_partner_users membership.
export function isPowerMarketPartnerIdentity(user: {
  email?: string | null
  email_confirmed_at?: string | null
  is_anonymous?: boolean
} | null | undefined) {
  return Boolean(user && !user.is_anonymous && user.email_confirmed_at &&
    isPowerMarketPartnerEmail(user.email))
}
