// Real VERLO pages, synthetic local sessions and data. Browser intercepts every external request.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync} from 'node:fs'
const base=process.env.LOCAL_VERLO_URL||'http://127.0.0.1:3345'
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base))throw Error('Only loopback permitted')
const out=process.env.VERLO_QA_EVIDENCE_DIR||'/mnt/data/verlo-qa';mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage'],headless:true})
const matchId='00000000-0000-4000-8000-000000000002', now='2026-12-31T16:00:00Z',token='a'.repeat(64)
const owner={id:'owner-lead',full_name:'Clara',email:'owner@example.com',phone:'1100000002'}
const tenant={id:'tenant-lead',full_name:'Martina',email:'tenant@example.com',phone:'1100000001',document_number:'00000000',verification_status:'verified'}
function payload(role,verified){
 const person=role==='owner'?owner:tenant
 const user={id:role==='owner'?'00000000-0000-4000-8000-000000000001':'00000000-0000-4000-8000-000000000003',email:person.email,aud:'authenticated',role:'authenticated',email_confirmed_at:now,created_at:now,app_metadata:{},user_metadata:{}}
 const profile={zone:'Palermo, CABA',neighborhood_labels:['Palermo'],budget_max:900000,desired_property_type:'Departamento',desired_property_types:['Departamento'],desired_rooms:'2 ambientes',income_range:'2000001-3000000',income_proof_type:'salary_receipt',guarantee_types:['surety_insurance','salary_guarantors'],move_timing:'Ahora',identity_verified:verified}
 const property={zone:'Palermo, CABA',neighborhood_labels:['Palermo'],property_type:'Departamento',property_rooms:'2 ambientes',approx_price:'$700.000',approx_price_number:700000,expenses_amount:85000,availability_status:'available_now',accepted_guarantee_types:['surety_insurance','salary_guarantors'],accepted_income_proof_types:['salary_receipt','monotributo'],min_income_ratio:3}
 return {user,body:{ok:true,user:{...user,role,lead_id:person.id,full_name:person.full_name},intake:{id:person.id,role,intent:role==='owner'?'owner_new_listing':'tenant_search',created_at:now,owner:role==='owner'?{...property,price:'$700.000',price_number:700000,rooms:'2 ambientes',availability:'Ahora',media:[]}:null,tenant:role==='tenant'?{...profile,property_type:'Departamento',rooms:'2 ambientes'}:null},summary:{matches:1,operations:0,rentals:0},matches:[{id:matchId,role,score:95,status:'new',created_at:now,direct_contact:true,counterpart:role==='owner'?profile:property,media:role==='tenant'&&existsSync('/tmp/verlo-stock/1.jpg')?[{id:'photo-qa',type:'photo',url:'https://qa.invalid/photo.jpg',key:null,filename:'foto-ilustrativa.jpg',content_type:'image/jpeg'}]:[],interest:{tenant:false,owner:false,ready:false},post_visit:{tenant:null,owner:null},stage:{key:'direct_contact',label:'MATCH COMPATIBLE',action:'VER CONTACTO'},contract:null,rental:null,action_url:null}],operations:[],rentals:[]}}
}
function closing(role,mode,stage){
 const complete=stage!=='draft',agreed=stage==='agreed'||stage==='signed',signed=stage==='signed'
 const legalPerson={full_name:'Persona de ejemplo',dni:'00000000',tax_id:'',civil_status:'soltero',legal_address:'Domicilio de ejemplo',city:'Buenos Aires',province:'Ciudad Autónoma de Buenos Aires',country:'Argentina',postal_code:'1000',phone:'1100000001',email:'tenant@example.com'}
 return {ok:true,signing_completed:signed,rental_active:signed,viewer:{role,lead_id:role==='owner'?owner.id:tenant.id},caucion:mode==='powermarket'?{status:'prequalified',operation_approved:agreed}:null,contract_pricing:{amount:119000,original_amount:119000,discount_ars:0,discount_percent:0,caucion_policy_id:null},contract:{id:'contract-qa',match_id:matchId,status:complete?'agreed'===stage||signed?'agreed':'generated':'draft',monthly_price:complete?700000:null,deposit:complete?700000:null,start_date:complete?'2027-01-15':null,end_date:complete?'2029-01-14':null,adjustment_method:complete?'IPC trimestral':null,terms:complete?{guarantee_type:mode==='personal'?'Garante personal':'Seguro de caución',payment_method:'Transferencia',expenses:'Expensas ordinarias',payment_details:'A acordar',services:'A cargo del inquilino'}:{},content:complete?'CONTRATO DE LOCACIÓN DE VIVIENDA\n\nPlazo: 24 meses. Alquiler: $700.000. Depósito: $700.000.':null,tenant_agreed:agreed,owner_agreed:agreed,tenant_agreed_at:agreed?now:null,owner_agreed_at:agreed?now:null,created_at:now,updated_at:now},match:{id:matchId,score:95,status:'contract_started',direct_closing_started_at:now,ready_to_connect_at:null,tenant_post_visit_decision:null,owner_post_visit_decision:null,tenant_post_visit_decided_at:null,owner_post_visit_decided_at:null,tenant_paid_at:agreed?now:null},tenant,owner,legal:{tenant:complete?legalPerson:{},owner:complete?{...legalPerson,email:owner.email,acting_as:'owner'}:{},signing_place:complete?{city:'Buenos Aires',country:'Argentina',province:'Ciudad Autónoma de Buenos Aires'}:{},property:complete?{street:'Calle de prueba',number:'000',city:'Buenos Aires',province:'Ciudad Autónoma de Buenos Aires',country:'Argentina',postal_code:'1000'}:{},furnishing:complete?{status:'unfurnished'}:{},completeness:{tenant:complete,owner:complete,property:complete,signing_place:complete,furnishing:complete,all:complete}},property:{accepted_guarantee_types:['surety_insurance','salary_guarantors'],address:null,floor_unit:null,neighborhood:'Palermo',property_type:'Departamento',rooms:'2 ambientes',approx_price:'$700.000',approx_price_number:700000,expenses_amount:85000,availability_status:'Ahora',requirements:null,visit_conditions:null,notes:null},review_assets:{ready:true,property_media:[{id:'photo-qa',type:'photo',url:'https://qa.invalid/photo.jpg',position:0,available:true}],tenant_profile:null,tenant_documents:[],checks:{property_media_expected:true,property_media_count:1,property_media_readable:true,tenant_documents_expected:0,tenant_documents_count:0,tenant_documents_readable:true}}}
}
async function capture(p,name,locator){
 await p.waitForTimeout(300)
 await p.addStyleTag({content:'nextjs-portal {display:none !important}'})
 if(locator){
  const viewport=p.viewportSize(), fullHeight=await p.evaluate(()=>document.documentElement.scrollHeight)
  await p.setViewportSize({width:viewport.width,height:Math.max(viewport.height,fullHeight+100)})
  await p.evaluate(()=>window.scrollTo(0,0))
  await locator.screenshot({path:out+'/'+name+'.png',animations:'disabled'})
  await p.setViewportSize(viewport)
 }else await p.screenshot({path:out+'/'+name+'.png',fullPage:true,animations:'disabled'})
 console.log('SCREEN',name)
}
async function contextFor(role){
 const state={verified:false,own:false,other:true,requested:false,opened:false,help:false,mode:'personal',stage:'draft',start:null}
 const c=await browser.newContext({viewport:{width:430,height:920},serviceWorkers:'block'})
 await c.addInitScript(({user})=>{
 const s={access_token:'qa-browser-token',refresh_token:'qa-browser-refresh',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user}
 if(location.hostname==='127.0.0.1')localStorage.setItem('sb-anptswspguyotnasoacq-auth-token',JSON.stringify(s))
 },{user:payload(role,false).user})
 const status=()=>({ok:true,own_consent:state.own,counterpart_consent:state.other,tenant_verified:state.verified,identity_requested:state.requested,has_phone:true,closing_started:!!state.start,can_personal:true,can_powermarket:true,whatsapp_opened_at:state.opened?now:null,help_requested:state.help?now:null})
 await c.route('**/*',async r=>{
 const u=new URL(r.request().url())
 if(u.origin!==base){
  if(u.hostname==='wa.me'){state.opened=true;return r.fulfill({contentType:'text/plain',body:'WhatsApp simulado, no se envió ningún mensaje'})}
  if(u.pathname.includes('logo-verlo.png'))return r.fulfill({path:'public/logo-verlo.png',contentType:'image/png'})
  if((u.hostname==='images.unsplash.com'||u.hostname==='qa.invalid')&&existsSync('/tmp/verlo-stock/1.jpg'))return r.fulfill({path:'/tmp/verlo-stock/1.jpg',contentType:'image/jpeg'})
  return r.fulfill({status:200,contentType:'text/plain',body:'External request blocked by local QA'})
 }
 if(u.pathname==='/api/mi-verlo')return r.fulfill({json:payload(role,state.verified).body})
 if(u.pathname==='/api/direct-contact'){
  const b=r.request().postDataJSON();switch(b.action){
   case 'consent':assert.equal(b.accepted,true);state.own=true;break
   case 'request':if(role==='tenant')state.requested=true;break
   case 'whatsapp':assert.equal(state.own&&state.other&&state.verified,true);state.opened=true;return r.fulfill({json:{ok:true,url:'https://wa.me/549110000000'+(role==='owner'?'1':'2')}})
   case 'help':state.help=true;break
   case 'start':assert.equal(state.own&&state.other&&state.verified&&b.agreed_to_start,true);state.start=b;state.mode=b.guarantee_mode;return r.fulfill({json:{ok:true,url:'/cierre/'+token}})
  }
  return r.fulfill({json:status()})
 }
 if(u.pathname==='/api/signatura/identity-status')return r.fulfill({json:{ok:true,status:state.verified?'verified':'not_started'}})
 if(u.pathname==='/api/signatura/identity-start'){assert.equal(role,'tenant');assert.equal(state.requested,true);assert.equal(r.request().postDataJSON().match_id,matchId);state.verified=true;return r.fulfill({json:{ok:true,status:'verified',created:false}})}
 if(u.pathname==='/api/signatura/identity-reconcile')return r.fulfill({json:{ok:true,status:state.verified?'verified':'not_started'}})
 if(u.pathname==='/api/closing-view')return r.fulfill({json:closing(role,state.mode,state.stage)})
 if(u.pathname==='/api/signatura/contract-signing')return r.fulfill({json:{ok:true,status:state.stage==='signed'?'signed':'not_started',signers:[]}})
 if(u.pathname.startsWith('/api/'))return r.fulfill({json:{ok:false,error:'QA: endpoint not exercised'}})
 return r.continue()
 })
 return {c,state}
}
try{
 const {c,state}=await contextFor('owner'),p=await c.newPage();p.setDefaultTimeout(12000)
 await p.goto(base+'/propietarios');await p.locator('input[name=direct_contact_consent]').waitFor({state:'attached'})
 assert.equal(await p.locator('input[name=direct_contact_consent]').getAttribute('required'),'');assert.equal(await p.locator('input[name=push_opt_in]').getAttribute('required'),null)
 await p.locator('input[name=push_opt_in]').check();await capture(p,'01-owner-consent',p.locator('input[name=push_opt_in]').locator('../..'))
 await p.setViewportSize({width:1280,height:1000});await p.goto(base+'/demo');await p.locator('.demo-step').first().waitFor();await p.waitForTimeout(900)
 // Wait for React to hydrate, then use the built-in stage navigation and actual control.
 for(const i of [1,2,3,4,5,6,7]){
  await p.locator('.demo-step').nth(i).click();await p.getByText('Paso '+(i+1)+' de 8',{exact:true}).waitFor()
  if(i===5){await p.getByRole('button',{name:'Contactar por WhatsApp',exact:true}).click();await p.getByText('Así podés coordinar la visita por WhatsApp.').waitFor()}
  if(i===6){await p.getByRole('button',{name:'Seguro de caución',exact:true}).click();await capture(p,'07-demo-caucion',p.locator('.demo-screen'));await p.getByRole('button',{name:'Garantía personal',exact:true}).click()}
  if([2,4,5,7].includes(i))await capture(p,'0'+(i+1)+'-demo-paso-'+(i+1),p.locator('.demo-screen'))
 }
 await p.setViewportSize({width:430,height:920});await p.goto(base+'/mi-verlo');await p.getByText('Perfil económico',{exact:true}).waitFor();await capture(p,'09-owner-ficha',p.locator('.mv-match-card').first())
 await p.getByRole('button',{name:'Contactar al inquilino por WhatsApp',exact:true}).click();await p.getByRole('button',{name:'Autorizar contacto'}).waitFor()
 await p.getByLabel(/Acepto compartir mi número/).check();await p.getByRole('button',{name:'Autorizar contacto'}).click();await p.getByText('El inquilino todavía debe validar su identidad.').waitFor()
 assert.equal(await p.getByRole('link',{name:'Formalizar alquiler'}).count(),0);assert.equal(await p.getByRole('button',{name:'Actualizar estado'}).count(),0);await capture(p,'10-owner-espera-identidad',p.locator('.mv-match-card').first())
 state.verified=true;await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await p.getByText(/Identidad del inquilino validada. Ya pueden/).waitFor()
 let popupPromise=c.waitForEvent('page');await p.getByRole('button',{name:'Contactar al inquilino por WhatsApp',exact:true}).click();let popup=await popupPromise;await popup.waitForURL('https://wa.me/**');assert.ok(state.opened);await popup.close();await p.getByText(/Identidad del inquilino validada. Ya pueden/).waitFor()
 await p.getByRole('button',{name:'Pedir ayuda a VERLO'}).click();await p.getByRole('button',{name:'Ayuda solicitada ✓'}).waitFor();assert.ok(state.help)
 await capture(p,'11-owner-whatsapp-ayuda',p.locator('.mv-match-card').first())
 assert.equal(await p.getByLabel('Garante personal',{exact:true}).count(),0);assert.equal(await p.getByText('Actualizar estado',{exact:true}).count(),0)
 await p.getByRole('link',{name:'Formalizar alquiler'}).click();await p.waitForURL('**/cierre/iniciar?match=*')
 await p.getByText('Garantía acordada',{exact:true}).waitFor();assert.equal(state.start,null);assert.equal(await p.getByRole('button',{name:'Continuar al contrato'}).isEnabled(),false)
 await p.getByRole('radio',{name:/Garante personal/}).check();await p.getByLabel('Ya conversamos y queremos formalizar este alquiler.').check();await capture(p,'11b-owner-iniciar')
 await p.getByRole('button',{name:'Continuar al contrato'}).click();await p.waitForURL('**/cierre/'+token);assert.equal(state.start.guarantee_mode,'personal')
 await p.waitForTimeout(1500);await capture(p,'12-owner-cierre-personal')
 await c.close()
 const t=await contextFor('tenant'),tp=await t.c.newPage();tp.setDefaultTimeout(15000);t.state.own=true
 await tp.goto(base+'/permanentes');await tp.locator('input[name=direct_contact_consent]').waitFor({state:'attached'});assert.equal(await tp.locator('input[name=direct_contact_consent]').getAttribute('required'),'');await tp.locator('input[name=push_opt_in]').check();await capture(tp,'13-tenant-consent',tp.locator('input[name=push_opt_in]').locator('../..'))
 await tp.goto(base+'/mi-verlo');await tp.getByText('Costo mensual',{exact:true}).waitFor();assert.equal(await tp.getByRole('button',{name:'Validar mi identidad',exact:true}).count(),0);await capture(tp,'14-tenant-ficha',tp.locator('.mv-match-card').first())
 await tp.getByRole('button',{name:'Contactar al propietario por WhatsApp',exact:true}).click();await tp.getByRole('button',{name:'Validar identidad y continuar'}).waitFor();await capture(tp,'15-tenant-validacion-a-demanda',tp.locator('.mv-match-card').first())
 tp.once('dialog',d=>d.accept());await tp.getByRole('button',{name:'Validar identidad y continuar'}).click();await tp.getByText(/Identidad del inquilino validada. Ya pueden/).waitFor();assert.ok(t.state.verified);assert.equal(await tp.getByRole('button',{name:'Actualizar estado'}).count(),0)
 popupPromise=t.c.waitForEvent('page');await tp.getByRole('button',{name:'Contactar al propietario por WhatsApp',exact:true}).click();popup=await popupPromise;await popup.waitForURL('https://wa.me/**');assert.ok(t.state.opened);await popup.close()
 await capture(tp,'16-tenant-whatsapp',tp.locator('.mv-match-card').first())
 assert.equal(await tp.getByRole('radio').count(),0);await tp.getByRole('link',{name:'Formalizar alquiler'}).click();await tp.waitForURL('**/cierre/iniciar?match=*')
 await tp.getByRole('radio',{name:/Seguro de caución VERLO/}).check();await tp.getByLabel('Ya conversamos y queremos formalizar este alquiler.').check();await capture(tp,'16b-tenant-iniciar')
 await tp.getByRole('button',{name:'Continuar al contrato'}).click();await tp.waitForURL('**/cierre/'+token);assert.equal(t.state.start.guarantee_mode,'powermarket')
 await tp.waitForTimeout(1300);await capture(tp,'17-tenant-cierre-caucion')
 t.state.stage='generated';await tp.reload();await tp.waitForTimeout(1000);await capture(tp,'18-tenant-contrato-generado')
 t.state.stage='agreed';await tp.reload();await tp.waitForTimeout(1000);await capture(tp,'19-tenant-contrato-aceptado')
 t.state.stage='signed';await tp.reload();await tp.getByText('ALQUILER ACTIVO',{exact:true}).first().waitFor();await tp.waitForTimeout(300);await capture(tp,'20-tenant-firmas-simuladas')
 await t.c.close()
 console.log('PASS visual: owner and tenant form/consent, demo, cards, identity-on-demand, both WhatsApp links, help and each guarantee selection; closing screens with mocked lifecycle states')
}finally{await browser.close()}
