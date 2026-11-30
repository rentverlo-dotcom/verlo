import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto"
import { supabaseAdmin } from "@/lib/supabase/admin"

const BASE = "https://verlo.lat"
const AAD = Buffer.from("VERLO:match-email-unsubscribe:v1", "utf8")

function key(): Buffer {
  const raw = process.env.VERLO_EMAIL_UNSUBSCRIBE_SECRET
  if (!raw || !/^[a-f0-9]{64}$/i.test(raw)) throw new Error("Unsubscribe secret is not configured")
  return Buffer.from(raw, "hex")
}

export function normalizeMatchEmail(value: string): string {
  return value.trim().toLowerCase()
}

export function matchEmailHash(email: string): string {
  return createHmac("sha256", key()).update(normalizeMatchEmail(email), "utf8").digest("hex")
}

/**
 * Opaque, authenticated, permanent token. Recipient address is encrypted (not
 * base64-visible); never log token or plaintext address. GET only displays a
 * confirmation page: email security scanners cannot unsubscribe by opening.
 */
export function matchUnsubscribeToken(email: string): string {
  const normalized = normalizeMatchEmail(email)
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)) throw new Error("Invalid email")
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key(), iv)
  cipher.setAAD(AAD)
  const encrypted = Buffer.concat([cipher.update(normalized, "utf8"), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map(v => v.toString("base64url")).join(".")
}

export function readMatchUnsubscribeToken(token: string): string | null {
  try {
    if (token.length > 1024) return null
    const parts = token.split(".")
    if (parts.length !== 3 || parts.some(p => !/^[A-Za-z0-9_-]+$/.test(p))) return null
    const [iv, tag, encrypted] = parts.map(p => Buffer.from(p, "base64url"))
    if (iv.length !== 12 || tag.length !== 16 || !encrypted.length) return null
    const decipher = createDecipheriv("aes-256-gcm", key(), iv)
    decipher.setAAD(AAD)
    decipher.setAuthTag(tag)
    const value = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8")
    const normalized = normalizeMatchEmail(value)
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized) && value === normalized ? normalized : null
  } catch {
    return null
  }
}

export function matchUnsubscribeUrl(email: string): string {
  return `${BASE}/baja-avisos?token=${encodeURIComponent(matchUnsubscribeToken(email))}`
}

export async function canSendMatchEmail(email: string): Promise<boolean> {
  // Fail closed on DB issues: a missed digest is safer than emailing unsubscribed users.
  const { data, error } = await supabaseAdmin
    .from("verlo_email_preferences")
    .select("match_emails_enabled")
    .eq("email_hash", matchEmailHash(email))
    .maybeSingle()
  if (error) throw new Error("Unable to verify match-email preferences")
  return data?.match_emails_enabled !== false
}

export async function unsubscribeMatchEmail(email: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("verlo_email_preferences")
    .upsert({
      email_hash: matchEmailHash(email),
      match_emails_enabled: false,
      updated_at: new Date().toISOString(),
    }, { onConflict: "email_hash" })
  if (error) throw new Error("Unable to save email preference")
}
