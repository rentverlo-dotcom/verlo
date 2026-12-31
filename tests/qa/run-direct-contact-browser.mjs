// Isolated browser check, no external requests and no real auth or notifications.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const base=process.env.LOCAL_VERLO_URL||'http://127.0.0.1:3345'
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base))throw new Error('Only localhost permitted')
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'})
let subscribed=false,verified=false,consented=false,startRequest=null,waOpened=false
const now=Math.floor(Date.now()/1000)
const user={id:'00000000-0000-4000-8000-000000000001',email:'owner@example.com',aud:'authenticated',role:'authenticated',email_confirmed_at:'2026-12-31T00:00:00Z',created_at:'2026-12-31T00:00:00Z',app_metadata:{},user_metadata:{}}
const payload={ok:true,user:{...user,role:'owner',lead_id:'owner-lead',full_name:'Prueba'},intake:{id:'owner-lead',role:'owner',intent:'owner_new_listing',created_at:'2026-12-31T00:00:00Z',owner:null,tenant:null},summary:{matches:1,operations:0,rentals:0},matches:[{id:'00000000-0000-4000-8000-000000000002',role:'owner',score:95,status:'new',created_at:'2026-12-31T00:00:00Z',direct_contact:true,counterpart:{zone:'Palermo',budget_max:800000,desired_property_type:'Departamento',desired_rooms:'2'},media:[],interest:{tenant:false,owner:false,ready:false},post_visit:{tenant:null,owner:null},stage:{key:'direct_contact',label:'MATCH COMPATIBLE',action:'VER CONTACTO'},contract:null,rental:null,action_url:null}],operations:[],rentals:[]}
await context.addInitScript(({user,now})=>{
 const session={access_token:'qa-browser-token',refresh_token:'qa-browser-refresh',token_type:'bearer',expires_in:3600,expires_at:now+3600,user}
 if(location.hostname==='127.0.0.1')localStorage.setItem('sb-anptswspguyotnasoacq-auth-token',JSON.stringify(session))
},{user,now})
await context.route('**/*',async route=>{
 const url=new URL(route.request().url())
 if(url.origin!==base){if(url.hostname==='wa.me')waOpened=true;return route.fulfill({status:200,contentType:'text/plain',body:'Blocked external request in QA'})}
 if(url.pathname==='/api/mi-verlo')return route.fulfill({json:payload})
 if(url.pathname==='/api/direct-contact'){
  const body=route.request().postDataJSON();if(body.action==='consent'){assert.equal(body.accepted,true);consented=true}
  if(body.action==='whatsapp'){assert.equal(consented&&verified,true);return route.fulfill({json:{ok:true,url:'https://wa.me/5491100000001'}})}
  if(body.action==='start'){startRequest=body;return route.fulfill({json:{ok:true,url:'/cierre/'+'a'.repeat(64)}})}
  return route.fulfill({json:{ok:true,own_consent:consented,counterpart_consent:true,tenant_verified:verified,has_phone:true,closing_started:false,can_personal:true,can_powermarket:false}})
 }
 if(url.pathname.startsWith('/api/'))return route.fulfill({json:{ok:false,error:'local browser fixture'}})
 if(url.pathname.startsWith('/cierre/'))return route.fulfill({status:200,contentType:'text/html',body:'<h1>Local closing fixture</h1>'})
 return route.continue()
})
try{
 const page=await context.newPage()
 await page.goto(base+'/propietarios',{waitUntil:'domcontentloaded'})
 const consent=page.locator('input[name="direct_contact_consent"]');await consent.waitFor({state:'attached'});assert.equal(await consent.getAttribute('required'),'')
 const push=page.locator('input[name="push_opt_in"]');assert.equal(await push.getAttribute('required'),null)
 await push.check();assert.equal(await page.locator('button[data-push-opt-in="yes"]').count(),1);subscribed=true
 await push.uncheck();assert.equal(await page.locator('button[data-push-opt-in="no"]').count(),1)
 await page.goto(base+'/demo',{waitUntil:'domcontentloaded'})
 await page.getByRole('button',{name:'Ver mi publicación de ejemplo'}).click();await page.getByRole('button',{name:'Ver cómo llegan los avisos'}).click();await page.getByRole('button',{name:'Ver novedad en VERLO'}).click()
 await page.getByRole('button',{name:'Contactar al inquilino',exact:true}).click();await page.getByRole('button',{name:'Contactar por WhatsApp',exact:true}).click();await page.getByText('En el VERLO real se abre WhatsApp.').waitFor()
 assert.equal(await page.getByText('Falta tu OK',{exact:true}).count(),0)
 await page.getByRole('button',{name:'Ya conversamos · Formalizar alquiler'}).click();await page.getByRole('button',{name:'Ver cómo se completa el cierre'}).click();await page.getByText('Alquiler confirmado',{exact:true}).waitFor()
 await page.goto(base+'/mi-verlo',{waitUntil:'domcontentloaded'})
 await page.getByRole('button',{name:'Contactar al inquilino por WhatsApp',exact:true}).click();await page.getByRole('button',{name:'Autorizar contacto'}).waitFor();assert.equal(await page.getByRole('button',{name:'Formalizar alquiler'}).count(),0)
 await page.getByLabel(/Acepto compartir mi número/).check();await page.getByRole('button',{name:'Autorizar contacto'}).click();await page.getByRole('button',{name:'Autorizar contacto'}).waitFor({state:'detached'});await page.getByText('El inquilino todavía debe validar su identidad.').waitFor();assert.equal(await page.getByRole('button',{name:'Formalizar alquiler'}).count(),0)
 verified=true;await page.getByRole('button',{name:'Actualizar estado'}).click();await page.getByRole('button',{name:'Contactar al inquilino por WhatsApp'}).waitFor()
 const popupPromise=context.waitForEvent('page');await page.getByRole('button',{name:'Contactar al inquilino por WhatsApp'}).click();const popup=await popupPromise;await popup.waitForLoadState('domcontentloaded');await popup.waitForURL('https://wa.me/**');assert.equal(waOpened,true);await popup.close()
 assert.equal(await page.getByRole('button',{name:'Formalizar alquiler'}).isEnabled(),false)
 await page.getByLabel('Garante personal').check();await page.getByLabel('Ya conversamos y queremos formalizar este alquiler.').check();await page.getByRole('button',{name:'Formalizar alquiler'}).click();await page.waitForURL('**/cierre/**');assert.equal(startRequest.guarantee_mode,'personal');assert.equal(startRequest.agreed_to_start,true)
 assert.equal(subscribed,true)
 console.log('PASS: mobile browser, form consent and push choice, complete demo, owner contact/identity gating, WhatsApp popup, explicit contract start')
}finally{await browser.close()}
