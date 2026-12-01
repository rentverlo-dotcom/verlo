import { supabaseAdmin } from "@/lib/supabase/admin"
import { canSendMatchEmail } from "@/lib/notifications/match-email-preferences"
import { isDigestEmail } from "@/lib/notifications/verlo-email-priority"
import { after } from "next/server"
import { isOperationalEmail, shouldQueueVerloEmail } from "@/lib/notifications/verlo-email-priority"
import { VERLO_EMAIL_EVENT_TYPES, type VerloEmailArea, type VerloEmailRole } from "@/lib/notifications/verlo-email-templates"

type EnqueueInput = {
  area: VerloEmailArea
  eventType: string
  eventKey: string
  recipientEmail: string | null | undefined
  recipientRole: VerloEmailRole
  url?: string
  title?: string
  body?: string
}

/**
 * Only new application events, and only after an explicit cutover.
 * Never writes on deploy. Does not send emails. No historical import.
 * Queuing and sending require distinct flags.
 */
export async function enqueueVerloEmail(input: EnqueueInput): Promise<"disabled" | "queued" | "duplicate" | "invalid"> {
  const qaOnly = process.env.VERCEL_ENV === "preview"
    && ["qa/verlo-e2e", "feature/signatura-qa-integration", "fix/temporarios-signatura-contracts"].includes(process.env.VERCEL_GIT_COMMIT_REF || "")
    && process.env.NEXT_PUBLIC_SUPABASE_URL === "https://anptswspguyotnasoacq.supabase.co"
  // Other nonproduction environments may not capture or dispatch mail.
  if (process.env.VERCEL_ENV !== "production" && !qaOnly) return "disabled"
  // QA can capture synthetic email intents, but never dispatch them.
  if (qaOnly && !(input.recipientEmail || "").trim().toLowerCase().endsWith("@example.com")) return "invalid"
  if (!qaOnly && (process.env.VERLO_EMAIL_QUEUE_CAPTURE_ENABLED !== "true"
    || process.env.VERLO_EMAIL_CUTOVER_APPROVED !== "true")) return "disabled"

  if (!shouldQueueVerloEmail(input.area, input.eventType)) return "disabled"

  const supported = VERLO_EMAIL_EVENT_TYPES[input.area] as readonly string[] | undefined
  const email = (input.recipientEmail || "").trim().toLowerCase()
  if (!supported?.includes(input.eventType)
    || !input.eventKey.trim()
    || !["owner", "tenant", "guarantor"].includes(input.recipientRole)
    || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "invalid"

  // Opt-out applies to all match summaries and reactivations, not payment/signature mail.
  if (!qaOnly && isDigestEmail(input.area, input.eventType)) {
    if (!(await canSendMatchEmail(email))) return "disabled"
  }

  const { error } = await supabaseAdmin.from("verlo_email_outbox").insert({
    event_key: input.eventKey,
    area: input.area,
    event_type: input.eventType,
    recipient_email: email,
    recipient_role: input.recipientRole,
    destination_url: input.url || null,
    notification_title: input.title || null,
    notification_body: input.body || null,
    status: "pending",
  })

  if (error?.code === "23505") return "duplicate"
  if (error) throw new Error("Unable to enqueue VERLO email")

  // Business actions are immediate; matches are grouped by the daily digest.
  // Keep dispatch within Vercel's supported request-after-response lifecycle.
  // Provider sends still require all cutover flags and the CRON_SECRET.
  if (!qaOnly && isOperationalEmail(input.area, input.eventType) &&
      process.env.VERLO_EMAIL_DISPATCH_ENABLED === "true" &&
      process.env.VERLO_ZEPTO_EMAIL_LIVE === "true") {
    after(async () => {
      try {
        const secret = process.env.CRON_SECRET
        if (!secret) return
        const response = await fetch("https://verlo.lat/api/admin/email-dispatch", {
          method: "POST",
          headers: { authorization: `Bearer ${secret}` },
          cache: "no-store",
          signal: AbortSignal.timeout(20000),
        })
        if (!response.ok) console.error("VERLO email delivery dispatch failed", {
          area: input.area, eventType: input.eventType, status: response.status,
        })
      } catch {
        console.error("VERLO operational email stays queued for retry", {
          area: input.area, eventType: input.eventType,
        })
      }
    })
  }
  return "queued"
}

/** Noncritical capture must never interrupt the original business workflow. */
export async function enqueueVerloEmailSafely(input: EnqueueInput): Promise<void> {
  try {
    const status = await enqueueVerloEmail(input)
    if (status === "invalid") console.warn("VERLO email capture skipped invalid event", {
      area: input.area, eventType: input.eventType, eventKey: input.eventKey,
    })
  } catch {
    console.error("VERLO email capture failed", {
      area: input.area, eventType: input.eventType, eventKey: input.eventKey,
    })
  }
}
