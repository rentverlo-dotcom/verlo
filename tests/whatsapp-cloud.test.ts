import { test } from "node:test"
import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import { whatsappEnabled, whatsappTemplate, webhookSignatureValid, sendCloudTemplate, hashChallenge } from "../lib/notifications/whatsapp-cloud.ts"

const env = { VERCEL_ENV: "production", NEXT_PUBLIC_SUPABASE_URL:"https://bmgrpcqrdvwculrisasi.supabase.co",
 VERLO_WHATSAPP_ENABLED:"true", WHATSAPP_GRAPH_VERSION:"v27.0", WHATSAPP_PHONE_NUMBER_ID:"1234",
 WHATSAPP_BUSINESS_NUMBER:"5491100000000", WHATSAPP_ACCESS_TOKEN:"fake", WHATSAPP_APP_SECRET:"fake", WHATSAPP_VERIFY_TOKEN:"fake" }
test("disabled and preview fail closed", async () => {
  assert.equal(whatsappEnabled({}), false)
  assert.equal(whatsappEnabled({...env, VERCEL_ENV:"preview"}), false)
  assert.equal(whatsappEnabled({...env, WHATSAPP_ACCESS_TOKEN:""}), false)
  assert.equal(whatsappEnabled(env), true)
  let called = false
  const fakeFetch = (async () => { called = true; throw Error() }) as typeof fetch
  assert.equal((await sendCloudTemplate("5491111111111","verlo_novedad",{},fakeFetch)).status,"failed")
  assert.equal(called,false)
})
test("daily digest only; no reactivation, per-match or unknown event", () => {
  assert.equal(whatsappTemplate("tradicionales","owner_match_digest"),"verlo_coincidencias")
  assert.equal(whatsappTemplate("tradicionales","match_digest_tenant"),"verlo_coincidencias")
  assert.equal(whatsappTemplate("tradicionales","match_created"),null)
  assert.equal(whatsappTemplate("tradicionales","reactivation_match"),null)
  assert.equal(whatsappTemplate("powermarket","application_prequalified"),"verlo_novedad")
  assert.equal(whatsappTemplate("tradicionales","guarantor_auth_link"),null)
})
test("only fixed templates, no sensitive content; acceptance is not delivery", async () => {
  const req = (async (url: string, init: RequestInit) => {
    assert.equal(url,"https://graph.facebook.com/v27.0/1234/messages")
    assert.deepEqual(JSON.parse(String(init.body)),{messaging_product:"whatsapp",to:"5491111111111",type:"template",template:{name:"verlo_novedad",language:{code:"es_AR"}}})
    return Response.json({messages:[{id:"wamid.fake"}]})
  }) as typeof fetch
  assert.deepEqual(await sendCloudTemplate("5491111111111","verlo_novedad",env,req),{status:"accepted",providerId:"wamid.fake"})
  assert.equal((await sendCloudTemplate("5491111111111","arbitrary",env,req)).status,"failed")
})
test("uncertain delivery never marked accepted", async () => {
  const req = (async () => { throw Error("timeout") }) as typeof fetch
  assert.equal((await sendCloudTemplate("5491111111111","verlo_novedad",env,req)).status,"unknown")
})
test("HMAC validates exact body and challenge is hashed", () => {
  const raw = '{"object":"whatsapp_business_account"}'
  const sig = "sha256="+createHmac("sha256","secret").update(raw).digest("hex")
  assert.equal(webhookSignatureValid(raw,sig,"secret"),true)
  assert.equal(webhookSignatureValid(raw+" ",sig,"secret"),false)
  assert.equal(webhookSignatureValid(raw,"sha256=123","secret"),false)
  assert.equal(hashChallenge("secret").length,64)
})
