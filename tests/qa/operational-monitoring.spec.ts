import { test, expect } from "@playwright/test"
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import ts from "typescript"

const source=(path:string)=>readFileSync(path,"utf8")
function loadHarness(overrides: { duplicate?:boolean; production?:boolean; accepted?:boolean } = {}) {
  const sent:Array<{to:string,subject:string,eventKey:string,text:string}>=[]
  const inserts:Array<Record<string,unknown>>=[]
  const updates:Array<Record<string,unknown>>=[]
  const logs:string[]=[]
  const env={
    VERCEL_ENV:overrides.production===false?"preview":"production",
    VERCEL_GIT_COMMIT_REF:"main",
    VERLO_ZEPTO_EMAIL_LIVE:"true",
    VERLO_EMAIL_DISPATCH_ENABLED:"true",
  }
  const fakeDb={
    from:(table:string)=>{
      if(table!=="verlo_operational_incidents")throw Error("wrong table")
      return {
        insert:(row:Record<string,unknown>)=>({
          select:()=>({
            maybeSingle:async()=>{
              inserts.push(row)
              return overrides.duplicate
                ? {data:null,error:{code:"23505"}}
                : {data:{id:"incident-1",category:row.category,
                  fingerprint:row.fingerprint,notification_attempts:0},error:null}
            }
          })
        }),
        update:(value:Record<string,unknown>)=>{
          updates.push(value)
          const q={eq:()=>q,is:async()=>({error:null})}
          return q
        },
        select:()=>({
          is:()=>({
            lt:()=>({
              order:()=>({
                limit:async()=>({data:[],error:null})
              })
            })
          })
        }),
      }
    },
  }
  const js=ts.transpileModule(source("lib/monitoring/operational-incidents.ts"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText
  const module={exports:{} as Record<string,unknown>}
  runInNewContext(js,{
    module,exports:module.exports,
    require:(name:string)=>{
      if(name==="@/lib/supabase/admin")return {supabaseAdmin:fakeDb}
      if(name==="@/lib/notifications/zeptomail")return {
        sendWithZeptoMail:async(mail:{to:string,subject:string,eventKey:string,text:string})=>{
          sent.push(mail)
          return overrides.accepted===false
            ? {accepted:false,reason:"retryable_http"}
            : {accepted:true,providerId:"accepted",status:200}
        }
      }
      throw Error("Unexpected import "+name)
    },
    process:{env},
    console:{error:(message:string)=>logs.push(message)},
    Date,
  })
  return {
    report:module.exports.recordOperationalIncident as (type:string)=>Promise<void>,
    recover:module.exports.recoverOperationalIncidentAlerts as ()=>Promise<void>,
    sent,inserts,updates,logs,
  }
}

test("one severe payment failure creates durable incident and one safe email",async()=>{
  const h=loadHarness()
  await h.report("mercadopago_webhook_failure")
  expect(h.inserts).toHaveLength(1)
  expect(h.inserts[0].category).toBe("mercadopago_webhook_failure")
  expect(h.sent).toHaveLength(1)
  expect(h.sent[0].to).toBe("hola@verlo.lat")
  expect(h.sent[0].eventKey).toContain("mercadopago_webhook_failure")
  expect(h.sent[0].text).toContain("https://vercel.com/")
  expect(h.updates[0].notified_at).toBeTruthy()
})

test("duplicated webhook errors never send duplicate administrator email",async()=>{
  const h=loadHarness({duplicate:true})
  await h.report("mercadopago_webhook_failure")
  expect(h.sent).toHaveLength(0)
  expect(h.updates).toHaveLength(0)
})

test("preview cannot record production incidents or send real alerts",async()=>{
  const h=loadHarness({production:false})
  await h.report("mercadopago_webhook_failure")
  expect(h.sent).toHaveLength(0)
  expect(h.inserts).toHaveLength(0)
})

test("failed administrator delivery stays eligible for retry",async()=>{
  const h=loadHarness({accepted:false})
  await h.report("signatura_reconcile_failure")
  expect(h.sent).toHaveLength(1)
  expect(h.updates[0].notified_at).toBeUndefined()
  expect(h.updates[0].last_notification_error).toBe("retryable_http")
})

test("Next errors capture only after user interface error and show safe recovery",()=>{
  expect(source("app/layout.tsx")).toContain("capture_exceptions: true")
  for(const p of ["app/error.tsx","app/global-error.tsx"]){
    const s=source(p)
    expect(s).toContain("captureException")
    expect(s).toContain("reset")
    expect(s).toContain("/mi-verlo")
    expect(s).toContain("No repitas")
  }
})

test("critical API failure paths report issues without exposing payment identifiers",()=>{
  const actions=[
    ["app/api/webhooks/mercadopago/route.ts","mercadopago_webhook_failure"],
    ["app/api/webhooks/signatura/route.ts","signatura_webhook_storage_failure"],
    ["app/api/signatura/contract-reconcile/route.ts","signatura_reconcile_failure"],
    ["app/api/admin/email-dispatch/route.ts","email_dispatch_failure"],
    ["app/api/cron/verlo-email-recovery/route.ts","email_recovery_failure"],
  ]
  for(const [path,category] of actions){
    const s=source(path)
    expect(s).toContain("recordOperationalIncident")
    expect(s).toContain(category)
  }
  const core=source("lib/monitoring/operational-incidents.ts")
  expect(core).not.toContain("raw_payload")
  expect(core).not.toContain("user.email")
  expect(core).toContain("error?.code")
})

test("read-only daily monitoring uses protected cron and persistent private table",()=>{
  const config=JSON.parse(source("vercel.json"))
  expect(config.crons.filter((x:{path:string})=>x.path==="/api/cron/operations-health"))
    .toEqual([{path:"/api/cron/operations-health",schedule:"0 14 * * *"}])
  const cron=source("app/api/cron/operations-health/route.ts")
  expect(cron).toContain("CRON_SECRET")
  expect(cron).toContain("VERCEL_GIT_COMMIT_REF")
  expect(cron).toContain('from("signatura_contract_signings")')
  expect(cron).toContain("recoverOperationalIncidentAlerts")
  const schema=source("supabase/migrations/20261201090000_verlo_operational_incidents.sql")
  expect(schema).toContain("enable row level security")
  expect(schema).toContain("revoke all")
  expect(schema).toContain("fingerprint text not null unique")
})

test("new monitoring files parse as TypeScript without malformed TSX/JSX",()=>{
  for(const path of [
    "lib/monitoring/operational-incidents.ts",
    "app/api/cron/operations-health/route.ts",
    "app/error.tsx",
    "app/global-error.tsx",
  ]){
    const file=ts.createSourceFile(path,source(path),ts.ScriptTarget.Latest,true,
      path.endsWith(".tsx")?ts.ScriptKind.TSX:ts.ScriptKind.TS)
    expect(file.parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,"\n")),path).toEqual([])
  }
})
