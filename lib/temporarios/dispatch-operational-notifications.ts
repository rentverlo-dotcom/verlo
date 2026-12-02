import { after } from "next/server"

/**
 * Best-effort immediate dispatch for post-match Temporarios operations.
 * DB outboxes remain durable, and the existing cron is the fallback.
 * Never sends from QA, and never bypasses explicit delivery cutover flags.
 */
export function kickTemporaryOperationalNotifications() {
  if (process.env.VERCEL_ENV !== "production" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "main" ||
      process.env.TEMPORARY_PUBLIC_ENABLED !== "true" ||
      process.env.TEMPORARY_DB_WRITES_ENABLED !== "true" ||
      process.env.TEMPORARY_NOTIFICATION_DELIVERY_ENABLED !== "true") return

  const secret = process.env.TEMPORARY_NOTIFICATIONS_CRON_SECRET
  if (!secret) {
    console.error("VERLO Temporarios operational dispatch secret unavailable")
    return
  }
  after(async () => {
    const endpoints = [
      "/api/temporarios/notifications/dispatch",
      "/api/temporarios/push/dispatch",
    ]
    const results = await Promise.allSettled(endpoints.map(async endpoint => {
      const response = await fetch("https://verlo.lat" + endpoint, {
        method: "POST",
        headers: { authorization: "Bearer " + secret },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      })
      if (!response.ok) throw new Error("dispatch returned HTTP " + response.status)
    }))
    results.forEach((result, index) => {
      if (result.status === "rejected")
        console.error("VERLO Temporarios event remains queued for cron recovery", {
          channel: endpoints[index],
        })
    })
  })
}
