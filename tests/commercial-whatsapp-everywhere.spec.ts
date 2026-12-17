import {test,expect} from '@playwright/test'

test('commercial WhatsApp records from all tabs, shares one ledger, never sends on opening',async({page,baseURL})=>{
  if(!baseURL||!/^http:\/\/127\.0\.0\.1:3017$/.test(baseURL))throw new Error('This test runs only on the isolated local server')
  const matchId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  const now='2026-12-17T14:00:00Z'
  const common={zone:'Olivos',first:now,recentFirst:now,forms:1,stage:'Con match',matchCount:1,application:'Sin solicitud registrada',hasApplication:false,applicationStatus:null,applicationApprovedTotal:null,applicationDecidedAt:null,photos:0,emailAcceptedAt:null,legacySentAt:null,emailFailedAt:null,pushActive:0,pushAccepted:null,delivered:null,displayed:null,clicked:null,opened:null,last:now,next:'Revisar coincidencia',matchIds:[matchId]}
  const tenant={...common,key:'tenant:tenant@example.com',name:'QA Tenant',email:'tenant@example.com',phone:'1112345678',role:'tenant',hasApplication:true,applicationStatus:'submitted',application:'submitted'}
  const owner={...common,key:'owner:owner@example.com',name:'QA Owner',email:'owner@example.com',phone:'1198765432',role:'owner'}
  const match={id:matchId,tenant:tenant.name,tenantEmail:tenant.email,tenantPhone:tenant.phone,owner:owner.name,ownerEmail:owner.email,ownerPhone:owner.phone,zone:'Olivos',tenantKey:tenant.key,ownerKey:owner.key,score:80,step:1,stage:'Con match',discarded:false,created:now,last:now,tenantInterest:null,ownerInterest:null,verified:null,application:'submitted',hasApplication:true,policy:'Sin póliza vinculada',next:'Mostrar coincidencia'}
  const saved:Record<string,any>[]=[]
  const posts:Record<string,any>[]=[]
  await page.addInitScript(()=>{
    const expires_at=Math.floor(Date.now()/1000)+86400
    const token=['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',btoa(JSON.stringify({sub:'qa-user',exp:expires_at,aud:'authenticated'})).replace(/=/g,''),'fake'].join('.')
    localStorage.setItem('sb-mock-auth-token',JSON.stringify({access_token:token,refresh_token:'mock-refresh',expires_at,expires_in:86400,token_type:'bearer',user:{id:'qa-user',aud:'authenticated',role:'authenticated',email:'qa@example.com',app_metadata:{},user_metadata:{}}}))
  })
  // Nothing can reach Supabase, WhatsApp, or any email/notification provider.
  await page.route('https://**',route=>route.abort())
  await page.route('**/api/control/commercial?*',route=>route.fulfill({json:{ok:true,asOf:now,people:[tenant,owner],matches:[match],totalPeople:2,commercialSender:null}}))
  await page.route('**/api/control/commercial/whatsapp',async route=>{
    if(route.request().method()==='GET')return route.fulfill({json:{ok:true,events:saved}})
    if(route.request().method()!=='POST')return route.abort()
    const body=route.request().postDataJSON();posts.push(body)
    const event={...body,id:'event-'+posts.length,created_at:new Date().toISOString(),actor_user_id:'qa-user'}
    saved.unshift(event)
    return route.fulfill({status:201,json:{ok:true,event}})
  })
  await page.goto('/control/seguimiento')
  await expect(page.getByRole('heading',{name:'Seguimiento comercial'})).toBeVisible()
  const priorities=page.getByRole('row').filter({hasText:'QA Tenant'}).first()
  await priorities.getByRole('button',{name:'Registrar gestión',exact:true}).click()
  await expect(page.getByRole('dialog',{name:'Registrar gestión de WhatsApp'})).toBeVisible()
  expect(posts).toHaveLength(0)
  await page.getByRole('button',{name:'Cancelar',exact:true}).click()
  expect(posts).toHaveLength(0)
  await priorities.getByRole('button',{name:'Registrar gestión',exact:true}).click()
  await page.getByLabel('Nota opcional').fill('QA: contacto confirmado')
  await page.getByRole('button',{name:'Guardar registro',exact:true}).click()
  await expect(page.getByText('Gestión guardada en el historial compartido.')).toBeVisible()
  expect(posts).toHaveLength(1)
  expect(posts[0]).toMatchObject({email:tenant.email,role:'tenant',status:'sent',lead_match_id:null,note:'QA: contacto confirmado'})
  await page.getByRole('button',{name:'Cerrar',exact:true}).click()
  await expect(priorities.getByText(/WhatsApp: WhatsApp enviado/)).toBeVisible()
  await page.getByRole('button',{name:'Matches',exact:true}).click()
  const row=page.getByRole('row').filter({hasText:'QA Owner'})
  await row.getByRole('button',{name:'Registrar gestión',exact:true}).last().click()
  await expect(page.getByLabel('Match relacionado')).toHaveValue(matchId)
  await page.getByLabel('Resultado').selectOption('followup')
  await page.getByLabel('Próximo seguimiento').fill('2099-12-30T12:00')
  await page.getByRole('button',{name:'Guardar registro',exact:true}).click()
  await expect(page.getByText('Gestión guardada en el historial compartido.')).toBeVisible()
  expect(posts).toHaveLength(2)
  expect(posts[1]).toMatchObject({email:owner.email,role:'owner',status:'followup',lead_match_id:matchId})
  expect(posts[1].followup_at).toBeTruthy()
  await page.getByRole('button',{name:'Cerrar',exact:true}).click()
  for(const tab of ['Personas','Comunicaciones']){
    await page.getByRole('button',{name:tab,exact:true}).click()
    const ownerRow=page.getByRole('row').filter({hasText:'QA Owner'})
    await expect(ownerRow.getByRole('button',{name:'Registrar gestión',exact:true})).toBeVisible()
    await expect(ownerRow.getByText(/WhatsApp: Seguimiento pendiente/)).toBeVisible()
  }
  await page.getByRole('button',{name:'WhatsApp manual',exact:true}).click()
  await page.getByRole('button',{name:'Todos',exact:true}).click()
  await expect(page.getByRole('row').filter({hasText:'QA Tenant'}).getByText('WhatsApp enviado',{exact:true})).toBeVisible()
  await expect(page.getByRole('row').filter({hasText:'QA Owner'}).getByText('Seguimiento pendiente',{exact:true})).toBeVisible()
  expect(posts).toHaveLength(2)
})
