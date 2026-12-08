import { after } from "next/server"

/**
 * Transactional caucion notifications: kick off email + Push as soon as the
 * business mutation commits. Existing outboxes remain the idempotent retry
 * source of truth. No credentials are ever sent to the browser.
 *
 * Call once AFTER the database mutation (and its trigger-created event).
 * Never make a successful payment, decision or contract depend on delivery.
 */
export function dispatchPowerMarketNotifications() {
  after(async () => {
    const secret = process.env.CRON_SECRET
    if (!secret) {
      console.error("PowerMarket immediate notifications unavailable: missing CRON_SECRET")
      return
    }
    const headers = { authorization: `Bearer ${secret}` }
    const tasks = [
      // Captures only post-cutover events, with an idempotent event_key per
      // recipient. enqueueVerloEmail handles the immediate ZeptoMail dispatch.
      ["email", "https://verlo.lat/api/admin/powermarket-email-capture", "POST"],
      // GET invokes the existing authenticated and atomic push queue consumer.
      ["push", "https://verlo.lat/api/cron/powermarket-push?live=true", "GET"],
    ] as const
    await Promise.all(tasks.map(async ([channel, url, method]) => {
      try {
        const response = await fetch(url, {
          method,
          headers,
          cache: "no-store",
          signal: AbortSignal.timeout(22000),
        })
        if (!response.ok) console.error("PowerMarket immediate notification dispatch failed", {
          channel,
          status: response.status,
        })
      } catch {
        // Events remain in their respective durable outboxes for retry.
        console.error("PowerMarket immediate notification retry required", { channel })
      }
    }))
  })
}
