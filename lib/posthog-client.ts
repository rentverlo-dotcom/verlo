type PostHogWindow = Window & {
  posthog?: {
    capture?: (
      event: string,
      properties?: Record<string, unknown>
    ) => void
    identify?: (
      distinctId: string,
      properties?: Record<string, unknown>
    ) => void
  }
}

function getPostHog() {
  if (
    typeof window ===
    "undefined"
  ) {
    return null
  }

  const posthog =
    (
      window as
        PostHogWindow
    ).posthog

  if (
    !posthog
  ) {
    return null
  }

  return posthog
}

/** Preserve funnel route families, never export private entity identifiers or URL query values. */
export function safeAnalyticsPath(path: string): string {
  const pathname = path.split("?")[0].split("#")[0] || "/"
  return pathname
    .replace(/\/(matches|match|candidatos|candidato|cierre|activar|final|propiedad|propiedades|guardadas|contracts)\/[^/]+/gi, "/$1/[private]")
    .replace(/\/tenant\/validacion\/[^/]+/gi, "/tenant/validacion/[private]")
    .replace(/\/owner\/completar\/[^/]+/gi, "/owner/completar/[private]")
    .replace(/\/propietario\/preview\/[^/]+/gi, "/propietario/preview/[private]")
}

function sanitizeAnalyticsValue(value: unknown): unknown {
  if (typeof value === "string") {
    if (/^https?:\/\//i.test(value)) {
      try {
        const url = new URL(value)
        return url.origin + safeAnalyticsPath(url.pathname)
      } catch {
        return "[redacted]"
      }
    }
    if (value.startsWith("/")) {
      return safeAnalyticsPath(value.split("?")[0].split("#")[0])
    }
  }
  return value
}

function getTrackingContext() {
  if (
    typeof window ===
    "undefined"
  ) {
    return {}
  }

  const params =
    new URLSearchParams(
      window.location.search
    )

  const ua =
    window.navigator
      .userAgent
      .toLowerCase()

  const device =
    /iphone|ipad|ipod/.test(
      ua
    )
      ? "ios"
      : /android/.test(
          ua
        )
        ? "android"
        : "desktop"

  return {
    page_path:
      safeAnalyticsPath(window.location.pathname),

    page_url:
      window.location.origin + safeAnalyticsPath(window.location.pathname),

    referrer:
      sanitizeAnalyticsValue(document.referrer) ||
      null,

    device,

    utm_source:
      params.get(
        "utm_source"
      ),

    utm_medium:
      params.get(
        "utm_medium"
      ),

    utm_campaign:
      params.get(
        "utm_campaign"
      ),

    utm_content:
      params.get(
        "utm_content"
      ),

    utm_term:
      params.get(
        "utm_term"
      ),

    fbclid:
      params.get(
        "fbclid"
      ),
  }
}

function withPostHogReady(
  action: (posthog: NonNullable<ReturnType<typeof getPostHog>>) => void,
  attempt = 0
) {
  if (typeof window === "undefined") return

  const posthog = getPostHog()
  // The Next.js script loads asynchronously. Do not silently lose an
  // event if the private page API responds before PostHog initializes.
  if (posthog && (posthog as typeof posthog & { __loaded?: boolean }).__loaded !== false) {
    if (typeof posthog.capture === "function" && typeof posthog.identify === "function") {
      action(posthog)
      return
    }
  }

  if (attempt < 120) {
    window.setTimeout(() => withPostHogReady(action, attempt + 1), 500)
  }
}

export function trackPostHog(
  event: string,
  properties?: Record<
    string,
    unknown
  >
) {
  try {
    const sanitizedProperties = Object.fromEntries(
      Object.entries(properties || {}).filter(([key]) =>
        !/token|secret|password|dni|email|phone|document|signature|address|name|url/i.test(key)
      ).map(([key, value]) => [key, sanitizeAnalyticsValue(value)])
    )

    withPostHogReady((posthog) => {
      posthog.capture?.(event, {
        ...getTrackingContext(),
        ...sanitizedProperties,
      })
    })
  } catch (
    error
  ) {
    console.error(
      "PostHog capture error:",
      error
    )
  }
}

export function identifyPostHog(
  distinctId: string,
  properties?: Record<
    string,
    unknown
  >
) {
  try {
    const cleanId =
      distinctId.trim()

    if (
      !cleanId
    ) {
      return
    }

    const sanitizedProperties = Object.fromEntries(
      Object.entries(properties || {}).filter(([key]) =>
        !/token|secret|password|dni|email|phone|document|signature|address|name|url/i.test(key)
      ).map(([key, value]) => [key, sanitizeAnalyticsValue(value)])
    )

    withPostHogReady((posthog) => {
      posthog.identify?.(cleanId, sanitizedProperties)
    })
  } catch (
    error
  ) {
    console.error(
      "PostHog identify error:",
      error
    )
  }
}
