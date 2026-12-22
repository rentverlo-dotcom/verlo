import test from 'node:test'
import assert from 'node:assert/strict'
import {sanitizeAttribution,parseAttribution,applicationPayload} from '../lib/solo-caucion/attribution.ts'
test('allowlist only, no declared financial or identification data',()=>{
 const now=Date.now()
 const result=sanitizeAttribution({utm_source:'facebook',meta_campaign_id:'12345',fbclid:'click_abc',income_ars:'600000',dni:'12345678',email:'name@example.com',utm_content:'name@example.com',captured_at:now},now)
 assert.deepEqual(result,{utm_source:'facebook',meta_campaign_id:'12345',fbclid:'click_abc',captured_at:now})
})
test('expiration, invalid ids, and no fabricated click',()=>{
 const now=Date.now()
 assert.equal(sanitizeAttribution({utm_source:'facebook',captured_at:now-8*86400000},now),null)
 assert.equal(sanitizeAttribution({meta_campaign_id:'bad-value',captured_at:now},now),null)
 assert.equal(parseAttribution('not json'),null)
 assert.equal(applicationPayload('abc',new Date(now).toISOString(),{utm_source:'instagram',captured_at:now}),null)
})
test('stable dedicated event, minimal payload and no PII',()=>{
 const now=Date.now(), time=new Date(now).toISOString()
 const a={fbclid:'real_click',captured_at:now,utm_source:'facebook'}
 const first=applicationPayload('abc',time,a),second=applicationPayload('abc',time,a)
 assert.deepEqual(first,second)
 assert.deepEqual(first.data[0],{event_name:'SubmitApplication',event_time:Math.floor(now/1000),event_id:'solo_caucion:abc',action_source:'website',event_source_url:'https://verlo.lat/caucion',user_data:{fbc:'fb.1.'+now+'.real_click'}})
})
