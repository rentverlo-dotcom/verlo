import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"

const read = (path: string) => readFileSync(path, "utf8")

test("every guarantor uses the same invite and recovery endpoints", () => {
  const invitation = read("app/api/closing-guarantor-invite/route.ts")
  const activation = read("app/api/guarantors/activation/route.ts")
  const recovery = read("app/api/guarantors/access-recovery/route.ts")
  const confirmation = read("app/garante/confirmar/page.tsx")

  expect(invitation).toContain('"/garante/activar?invite="+invitation')
  expect(activation).toContain('"/garante/confirmar/"')
  expect(recovery).toContain('"/garante/confirmar/"')
  expect(confirmation).toContain('"/api/guarantors/access-recovery"')
  expect(recovery).toContain('.eq("email",email)')
  expect(recovery).toContain('.in("status",["invited","accepted"])')
  expect(recovery).not.toContain("aedevincenzi")
  expect(confirmation).not.toContain("aedevincenzi")
})

test("old query links and new path links are accepted but never auto-consumed", () => {
  const page = read("app/garante/confirmar/page.tsx")
  const dynamic = read("app/garante/confirmar/[token]/page.tsx")
  expect(page).toContain("window.location.pathname.match")
  expect(page).toContain('get("token_hash")')
  expect(page).toContain("verifyOtp")
  expect(page).toContain('type:"magiclink"')
  const handler = page.indexOf("async function confirmAccess()")
  const verification = page.indexOf("await supabase.auth.verifyOtp")
  expect(handler).toBeGreaterThan(0)
  expect(verification).toBeGreaterThan(handler)
  expect(page.slice(0,handler)).not.toContain("await supabase.auth.verifyOtp")
  expect(page).toContain('window.history.replaceState({}, "", "/garante/confirmar")')
  expect(dynamic).toContain('import ConfirmGuarantorAccess from "../page"')
})

test("recovery never leaks identity or access links and never changes guarantee state", () => {
  const recovery = read("app/api/guarantors/access-recovery/route.ts")
  expect(recovery).toContain("const generic")
  expect(recovery).toContain("return generic()")
  expect(recovery).toContain('if (contractError || !contract || !["draft","generated"].includes(contract.status)')
  expect(recovery).toContain("Math.floor(Date.now() / 600000)")
  expect(recovery).toContain('type:"magiclink"')
  expect(recovery).toContain('recipientRole:"guarantor"')
  expect(recovery).not.toContain("invitation_token_hash")
  expect(recovery).not.toContain('update({status:"accepted"')
  expect(recovery).not.toContain("return reply({tokenHash")
})

test("recovery emails preserve exact same-origin path links", () => {
  const template = read("lib/notifications/verlo-email-templates.ts")
  const auth = read("app/api/guarantors/activation/route.ts")
  expect(template).toContain('const destination = safeVerloEmailUrl(event.url)')
  expect(template).toContain('candidate.origin !== "https://verlo.lat"')
  expect(auth).toContain('encodeURIComponent(tokenHash)')
  expect(auth).toContain('recipientRole: "guarantor"')
})
