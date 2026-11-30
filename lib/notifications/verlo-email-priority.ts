import type { VerloEmailArea } from "@/lib/notifications/verlo-email-templates"

/** One match is not one email. Send recipient-level summaries on the daily digest job. */
const DIGEST_EVENTS = new Set(["owner_match_digest", "match_digest_tenant", "reactivation_match"])

export function isDigestEmail(area: VerloEmailArea, eventType: string): boolean {
  return area === "tradicionales" && DIGEST_EVENTS.has(eventType)
}

export function shouldQueueVerloEmail(area: VerloEmailArea, eventType: string): boolean {
  // The existing lead-intake route can still emit this legacy event.
  // The digest is the only channel for new matches, not a per-match email/push.
  return !(area === "tradicionales" && eventType === "match_created")
}

export function isOperationalEmail(area: VerloEmailArea, eventType: string): boolean {
  return shouldQueueVerloEmail(area, eventType) && !isDigestEmail(area, eventType)
}
