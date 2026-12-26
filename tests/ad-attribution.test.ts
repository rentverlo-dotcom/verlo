import test from 'node:test'
import assert from 'node:assert/strict'
import { attributionIds,realAdCounts } from '../lib/admin/ad-attribution.ts'
const campaign='120257268621760670',adset='120257268621780670',ad='120257268762340670'
const owner={id:'one',role:'owner',email:'owner@example.net',created_at:'2026-12-20T10:00:00Z',utm_campaign:campaign,utm_content:ad,utm_term:adset}
test('uses numeric UTM IDs and detects canonical conflicts',()=>{
  assert.deepEqual(attributionIds(owner),{campaignId:campaign,adsetId:adset,adId:ad,conflict:false})
  assert.equal(attributionIds({...owner,meta_ad_id:'123456'}).conflict,true)
})
test('deduplicates by email and role, preserves tenants from owner campaigns, never guesses missing IDs',()=>{
  const report=realAdCounts([owner,{...owner,id:'two',email:' OWNER@example.net ',created_at:'2026-12-21T10:00:00Z'}, {...owner,id:'three',role:'tenant'}, {...owner,id:'four',email:'unknown@example.net',utm_content:''},{...owner,id:'five',email:'conflict@example.net',meta_ad_id:'123456'}])
  assert.deepEqual(report,{groups:[{adId:ad,adsetId:adset,campaignId:campaign,owner:1,tenant:1}],noId:1,conflicts:1,owners:3,tenants:1})
})
