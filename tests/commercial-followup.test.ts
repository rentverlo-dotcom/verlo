import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {whatsappNumber,mailtoLink} from '../lib/admin/commercial-contacts.ts'
import {buildFollowup,stageForMatch,canAccessCommercial} from '../lib/admin/commercial-followup.ts'
const empty={contracts:[],payments:[],signings:[],apps:[],policies:[],email:[],outbox:[],push:[],receipts:[],tenantLinks:[],ownerLinks:[],media:[]}
const leads=[{id:'t1',role:'tenant',email:' TEST@REAL.TEST ',created_at:'2026-12-10T00:00:00Z'},{id:'t2',role:'tenant',email:'test@real.test',created_at:'2026-12-11T00:00:00Z'},{id:'o',role:'owner',email:'owner@real.test',created_at:'2026-09-01T00:00:00Z'},{id:'fake',role:'owner',email:'x@example.com',created_at:'2026-12-10T00:00:00Z'}]
const match={id:'m',tenant_lead_id:'t1',owner_lead_id:'o',created_at:'2026-12-11T00:00:00Z',status:'new'}
test('same person across forms, historical counterpart, and real milestone rather than status',()=>{
 const report=buildFollowup({...empty,leads,matches:[{...match,tenant_interest_at:'2026-12-12T00:00:00Z'},{...match,id:'bad',owner_lead_id:'fake'}],apps:[{id:'a',tenant_lead_id:'t2',submitted_at:'2026-12-11T00:00:00Z',status:'submitted'}]},'launch')
 assert.equal(report.totalPeople,1);assert.equal(report.people[0].forms,2);assert.equal(report.people[0].stage,'Interés de una parte');assert.equal(report.matches.length,1);assert.equal(report.matches[0].hasApplication,true);assert.equal(report.matches[0].application,'Solicitud en otro formulario')
})
test('signed is a completed operation even if match status remained new',()=>{assert.equal(stageForMatch(match,[{id:'c'}],[{status:'approved',approved_at:'2026-12-12'}],[{status:'completed',completed_at:'2026-12-13'}]).stage,'Firma completada')})
test('no data is not fabricated, revoked push is not active, no mail read inferred',()=>{const r=buildFollowup({...empty,leads,matches:[],push:[{lead_id:'t1',revoked_at:'2026-12-12'}],outbox:[{recipient_email:'test@real.test',recipient_role:'tenant',status:'accepted',accepted_at:'2026-12-12'}]},'launch');assert.equal(r.people[0].pushActive,0);assert.equal(r.people[0].opened,null);assert.equal(r.people[0].emailAcceptedAt,'2026-12-12')})
test('discarded match is not active',()=>{const r=buildFollowup({...empty,leads,matches:[{...match,status:'discarded'}]},'launch');assert.equal(r.people[0].matchCount,0);assert.equal(r.matches[0].stage,'Descartado')})

test('commercial access requires verified allowlisted email',()=>{
 const ale={email:' AEDEVINCENZI@gmail.com ',email_confirmed_at:'2026-12-10'}
 assert.equal(canAccessCommercial(ale,'aedevincenzi@gmail.com'),true)
 assert.equal(canAccessCommercial(ale),false)
 assert.equal(canAccessCommercial({...ale,email_confirmed_at:null},'aedevincenzi@gmail.com'),false)
 assert.equal(canAccessCommercial({email:'stranger@gmail.com',email_confirmed_at:'2026-12-10'},'aedevincenzi@gmail.com'),false)
})
test('Alejandro real lead survives while two historical test records do not',()=>{
 const a={id:'4ef4d40e-ba2b-4119-a035-f3e2f87b2a0c',email:'aedevincenzi@gmail.com',role:'tenant',created_at:'2026-12-11T12:00:00Z'}
 const r=buildFollowup({...empty,leads:[a,{...a,id:'f19efcd0-3f34-4a29-b24f-00c2534eb365'},{...a,id:'438fca2c-742f-4844-abcb-6f8d55459b9f'}],matches:[],outbox:[{recipient_email:a.email,status:'accepted',accepted_at:'2026-12-08'}]},'all')
 assert.equal(r.totalPeople,1);assert.equal(r.people[0].forms,1);assert.equal(r.people[0].emailAcceptedAt,null)
})

