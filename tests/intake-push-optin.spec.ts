import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"
import { beginIntakePushPermission, finishIntakePushActivation } from "../lib/push-intake-client"

const source = (path: string) => readFileSync(path, "utf8")

test("all permanent intake paths preserve save, media and redirect order", () => {
  for (const file of ["app/permanentes/page.tsx", "app/propietarios/page.tsx"]) {
    const c = source(file)
    const begin = c.indexOf("const pushPermission = beginIntakePushPermission")
    const save = c.indexOf('"/api/lead-intake"', begin)
    const finish = c.indexOf("await finishIntakePushActivation", save)
    const redirect = c.indexOf("window.location.href", finish)
    expect(begin).toBeGreaterThan(0)
    expect(save).toBeGreaterThan(begin)
    expect(finish).toBeGreaterThan(save)
    expect(redirect).toBeGreaterThan(finish)
    expect(c).toContain("<IntakePushActions")
    expect(c).toContain(file.includes("propietarios") ? "push=form" : 'push: "form"')
  }
  const permanent = source("app/permanentes/page.tsx")
  expect(permanent).toContain('renewal={path === "renewal"}')
  expect(permanent).toContain('"renewal_role"')
  expect(permanent).toContain('"contract_renewal"')
  const success = source("app/success/page.tsx")
  expect(success).toContain('repairOnMount={!submittedWithPushChoice}')
  expect(success).toContain("Tu solicitud de renovación ya quedó guardada.")
  const actions = source("components/IntakePushActions.tsx")
  expect(actions).toContain('data-push-opt-in="yes"')
  expect(actions).toContain('data-push-opt-in="no"')
})

function installMock(options: { permission?: "default" | "granted" | "denied"; result?: "granted" | "denied"; active?: boolean; ios?: boolean; rejectSubscribe?: boolean } = {}) {
  const originals = new Map<string, PropertyDescriptor | undefined>()
  const assign = (name: string, value: unknown) => {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value })
  }
  const calls: { url: string; body: Record<string, unknown> }[] = []
  let prompts = 0
  const storage = new Map<string,string>()
  class FakeButton {
    dataset: { pushOptIn: string }
    constructor(choice: string) { this.dataset = { pushOptIn: choice } }
  }
  const subscription = {endpoint: "https://mock.invalid/endpoint", toJSON: () => ({endpoint:"https://mock.invalid/endpoint", keys:{p256dh:"mock",auth:"mock"}})}
  assign("HTMLButtonElement", FakeButton)
  assign("Notification", {permission: options.permission ?? "default", requestPermission: () => {
    prompts++
    return Promise.resolve(options.result ?? "granted")
  }})
  assign("window", {Notification: true, PushManager: true, matchMedia: () => ({matches:false}), atob,
    localStorage: {setItem: (k:string,v:string) => storage.set(k,v)}})
  assign("navigator", {userAgent:options.ios ? "iPhone" : "Chrome", platform:"", maxTouchPoints:0,
    serviceWorker: {ready:Promise.resolve({pushManager: {
      getSubscription: async () => options.active ? subscription : null,
      subscribe: async () => { if (options.rejectSubscribe) throw new Error("mock failure"); return subscription }
    }})}})
  assign("fetch", async (url: string, init: RequestInit) => {
    calls.push({url,body:JSON.parse(String(init.body))})
    return new Response(JSON.stringify({ok:true,active:options.active === true}),{status:200})
  })
  const oldKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "AA"
  return {
    button: (choice: string) => new FakeButton(choice) as unknown as EventTarget,
    calls, get prompts() { return prompts }, storage,
    restore() {
      for (const [key,desc] of originals) {
        if (desc) Object.defineProperty(globalThis,key,desc)
        else Reflect.deleteProperty(globalThis,key)
      }
      if (oldKey === undefined) delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
      else process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = oldKey
    },
  }
}

for (const role of ["tenant","owner"]) {
  test("explicit consent registers the saved lead and requests same welcome: " + role, async () => {
    const mock = installMock()
    try {
      const permission = beginIntakePushPermission(mock.button("yes"))
      expect(mock.prompts).toBe(1)
      expect(mock.calls).toHaveLength(0)
      await finishIntakePushActivation(permission, "saved-lead", role)
      expect(mock.calls).toHaveLength(1)
      expect(mock.calls[0].url).toBe("/api/push/subscribe")
      expect(mock.calls[0].body).toMatchObject({lead_id:"saved-lead",role,welcome_requested:true})
    } finally { mock.restore() }
  })
}

test("skip, denial and unsupported iPhone cannot register or prompt again", async () => {
  const cases = [
    {options:{},choice:"no",prompts:0},
    {options:{permission:"denied" as const},choice:"yes",prompts:0},
    {options:{result:"denied" as const},choice:"yes",prompts:1},
    {options:{ios:true},choice:"yes",prompts:0},
  ]
  for (const entry of cases) {
    const mock = installMock(entry.options)
    try {
      await finishIntakePushActivation(beginIntakePushPermission(mock.button(entry.choice)),"saved-lead","owner")
      expect(mock.prompts).toBe(entry.prompts)
      expect(mock.calls).toHaveLength(0)
    } finally { mock.restore() }
  }
})

test("already active device is checked but not sent another welcome", async () => {
  const mock = installMock({permission:"granted", active:true})
  try {
    await finishIntakePushActivation(beginIntakePushPermission(mock.button("yes")),"saved-lead","tenant")
    expect(mock.prompts).toBe(0)
    expect(mock.calls.map(c=>c.url)).toEqual(["/api/push/status"])
  } finally { mock.restore() }
})

test("subscription error and stalled permission resolve without throwing", async () => {
  const mock = installMock({rejectSubscribe:true})
  try {
    await expect(finishIntakePushActivation(beginIntakePushPermission(mock.button("yes")),"saved-lead","owner")).resolves.toBeUndefined()
    let resolvePermission!: (value:boolean)=>void
    await finishIntakePushActivation(new Promise(resolve=>{ resolvePermission=resolve }),"saved-lead","owner",5)
    resolvePermission(true)
    await Promise.resolve()
    expect(mock.calls).toHaveLength(0)
  } finally { mock.restore() }
})
