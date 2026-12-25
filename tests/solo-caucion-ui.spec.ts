import {test,expect,type Page} from '@playwright/test'
test.use({serviceWorkers:'block'})
test.beforeEach(async({page,baseURL},testInfo)=>{
 test.skip(baseURL!=='http://127.0.0.1:3017','Only isolated mock server')
 if(!testInfo.title.startsWith('anonymous visitor')) await page.addInitScript(()=>{
   const exp=Math.floor(Date.now()/1000)+86400
   const token=['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',btoa(JSON.stringify({sub:'qa-user',exp,aud:'authenticated'})).replace(/=/g,''),'fake'].join('.')
   localStorage.setItem('sb-mock-auth-token',JSON.stringify({access_token:token,refresh_token:'mock-refresh',expires_at:exp,expires_in:86400,token_type:'bearer',user:{id:'qa-user',aud:'authenticated',role:'authenticated',email:'tenant@example.com',app_metadata:{},user_metadata:{source:'solo_caucion'}}}))
 })
 await page.route('https://**',route=>route.abort())
})
const now='2026-12-18T14:00:00Z'
const sample={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',status:'submitted',revision:0,full_name:'QA Solo Caución',email:'tenant@example.com',phone:'1112345678',dni:'12345678',cuit_cuil:'20123456786',rent_ars:500000,expenses_ars:100000,income_ars:1500000,property_address:'Domicilio QA',duration_months:24,employment_type:'salary_receipt',premium_ars:null,approved_total_ars:null,quote_valid_until:null,net_premium_ars:null,created_at:now,updated_at:now,documents:{precontract:true,proof:true,supplemental:false,policy:false}}
const reply=(rows:any[])=>({ok:true,requests:rows,source:true,email:'tenant@example.com'})
test('solo application submits with precontract and never creates an intake or match',async({page})=>{
 let submitted=false
 const mutations:string[]=[]
 await page.route('**/api/**',route=>{if(route.request().method()!=='GET')mutations.push(route.request().url());return route.fulfill({json:{ok:true}})})
 await page.route('**/api/caucion?view=tenant',route=>route.fulfill({json:reply(submitted?[sample]:[])}))
 await page.route('**/api/caucion',async route=>{
   expect(route.request().method()).toBe('POST')
   const payload=route.request().postData()||''
   expect(payload).toContain('name="precontract"')
   expect(payload).toContain('name="consent"')
   submitted=true;return route.fulfill({status:201,json:{ok:true,request:sample}})
 })
 await page.goto('/caucion')
 await expect(page.getByRole('heading',{name:'Solicitá tu caución'})).toBeVisible()
 for(const [label,value] of [['Nombre y apellido','QA Solo Caución'],['Email','tenant@example.com'],['Teléfono (con código de área)','1112345678'],['DNI','12345678'],['CUIT/CUIL (11 dígitos)','20123456786'],['Dirección y localidad del alquiler','Domicilio QA'],['Alquiler mensual (ARS)','500000'],['Ingresos mensuales (ARS)','1500000']])await page.getByLabel(label,{exact:true}).fill(value)
 const pdf={name:'qa.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nQA only')}
 await page.getByText('¿Tenés documentación? Podés adjuntarla ahora.').click()
 await page.getByLabel('Precontrato de alquiler externo',{exact:true}).setInputFiles(pdf)
 await page.getByLabel('Comprobante de ingresos',{exact:true}).setInputFiles(pdf)
 await page.getByRole('checkbox').first().check()
 await page.getByRole('button',{name:'Enviar solicitud de caución'}).click()
 await expect(page.getByText('Solicitud recibida',{exact:true})).toBeVisible()
 expect(submitted).toBe(true)
 expect(mutations.filter(u=>/lead-intake|match|contract|payment/.test(u))).toEqual([])
})
test('same PowerMarket dashboard shows standalone requests separately; actions use only new endpoint',async({page})=>{
 let row={...sample};let legacyWrites=0;let patch:any=null
 await page.route('**/api/powermarket/applications',route=>{if(route.request().method()!=='GET')legacyWrites++;return route.fulfill({json:{applications:[{...sample,id:'legacy-id',tenant_lead_id:'legacy',tenant:{full_name:'QA Flujo tradicional',email:'legacy@example.com'},requested_rent_ars:800000,estimated_expenses_ars:0,monthly_income_ars:2000000,created_at:now}]}})})
 await page.route('**/api/caucion?view=partner',route=>route.fulfill({json:reply([row])}))
 await page.route('**/api/caucion',route=>{patch=route.request().postDataJSON();row={...row,status:'prequalified',revision:1,approved_total_ars:600000} as any;return route.fulfill({json:{ok:true,request:row}})})
 await page.goto('/powermarket')
 await expect(page.getByText('QA Flujo tradicional',{exact:true})).toBeVisible()
 const section=page.locator('section').filter({has:page.getByRole('heading',{name:'Caución externa · /caucion'})})
 await expect(section.getByText('QA Solo Caución',{exact:true})).toBeVisible()
 await section.getByRole('button',{name:'Ver ficha'}).click()
 await section.getByRole('button',{name:'Precalificar',exact:true}).click()
 await section.getByRole('button',{name:'Confirmar',exact:true}).click()
 await expect(section.getByRole('row').filter({hasText:'QA Solo Caución'}).getByText('Precalificada',{exact:true})).toBeVisible()
 expect(patch).toMatchObject({view:'partner',id:sample.id,action:'prequalify',coverage:'600000'})
 expect(legacyWrites).toBe(0)
})
test('control shows real standalone commission without inflating the match dashboard',async({page})=>{
 await page.route('**/api/control/commercial?*',route=>route.fulfill({json:{ok:true,asOf:now,people:[],matches:[],totalPeople:0,commercialSender:null}}))
 await page.route('**/api/control/commercial/whatsapp',route=>route.fulfill({json:{ok:true,events:[]}}))
 await page.route('**/api/caucion?view=control',route=>route.fulfill({json:reply([{...sample,status:'issued',premium_ars:300000,net_premium_ars:200000,payment_confirmed_at:now,issued_at:now}])}))
 await page.goto('/control/seguimiento')
 await expect(page.getByRole('heading',{name:'Seguimiento comercial',exact:true})).toBeVisible()
 await expect(page.getByRole('heading',{name:'Caución externa · /caucion'})).toBeVisible()
 await expect(page.getByText('QA Solo Caución',{exact:true})).toBeVisible()
 await expect(page.getByText('Comisión estimada al 50%')).toBeVisible()
 await expect(page.locator('.cards article').filter({hasText:'Matches activos'})).toHaveText(/^\s*0\s*Matches activos\s*$/)
})
test('Mi VERLO without a rental profile still displays its standalone operation',async({page})=>{
 await page.route('**/api/mi-verlo',route=>route.fulfill({status:404,json:{ok:false,error:'User profile not found'}}))
 await page.route('**/api/guarantors/mine',route=>route.fulfill({json:{ok:true,guarantees:[]}}))
 await page.route('**/api/caucion?view=tenant',route=>route.fulfill({json:reply([sample])}))
 await page.goto('/mi-verlo')
 await expect(page.getByRole('heading',{name:'Solo caución',exact:true})).toBeVisible()
 await expect(page.getByText('Solicitud recibida',{exact:true})).toBeVisible()
 await expect(page.getByText('Todavía no tenés Mi Verlo')).not.toBeVisible()
})


test('anonymous visitor can request an indicative quote without authentication',async({page})=>{
 let quote:any=null
 let accessRequests=0
 await page.route('**/api/caucion/access',route=>{accessRequests++;return route.fulfill({json:{ok:true}})})
 await page.route('**/api/caucion/quote',route=>{quote=route.request().postDataJSON();return route.fulfill({status:201,json:{ok:true}})})
 await page.goto('/caucion')
 await expect(page.getByRole('heading',{name:'Cotizá sin registrarte'})).toBeVisible()
 for(const [label,value] of [['Alquiler mensual (ARS)','500000'],['Nombre y apellido','QA Cotización'],['Email','qa-quote@example.com'],['Teléfono con código de área','1112345678']])await page.getByLabel(label,{exact:true}).fill(value)
 await page.getByRole('checkbox').first().check()
 await page.getByRole('button',{name:'Pedir cotización',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Recibimos tu consulta'})).toBeVisible()
 expect(quote).toMatchObject({email:'qa-quote@example.com',rent:'500000',months:'24',consent:true})
 expect(accessRequests).toBe(0)
})
