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
