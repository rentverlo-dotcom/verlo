import { test } from "node:test"
import assert from "node:assert/strict"
import { isDeferredOwnerConversion, ownerConversionEventId, finalizeOwnerConversion } from "../../lib/meta/owner-conversion.ts"

const owner = {
  id: "qa-owner-id", role: "owner", intent: "owner_new_listing",
  email: "test@example.com", phone: "1100000000", full_name: "QA Test",
  zone: "QA", fbclid: "qa-click", created_at: "2026-12-30T12:00:00Z",
}

function mockLedger(row: Record<string, unknown> | null) {
  let calls = 0
  const supabase = {
    from(table: string) {
      assert.equal(table, "lead_meta_events")
      return {
        update(values: Record<string, unknown>) {
          calls++
          const filters: Array<[string, unknown]> = []
          function apply() {
            if (!row || filters.some(([key, expected]) => row?.[key] !== expected)) return { data: null, error: null }
            Object.assign(row, values)
            return { data: { event_id: row.event_id }, error: null }
          }
          const query = {
            eq(key: string, value: unknown) { filters.push([key, value]); return query },
            is(key: string, value: unknown) { filters.push([key, value]); return query },
            select() { return query },
            async maybeSingle() { return apply() },
            then(resolve: (result: unknown) => void) { resolve(apply()) },
          }
          return query
        },
      }
    },
  }
  return { supabase: supabase as any, calls: () => calls, row }
}

function pending() {
  return { lead_id: owner.id, event_id: ownerConversionEventId(owner.id), status: "pending", completed_at: null }
}

const headers = new Headers({ referer: "https://verlo.lat/propietarios?utm_source=qa", cookie: "_fbp=fb.1.123.test" })

test("only owner listings are deferred; tenants and renewal stay on the original event", () => {
  assert.equal(isDeferredOwnerConversion("owner", "owner_new_listing"), true)
  assert.equal(isDeferredOwnerConversion("tenant", "tenant_search"), false)
  assert.equal(isDeferredOwnerConversion("owner", "renewal"), false)
})

test("no media means no conversion or ledger claim", async () => {
  const ledger = mockLedger(pending())
  await finalizeOwnerConversion({ supabase: ledger.supabase, owner, mediaCount: 0, headers, send: async () => { throw new Error("must not send") } })
  assert.equal(ledger.calls(), 0)
})

test("media persisted; only one owner-filtered Lead even with concurrent retries", async () => {
  const ledger = mockLedger(pending())
  let sends = 0
  const send = async (event: any) => {
    sends++
    assert.equal(event.eventName, "Lead")
    assert.equal(event.role, "owner")
    assert.equal(event.intent, "owner_new_listing")
    assert.equal(event.eventId, ownerConversionEventId(owner.id))
    assert.equal(event.fbp, "fb.1.123.test")
    assert.equal(event.fbc, "fb.1.1798632000000.qa-click")
    return { ok: true, skipped: false, status: 200, response: { events_received: 1 } }
  }
  const input = { supabase: ledger.supabase, owner, mediaCount: 1, headers, send }
  await Promise.all([finalizeOwnerConversion(input), finalizeOwnerConversion(input)])
  await finalizeOwnerConversion(input)
  assert.equal(sends, 1)
  assert.equal(ledger.row?.status, "sent")
})

test("legacy or missing ledger rows never generate another conversion", async () => {
  for (const row of [null, { ...pending(), event_id: "verlo_lead_legacy" }, { ...pending(), status: "sent" }]) {
    const ledger = mockLedger(row)
    let sends = 0
    await finalizeOwnerConversion({ supabase: ledger.supabase, owner, mediaCount: 1, headers, send: async () => { sends++; throw new Error("must not send") } })
    assert.equal(sends, 0)
  }
})

test("Meta failure does not fail the owner publication", async () => {
  const ledger = mockLedger(pending())
  await finalizeOwnerConversion({ supabase: ledger.supabase, owner, mediaCount: 1, headers, send: async () => { throw new Error("mock timeout") } })
  assert.equal(ledger.row?.status, "failed")
})
