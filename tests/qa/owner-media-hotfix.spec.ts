import {test,expect} from '@playwright/test'
import {ownerIntakeConsent} from '../../lib/owner-intake-consent'
import {selectOwnerFiles,mergeOwnerFiles} from '../../lib/owner-media-client'
const ID='22222222-2222-4222-8222-222222222222'
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zx7sAAAAASUVORK5CYII=','base64')
test('consentimiento explícito, fecha y versión; push opcional',()=>{
  expect(ownerIntakeConsent({})).toBeNull()
  expect(ownerIntakeConsent({direct_contact_consent:'true'})).toBeNull()
  expect(ownerIntakeConsent({direct_contact_consent:false})).toBeNull()
  expect(ownerIntakeConsent({direct_contact_consent:true,direct_push_requested:false})).toMatchObject({direct_contact_consent_version:'2026-12-31-v1',direct_push_requested:false})
  expect(ownerIntakeConsent({direct_contact_consent:true,direct_push_requested:true})?.direct_push_requested).toBe(true)
})
test('MIME faltante y genérico, archivo inválido y duplicados',()=>{
  const a=new File([PNG],'a.png',{type:'',lastModified:1})
  const b=new File([PNG],'b.png',{type:'application/octet-stream'})
  const {accepted,rejected}=selectOwnerFiles([a,b,new File(['x'],'bad.svg',{type:'image/svg+xml'}),new File([],'vacía.jpg',{type:'image/jpeg'})])
  expect(accepted.map(f=>f.type)).toEqual(['image/png','image/png'])
  expect(rejected).toEqual(['bad.svg','vacía.jpg'])
  expect(mergeOwnerFiles(accepted,accepted)).toHaveLength(2)
})
for (const path of ['/propietarios','/permanentes']) {
  test(path+' formulario real: consentimiento, rechazo HTTP, CORS, reintento sin duplicaciones',async({page})=>{
    let leads=0, presigns=0, fallbacks=0, successfulFallbacks=0, finalizations=0, fail=true
    const payloads:any[]=[]
    await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
    await page.route('**/api/**',r=>r.abort())
    await page.route('**/success?**',r=>r.fulfill({status:200,contentType:'text/html',body:'Publicación recibida'}))
    await page.route('**/api/lead-intake',async r=>{
      leads++;payloads.push(r.request().postDataJSON())
      await r.fulfill({json:{ok:true,lead_id:ID,meta_lead_suppressed:true}})
    })
    await page.route('**/api/r2/presign',async r=>{
      presigns++;const input=r.request().postDataJSON()
      expect(input.contentType).toBe('image/png')
      await r.fulfill({json:{ok:true,key:'test/owner-media/'+ID+'/'+input.filename,uploadUrl:'/api/mock-put/'+input.filename}})
    })
    await page.route('**/api/mock-put/**',async r=>{
      if(r.request().url().endsWith('network.png')) return r.abort('failed')
      await r.fulfill({status:403,body:'signature error'})
    })
    await page.route('**/api/owner-media-upload-fallback?**',async r=>{
      fallbacks++
      expect(r.request().postDataBuffer()?.length).toBe(PNG.length)
      if(fail&&r.request().url().includes('network.png')) return r.fulfill({status:502,json:{ok:false}})
      successfulFallbacks++
      await r.fulfill({json:{ok:true}})
    })
    await page.route('**/api/owner-initial-media',async r=>{
      finalizations++;expect(r.request().postDataJSON().media).toHaveLength(2)
      await r.fulfill({json:{ok:true}})
    })
    await page.goto(path,{waitUntil:'load'})
    await page.waitForFunction(()=>{ const e=document.querySelector('form input[name=full_name]');return e&&Object.keys(e).some(k=>k.startsWith('__reactProps$')) },{},{timeout:20000})
    if(path==='/permanentes') await page.locator('button.path-card').filter({hasText:'Tengo una propiedad'}).click()
    const form=path==='/propietarios'?page.locator('form.owner-form'):page.locator('form.form')
    await expect(form.locator('[name=direct_contact_consent]')).toBeVisible()
    await form.locator('[name=full_name]').fill('Propietario QA')
    await form.locator('[name=phone]').fill('1155550001')
    await form.locator('[name=email]').fill('qa-media@example.com')
    const selects=form.locator('select.select')
    await selects.nth(0).selectOption('02')
    await selects.nth(1).selectOption({label:'Palermo'})
    await expect(form.locator(path==='/propietarios'?'input[name=neighborhood_slug]':'input[name=owner_neighborhood_slug]')).toHaveValue('ar:02:caba:palermo')
    for(const field of ['property_type','property_rooms','approx_price','availability_status']) await form.locator('[name='+field+']').selectOption({index:1})
    if(path==='/permanentes'){
      await form.locator('[name=accepted_income_proof_types]').first().check()
      await form.locator('[name=accepted_guarantee_types]').first().check()
      const ratio=form.locator('[name=min_income_ratio]')
      if(await ratio.count())await ratio.selectOption({index:1})
    }
    const input=form.locator('input[type=file]')
    await input.setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('not media')})
    await expect(form.getByText(/No pudimos seleccionar/)).toBeVisible()
    await input.setInputFiles([{name:'http.png',mimeType:'image/png',buffer:PNG},{name:'network.png',mimeType:'application/octet-stream',buffer:PNG}])
    await expect(form.getByText('2 archivos seleccionados')).toBeVisible()
    const submit=form.getByRole('button',{name:path==='/propietarios'?'Ver si mi propiedad matchea':'Publicar mi propiedad',exact:true})
    await expect(form.locator('[name=push_opt_in]')).not.toBeChecked()
    await submit.click()
    expect(leads).toBe(0)
    await form.locator('[name=direct_contact_consent]').check()
    await submit.click()
    await expect(form.getByText(/No pudimos subir network.png/)).toBeVisible({timeout:20000})
    expect(leads).toBe(1);expect(finalizations).toBe(0)
    expect(presigns).toBe(2);expect(fallbacks).toBe(2);expect(successfulFallbacks).toBe(1)
    expect(payloads[0]).toMatchObject({role:'owner',direct_contact_consent:true,direct_push_requested:false})
    fail=false
    await submit.click()
    await expect(page).toHaveURL(/\/success\?role=owner&lead=/,{timeout:20000})
    expect(leads).toBe(1);expect(presigns).toBe(3);expect(fallbacks).toBe(3);expect(finalizations).toBe(1)
  })
}