test('prequalified amount and decision remain visible even when the match has no interest',()=>{
 const r=buildFollowup({...empty,leads,matches:[match],apps:[{tenant_lead_id:'t1',status:'prequalified',submitted_at:'2026-12-11',decided_at:'2026-12-12',approved_max_total_ars:'1000000.00'}]},'launch')
 assert.equal(r.people[0].applicationStatus,'prequalified')
 assert.equal(r.people[0].applicationApprovedTotal,'1000000.00')
 assert.equal(r.people[0].matchCount,1)
 assert.equal(r.matches[0].stage,'Con match')
})

test('WhatsApp links handle stored Argentine numbers without inventing incomplete numbers',()=>{
 for(const input of ['+54 9 11 1234-5678','1112345678','91112345678','01112345678','541112345678']) assert.equal(whatsappNumber(input),'5491112345678')
 assert.equal(whatsappNumber('+1 202 555 0123'),'12025550123')
 assert.equal(whatsappNumber('1234'),null)
 assert.equal(whatsappNumber('javascript:alert(1)'),null)
 assert.equal(mailtoLink('usuario+verlo@example.com'),'mailto:usuario%2Bverlo@example.com')
 assert.equal(mailtoLink('test@example.com?bcc=else@example.com'),null)
})
test('matches expose contact fields from both source forms for the authorized panel',()=>{
 const enriched=leads.map(l=>({...l,phone:'1112345678'}))
 const r=buildFollowup({...empty,leads:enriched,matches:[match]},'launch')
 assert.equal(r.matches[0].tenantPhone,'1112345678')
 assert.equal(r.matches[0].ownerPhone,'1112345678')
})

test('contact controls do not expose obsolete Zoho links or a blank composer',()=>{
 const source=readFileSync(new URL('../app/control/seguimiento/page.tsx',import.meta.url),'utf8')
 assert.doesNotMatch(source,/mail\.zoho\.com|Abrir redacción|zohoComposeLink/)
 assert.match(source,/Copiar email/)
 assert.match(source,/https:\/\/wa\.me\//)
})

import {parseCommercialMail,escapeMailPattern} from '../lib/admin/commercial-mail.ts'
test('manual contact mail rejects header injection, multiple recipients and empty messages',()=>{
 assert.deepEqual(parseCommercialMail({to:' User+verlo@example.com ',subject:' Hola ',body:' Mensaje\nreal '}),{to:'user+verlo@example.com',subject:'Hola',body:'Mensaje\nreal'})
 for(const to of ['a@example.com,b@example.com','a@example.com\r\nBcc: b@example.com','a@example.com>','a@example.com?bcc=b@example.com'])assert.equal(parseCommercialMail({to,subject:'Hola',body:'Mensaje'}),null)
 assert.equal(parseCommercialMail({to:'a@example.com',subject:'Hola\r\nBcc: b@example.com',body:'Mensaje'}),null)
 assert.equal(parseCommercialMail({to:'a@example.com',subject:'Hola',body:' '}),null)
 assert.equal(escapeMailPattern('a_b%c@example.com'),'a\\_b\\%c@example.com')
})
test('manual compose posts only on an explicit submit and never navigates to Zoho',()=>{
 const source=readFileSync(new URL('../app/control/seguimiento/page.tsx',import.meta.url),'utf8')
 assert.match(source,/onSubmit=\{e=>\{e.preventDefault\(\);void send\(\)\}\}/)
 assert.match(source,/fetch\('\/api\/control\/commercial\/mail'/)
 assert.doesNotMatch(source,/mail\.zoho\.com|Abrir redacción/)
})
