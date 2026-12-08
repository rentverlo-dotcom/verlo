import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"

test("legal-save confirmation tells owner how to reach contract generation", () => {
  const page=readFileSync("app/cierre/[token]/page.tsx","utf8")
  expect(page).toContain("Datos guardados correctamente. Subí al inicio de esta página y presioná GENERAR CONTRATO")
  expect(page).toContain('data.contract.terms?.owner_economic_finalized_at')
})

test("automatic push subscription recovery never sends welcome on every visit", () => {
  const component=readFileSync("components/PushSubscribeButton.tsx","utf8")
  const route=readFileSync("app/api/push/subscribe/route.ts","utf8")
  expect(component).toContain("async function ensureCurrentSubscription(welcomeRequested = false)")
  expect(component).toContain("await ensureCurrentSubscription()")
  expect(component).toContain("await ensureCurrentSubscription(true)")
  expect(component).toContain("welcome_requested: welcomeRequested")
  expect(route).toContain("const welcomeRequested = body?.welcome_requested === true")
  expect(route).toContain("if (welcomeRequested)")
  expect(route).toContain('eventType:\n            "push_welcome"')
})
