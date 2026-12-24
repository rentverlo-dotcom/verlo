import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"
import {
  isDigestEmail, isOperationalEmail, shouldQueueVerloEmail
} from "../lib/notifications/verlo-email-priority"
import { renderVerloEmail } from "../lib/notifications/verlo-email-templates"

// Local-only checks. No browser navigation, no database writes, no sends.
const source = (path: string) => readFileSync(path, "utf8")

test("matches are grouped; operational events are immediate", () => {
  expect(shouldQueueVerloEmail("tradicionales", "match_created")).toBe(false)
  for (const event of ["match_digest_tenant", "owner_match_digest"]) {
    expect(isDigestEmail("tradicionales", event)).toBe(true)
    expect(isOperationalEmail("tradicionales", event)).toBe(false)
  }
  for (const event of [
    "double_ok_1", "post_visit_waiting", "double_ok_2",
    "tenant_verification_submitted", "contract_generated",
    "contract_accept_waiting", "signature_ready", "rental_confirmed",
  ]) expect(isOperationalEmail("tradicionales", event)).toBe(true)
  expect(isOperationalEmail("temporarios", "reservation_confirmed")).toBe(true)
  expect(isOperationalEmail("powermarket", "policy_payment_confirmed")).toBe(true)
})

test("digest runs once daily at 14h Argentina and recovery only acts on pending mail", () => {
  const cron = JSON.parse(source("vercel.json"))
  expect(cron.crons.filter((x: {path: string}) => x.path === "/api/cron/match-digest"))
    .toEqual([{path: "/api/cron/match-digest", schedule: "0 17 * * *"}])
  expect(cron.crons.some((x: {path: string}) => x.path === "/api/admin/email-dispatch")).toBe(false)
  const digest = source("app/api/cron/match-digest/route.ts")
  expect(digest).toContain("match_digest:v3:")
  expect(digest).toContain("PRODUCTION_DIGEST_CUTOFF")
  expect(digest).toContain("DIGEST_CONCURRENCY = 8")
  const recovery = source("app/api/cron/verlo-email-recovery/route.ts")
  expect(recovery).toContain('process.env.VERCEL_GIT_COMMIT_REF !== "main"')
  expect(recovery).toContain('VERLO_EMAIL_CUTOVER_APPROVED')
})

test("transactional email capture and dispatch are gated independently", () => {
  const queue = source("lib/notifications/verlo-email-outbox.ts")
  const dispatch = source("app/api/admin/email-dispatch/route.ts")
  for (const gate of [
    "VERLO_EMAIL_QUEUE_CAPTURE_ENABLED", "VERLO_EMAIL_CUTOVER_APPROVED"
  ]) expect(queue).toContain(gate)
  for (const gate of [
    "VERLO_EMAIL_DISPATCH_ENABLED", "VERLO_ZEPTO_EMAIL_LIVE"
  ]) {
    expect(queue).toContain(gate)
    expect(dispatch).toContain(gate)
  }
  expect(queue).toContain('if (error?.code === "23505") return "duplicate"')
  expect(queue).toContain('after(async () => {')
  expect(queue).toContain('isOperationalEmail(input.area, input.eventType)')
  expect(dispatch).toContain('"campaign_provider_required"')
  expect(dispatch).toContain('item.event_type === "reactivation_match"')
  expect(dispatch).toContain("Provider acceptance != recipient inbox delivery")
})

test("post-match event uses separate Push and Email, not historical replay", () => {
  const notify = source("lib/lead-notifications.ts")
  expect(notify).toContain("sendPushToLead(")
  expect(notify).toContain("enqueueVerloEmail({")
  expect(notify).toContain('event.status ===')
  expect(notify).toContain("already_sent")
  const intake = source("app/api/lead-intake/route.ts")
  expect(intake).toContain("immediate_send: false")
  const match = source("app/api/push/match-created/route.ts")
  expect(match).toContain("queued_for_daily_digest: true")
  expect(match).not.toContain("notifyLeadOnce")
})

test("branded operational mail has action link but no internal partner name", () => {
  const messages = [
    {area: "tradicionales", type: "signature_ready", role: "tenant"},
    {area: "temporarios", type: "reservation_confirmed", role: "owner"},
    {area: "powermarket", type: "policy_payment_confirmed", role: "tenant"},
    {area: "powermarket", type: "policy_payment_confirmed", role: "owner"}
  ] as const
  for (const input of messages) {
    const rendered = renderVerloEmail(input)
    expect(rendered.html).toContain("logo-verlo.png")
    expect(rendered.url).toBe("https://verlo.lat/mi-verlo")
    expect(rendered.subject.length).toBeGreaterThan(4)
    expect(rendered.text).not.toContain("PowerMarket")
  }
})

test("PowerMarket and Temporarios pushes remain independently gated", () => {
  const caucion = source("app/api/cron/powermarket-push/route.ts")
  expect(caucion).toContain('process.env.POWERMARKET_PUSH_ENABLED!=="true"')
  expect(caucion).toContain('process.env.POWERMARKET_PUSH_LIVE_ENABLED==="true"')
  expect(caucion).toContain("Never backfill legacy applications")
  const temporary = source("app/api/cron/temporarios-dispatch/route.ts")
  expect(temporary).toContain('process.env.TEMPORARY_NOTIFICATION_DELIVERY_ENABLED!=="true"')
  const push = source("app/api/temporarios/push/dispatch/route.ts")
  expect(push).toContain('recipient_user_id')
  expect(push).toContain('revoked_at')
})
