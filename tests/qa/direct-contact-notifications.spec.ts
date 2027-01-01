// Real notification code, synthetic DB, simulated transport. Never connect to any remote service.
import { test,expect } from '@playwright/test'
import { mkdirSync,writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import webpush from 'web-push'
import { runInNewContext } from 'node:vm'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

test('contact-ready both recipients, outbox/push independence, no duplicate or live delivery, SW receives exact copy',async()=>{
 const hook=registerHooks({resolve(specifier,context,next){return next(specifier==='next/server'?'next/server.js':specifier,context)}})
 const prior={...process.env}, oldFetch=global.fetch, oldSend=webpush.sendNotification
 const keys=webpush.generateVAPIDKeys()
 Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:'https://anptswspguyotnasoacq.supabase.co',NEXT_PUBLIC_VERLO_DIRECT_CONTACT:'true',SUPABASE_SERVICE_ROLE_KEY:'qa-fictitious',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'qa/verlo-e2e',VERLO_DIRECT_CONTACT_QA_NOTIFY:'true',NEXT_PUBLIC_VAPID_PUBLIC_KEY:keys.publicKey,VAPID_PRIVATE_KEY:keys.privateKey,VAPID_SUBJECT:'mailto:qa@example.com'})
 global.fetch=async()=>{throw Error('QA external requests forbidden')}
 const sent:any[]=[]
 webpush.sendNotification=(async (sub:any,body:string)=>{expect(sub.endpoint).toMatch(/^https:\/\/qa\.invalid\//);sent.push(JSON.parse(body));return {statusCode:201}}) as any
 const tables:Record<string,any[]>={lead_intake:[{id:'tl',email:'tenant@example.com',role:'tenant',phone_normalized:'5491100000001'},{id:'ol',email:'owner@example.com',role:'owner',phone_normalized:'5491100000002'}],push_subscriptions:[{id:'ts',lead_id:'tl',role:'tenant',endpoint:'https://qa.invalid/t',p256dh:'fake',auth:'fake',revoked_at:null},{id:'os',lead_id:'ol',role:'owner',endpoint:'https://qa.invalid/o',p256dh:'fake',auth:'fake',revoked_at:null}],lead_notification_events:[],verlo_email_outbox:[],push_delivery_receipts:[]}
 const {supabaseAdmin}=await import('../../lib/supabase/admin')
 const originalFrom=supabaseAdmin.from
 function from(name:string){
  const list=tables[name];if(!list)throw Error('unexpected table '+name)
  let op='select',input:any,filters:((r:any)=>boolean)[]=[]
  const exec=()=>{
   let rows=list.filter(r=>filters.every(f=>f(r)))
   if(op==='insert'){
    if(input.event_key&&list.some(r=>r.event_key===input.event_key))return {data:null,error:{code:'23505'}}
    const row={id:randomUUID(),...input};list.push(row);rows=[row]
   }else if(op==='update'){rows.forEach(r=>Object.assign(r,input))}
   return {data:rows,error:null}
  }
  const q:any={select:()=>q,insert:(r:any)=>{op='insert';input=r;return q},update:(r:any)=>{op='update';input=r;return q},eq:(k:string,v:any)=>{filters.push(r=>r[k]===v);return q},is:(k:string,v:any)=>{filters.push(r=>r[k]===v);return q},in:(k:string,v:any[])=>{filters.push(r=>v.includes(r[k]));return q},ilike:(k:string,v:string)=>{filters.push(r=>String(r[k]).toLowerCase()===v.toLowerCase());return q},maybeSingle:async()=>{const r=exec();return {...r,data:r.data?.[0]??null}},then:(resolve:any,reject:any)=>Promise.resolve(exec()).then(resolve,reject)}
  return q
 }
 ;(supabaseAdmin as any).from=from
 try{
  const {notifyDirectReady,directReadyCopy,notifyDirectContractCompleted}=await import('../../lib/direct-contact/notify-ready')
  const pair={match_id:'match-qa',tenant_lead_id:'tl',tenant_email:'tenant@example.com',owner_lead_id:'ol',owner_email:'owner@example.com'}
  const db={rpc:async()=>({data:[pair,{...pair,match_id:'unsafe',tenant_email:'not-synthetic@verlo.lat'}],error:null})} as any
  await notifyDirectReady(db);await notifyDirectReady(db)
  expect(tables.lead_notification_events).toHaveLength(2)
  expect(tables.verlo_email_outbox).toHaveLength(2)
  expect(sent).toHaveLength(0)
  expect(tables.verlo_email_outbox.map(x=>x.recipient_email).sort()).toEqual(['owner@example.com','tenant@example.com'])
  // Simulate the non-QA push transport locally; the provider is replaced above, no real DB/network.
  process.env.VERCEL_GIT_COMMIT_REF='local-qa-simulation'
  await notifyDirectReady(db);await notifyDirectReady(db)
  expect(sent).toHaveLength(2)
  expect(tables.push_delivery_receipts).toHaveLength(2)
  expect(tables.push_delivery_receipts.every(r=>r.provider_accepted_at)).toBe(true)
  expect(tables.lead_notification_events.every(r=>r.status==='sent')).toBe(true)
  expect(tables.verlo_email_outbox).toHaveLength(2)
  // Check actual native service worker displaying each role-specific payload.
  const handlers=new Map<string,any>(),displayed:any[]=[]
  runInNewContext(readFileSync('public/sw.js','utf8'),{self:{location:{origin:'https://verlo.lat'},registration:{showNotification:async(title:string,options:any)=>{displayed.push({title,...options})}},addEventListener:(k:string,v:any)=>handlers.set(k,v)},fetch:async()=>new Response('{}'),URL,console})
  for(const payload of sent){let work:any;handlers.get('push')({data:{json:()=>payload},waitUntil:(p:any)=>{work=p}});await work}
  expect(displayed).toHaveLength(2)
  const {renderVerloEmail}=await import('../../lib/notifications/verlo-email-templates')
  const {sendWithZeptoMail}=await import('../../lib/notifications/zeptomail')
  const out=process.env.VERLO_QA_EVIDENCE_DIR
  if(out)mkdirSync(out,{recursive:true})
  for(const role of ['tenant','owner'] as const){
    const copy=directReadyCopy(role),row=tables.verlo_email_outbox.find(r=>r.recipient_role===role)
    const payload=sent.find(r=>r.lead_id===(role==='tenant'?'tl':'ol'))
    expect(payload.body).toBe(copy.body);expect(row.notification_body).toBe(copy.body)
    expect(displayed.some(r=>r.title===copy.title&&r.body===copy.body)).toBe(true)
    const email=renderVerloEmail({area:'tradicionales',role,type:row.event_type,title:row.notification_title,body:row.notification_body,url:row.destination_url})
    expect(email.text).toContain(copy.body);expect(email.url).toBe('https://verlo.lat/mi-verlo')
    const res=await sendWithZeptoMail({to:row.recipient_email,subject:email.subject,html:email.html,text:email.text,eventKey:row.event_key},{enabled:true,apiKey:'qa-fictitious',fetcher:async(_url,opts)=>{const p=JSON.parse(String(opts?.body));expect(JSON.stringify(p)).toContain(row.recipient_email);return new Response(JSON.stringify({message:'OK',data:[{code:'EM_104'}],request_id:'qa-mock'}),{status:200})}})
    expect(res.accepted).toBe(true)
    if(out)writeFileSync(out+'/email-'+role+'.html',email.html)
  }
  if(out)writeFileSync(out+'/push-payloads.json',JSON.stringify(displayed,null,2))
  const completed={contract:{id:'contract-qa',owner_lead_id:'ol',tenant_lead_id:'tl'},ownerEmail:'owner@example.com',tenantEmail:'tenant@example.com'}
  process.env.VERCEL_GIT_COMMIT_REF='qa/verlo-e2e'
  await notifyDirectContractCompleted(completed);await notifyDirectContractCompleted(completed)
  process.env.VERCEL_GIT_COMMIT_REF='local-qa-simulation'
  await notifyDirectContractCompleted(completed);await notifyDirectContractCompleted(completed)
  await notifyDirectContractCompleted({...completed,tenantEmail:'real@verlo.lat'})
  expect(tables.verlo_email_outbox).toHaveLength(4)
  expect(sent).toHaveLength(4)
  for(const row of tables.verlo_email_outbox.filter(x=>x.event_type==='rental_confirmed')){
    const mail=renderVerloEmail({area:'tradicionales',role:row.recipient_role,type:row.event_type,title:row.notification_title,body:row.notification_body,url:row.destination_url})
    expect(mail.text).toContain('descargar tu contrato firmado y las evidencias')
    if(out)writeFileSync(out+'/email-completed-'+row.recipient_role+'.html',mail.html)
  }
  if(out)writeFileSync(out+'/push-completed.json',JSON.stringify(sent.slice(2),null,2))
  const reconcile=readFileSync('lib/signatura/contract-reconcile-service.ts','utf8')
  expect(reconcile.lastIndexOf('await notifyDirectContractCompleted(participants)')).toBeGreaterThan(reconcile.lastIndexOf('Unexpected rental state after signature verification'))

 }finally{hook.deregister();(supabaseAdmin as any).from=originalFrom;webpush.sendNotification=oldSend;global.fetch=oldFetch;for(const k of Object.keys(process.env))if(!(k in prior))delete process.env[k];Object.assign(process.env,prior)}
})
