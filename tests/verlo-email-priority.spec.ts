import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"
import { isDigestEmail, shouldQueueVerloEmail, isOperationalEmail } from "../lib/notifications/verlo-email-priority"

test("match acquisition is a recipient-level digest, not one notification per match", () => {
  expect(shouldQueueVerloEmail("tradicionales", "match_created")).toBe(false)
  expect(isOperationalEmail("tradicionales", "match_created")).toBe(false)
  for (const type of ["owner_match_digest", "match_digest_tenant"]) {
    expect(isDigestEmail("tradicionales", type)).toBe(true)
    expect(shouldQueueVerloEmail("tradicionales", type)).toBe(true)
    expect(isOperationalEmail("tradicionales", type)).toBe(false)
  }
  const route = readFileSync("app/api/push/match-created/route.ts", "utf8")
  expect(route).not.toContain("notifyLeadOnce")
  expect(route).toContain("queued_for_daily_digest: true")
  const intake = readFileSync("app/api/lead-intake/route.ts", "utf8")
  expect(intake).toContain("immediate_send: false")
  expect(intake).not.toContain('"/api/push/match-created"')

})

test("all post-match transitions are immediate, including guarantors, signatures, and payments", () => {
  for (const type of [
    "tenant_verification_submitted", "owner_interest_waiting_tenant",
    "double_ok_1", "post_visit_waiting", "double_ok_2",
    "guarantor_invited", "guarantor_documents_submitted",
    "tenant_guarantor_review_approved", "guarantor_signature_ready",
    "contract_generated", "contract_accept_waiting", "signature_ready",
    "rental_confirmed",
  ]) expect(isOperationalEmail("tradicionales", type)).toBe(true)
  for (const type of ["reservation_confirmed", "temporary_action_required"]) {
    expect(isOperationalEmail("temporarios", type)).toBe(true)
  }
  for (const type of ["application_prequalified", "policy_payment_confirmed", "policy_issued"]) {
    expect(isOperationalEmail("powermarket", type)).toBe(true)
  }
})

test("operational emails trigger a post-response send and retain durable delivery state", () => {
  const capture = readFileSync("lib/notifications/verlo-email-outbox.ts", "utf8")
  expect(capture).toContain('shouldQueueVerloEmail(input.area, input.eventType)')
  expect(capture).toContain('isOperationalEmail(input.area, input.eventType)')
  expect(capture).toContain("after(async () => {")
  expect(capture).toContain('fetch("https://verlo.lat/api/admin/email-dispatch"')
  expect(capture).toContain('process.env.VERLO_EMAIL_DISPATCH_ENABLED === "true"')
  expect(capture).toContain('process.env.VERLO_ZEPTO_EMAIL_LIVE === "true"')
  const recovery = readFileSync("app/api/cron/verlo-email-recovery/route.ts", "utf8")
  expect(recovery).toContain('process.env.VERCEL_ENV !== "production"')
  expect(recovery).toContain('process.env.VERCEL_GIT_COMMIT_REF !== "main"')
  expect(recovery).toContain('req.headers.get("authorization")')
  const schedules = JSON.parse(readFileSync("vercel.json", "utf8"))
  expect(schedules.crons.filter((x:{path:string}) => x.path==="/api/cron/match-digest").length).toBe(1)
  expect(schedules.crons.filter((x:{path:string}) => x.path==="/api/cron/verlo-email-recovery").length).toBe(1)
})

test("daily match digest dispatches its queued messages after the digest, no per-match notifications", () => {
  const digest = readFileSync("app/api/cron/match-digest/route.ts", "utf8")
  expect(digest).toContain("match_digest:v3:")
  expect(digest).toContain('after(async () => {')
  expect(digest).toContain('VERLO_EMAIL_CUTOVER_APPROVED')
  expect(digest).toContain('fetch("https://verlo.lat/api/admin/email-dispatch"')
  expect(digest).toContain("DIGEST_CONCURRENCY = 8")
  expect(digest).not.toContain("MAX_DIGEST_PER_RUN")
  expect(digest).toContain("Math.ceil(sent / 10)")
  const matchRoute = readFileSync("app/api/push/match-created/route.ts", "utf8")
  expect(matchRoute).not.toContain("notifyLeadOnce")
})

test("daily digest excludes contractual matches without suppressing a user's other matches", () => {
  const digest = readFileSync("app/api/cron/match-digest/route.ts", "utf8")
  expect(digest).toContain(".from('lead_contracts')")
  expect(digest).toContain(".in('lead_match_id', batch)")
  expect(digest).toContain("matchIdsInClosing.add(contract.lead_match_id)")
  expect(digest).toContain("eligibleMatches.filter(match => !matchIdsInClosing.has(match.id))")
  expect(digest.indexOf("eligibleMatches.filter")).toBeLessThan(digest.indexOf("const safeMatches"))
  expect(digest).toContain("if (contractsError) throw contractsError")
})
