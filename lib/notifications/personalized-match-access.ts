import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto"

const BASE = "https://verlo.lat"
const AAD = Buffer.from("VERLO:historical-match-access:v1", "utf8")
const DURATION_MS = 60 * 24 * 60 * 60 * 1000

function key(): Buffer {
  const original = process.env.VERLO_EMAIL_UNSUBSCRIBE_SECRET
  if (!original || !/^[a-f0-9]{64}$/i.test(original)) throw new Error("Match link secret unavailable")
  return createHash("sha256").update("VERLO:historical-access:v1").update(Buffer.from(original, "hex")).digest()
}

/**
 * Distinct purpose and key from unsubscribe; expiration prevents indefinite
 * reuse of historical campaign invitations. Possession of token alone never
 * authenticates a user. They must verify access through their actual email.
 */
export function personalizedMatchAccessUrl(email: string, createdAt = Date.now()): string {
  const normalized = email.trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)) throw new Error("Invalid recipient")
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key(), iv)
  cipher.setAAD(AAD)
  const payload = JSON.stringify({ email: normalized, expires: createdAt + DURATION_MS })
  const data = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()])
  const token = [iv, cipher.getAuthTag(), data].map(b => b.toString("base64url")).join(".")
  return `${BASE}/acceso-coincidencias?token=${encodeURIComponent(token)}`
}

export function readPersonalizedMatchAccessToken(token: string): string | null {
  try {
    if (!token || token.length > 1024) return null
    const chunks = token.split(".")
    if (chunks.length !== 3 || chunks.some(c => !/^[A-Za-z0-9_-]+$/.test(c))) return null
    const [iv, tag, content] = chunks.map(c => Buffer.from(c, "base64url"))
    if (iv.length !== 12 || tag.length !== 16 || !content.length) return null
    const decipher = createDecipheriv("aes-256-gcm", key(), iv)
    decipher.setAAD(AAD)
    decipher.setAuthTag(tag)
    const payload = JSON.parse(Buffer.concat([decipher.update(content), decipher.final()]).toString("utf8"))
    if (!payload || typeof payload.email !== "string" || typeof payload.expires !== "number") return null
    const email = payload.email.trim().toLowerCase()
    if (email !== payload.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null
    if (!Number.isSafeInteger(payload.expires) || payload.expires < Date.now() || payload.expires > Date.now() + DURATION_MS + 60000) return null
    return email
  } catch {
    return null
  }
}
