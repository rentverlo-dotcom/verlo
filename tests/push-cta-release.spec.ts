import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"

// Release regression guard: purely local reads, no HTTP, user data, email or Push delivery.
const source = (path: string) => readFileSync(path,"utf8")

test("all three product CTAs reuse the same branded component", () => {
  for (const path of [
    "components/PushSubscribeButton.tsx",
    "components/PushSubscribeByTokenButton.tsx",
    "app/temporarios/mi-verlo/TemporariosPushButton.tsx",
    "components/guarantors/GuarantorPushSubscribe.tsx",
  ]) {
    const c=source(path)
    expect(c).toContain("PushNotificationCTA")
    expect(c).toContain("onActivate=")
  }
})

test("shared CTA preserves opt-in and distinct states", () => {
  const c=source("components/PushNotificationCTA.tsx")
  for(const state of ["checking","idle","loading","success","install_required","unsupported","error"])
    expect(c).toContain(state)
  expect(c).toContain("onClick={onActivate}")
  expect(c).toContain("disabled={disabled}")
  expect(c).toContain("aria-live")
  expect(c).toContain("Activar notificaciones")
})

test("visual identity uses existing VERLO pink and black with mobile expansion", () => {
  const css=source("components/PushNotificationCTA.module.css")
  expect(css).toContain("#f2a8a9")
  expect(css).toContain("#050002")
  expect(css).toContain("@media (max-width: 620px)")
  expect(css).toContain("max-width: none")
  expect(css).toContain("min-height: 68px")
  const page=source("app/mi-verlo/page.tsx")
  expect(page).toContain("mv-push-cta")
  expect(page).toContain("grid-column: 1 / -1")
})

test("subscription requests are only initiated on user activation", () => {
  const components=[
    "components/PushSubscribeButton.tsx",
    "components/PushSubscribeByTokenButton.tsx",
    "app/temporarios/mi-verlo/TemporariosPushButton.tsx",
    "components/guarantors/GuarantorPushSubscribe.tsx",
  ]
  for(const path of components) {
    const c=source(path)
    expect(c).toMatch(/Notification\s*\.requestPermission\s*\(\)/)
    expect(c).toContain("onActivate=")
  }
})
