import { test,expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readContractCaucion } from '../../lib/direct-contact/contract-caucion'
import { checkTraditionalSigningReadiness } from '../../lib/identik/traditional-signing-preflight'
import { DIRECT_CONTACT_ENABLED,closingOpened,closingStarted,directWhatsAppNumber } from '../../lib/direct-contact/flow'
import { mockSigningDb } from './signing-gate-mock'

const fixture = () => ({
 lead_contracts:[{id:'c',lead_match_id:'m',tenant_lead_id:'t',owner_lead_id:'o',status:'agreed',content:'Contract QA',tenant_agreed_at:'2026-12-31',owner_agreed_at:'2026-12-31',direct_guarantee_mode:'personal',direct_caucion_application_id:null as string|null}],
 lead_matches:[{id:'m',tenant_lead_id:'t',owner_lead_id:'o',direct_closing_started_at:'2026-12-31',ready_to_connect_at:null,tenant_post_visit_decision:null,owner_post_visit_decision:null,tenant_paid_at:'2026-12-31'}],
 rentals:[{id:'r',lead_contract_id:'c',lead_match_id:'m',tenant_lead_id:'t'}],
 lead_payments:[{id:'p',status:'approved',lead_contract_id:'c',lead_match_id:'m',tenant_lead_id:'t',consumed_rental_id:'r'}],
 contract_guarantors:[{id:'g',lead_contract_id:'c',status:'accepted',auth_user_id:'g-user',review_status:'approved',document_revision:1,approved_revision:1}],
 caucion_applications:[{id:'application-1',tenant_lead_id:'t',status:'prequalified',decision_expires_at:'2099-01-01',created_at:'2026-12-01'},{id:'application-2',tenant_lead_id:'t',status:'under_review',decision_expires_at:null,created_at:'2026-12-02'}],
 caucion_contract_reviews:[] as Record<string,unknown>[],caucion_events:[] as Record<string,unknown>[],
})

test.describe('direct flow isolation',()=>{
 test.skip(!DIRECT_CONTACT_ENABLED,'Run only with the direct-flow flag and QA URL; uses local mocks, never a remote database.')
 test('first commercial OK is not required and does not prove contractual acceptance',()=>{
  expect(closingStarted({direct_closing_started_at:'2026-12-31'})).toBe(true)
  expect(closingOpened({direct_closing_started_at:'2026-12-31'})).toBe(true)
  expect(closingOpened({ready_to_connect_at:'2026-12-31'})).toBe(false)
  expect(closingStarted({tenant_post_visit_decision:'yes',owner_post_visit_decision:'no'})).toBe(false)
 })
 test('personal guarantee does not inherit active insurance; third signer and payment required',async()=>{
  const data=fixture()
  expect(await checkTraditionalSigningReadiness(mockSigningDb(data),'c','signatura')).toEqual({allowed:true,reason:'no_caucion'})
  expect(await checkTraditionalSigningReadiness(mockSigningDb({...data,contract_guarantors:[]}),'c','signatura')).toEqual({allowed:false,reason:'guarantor_acceptance_pending'})
  expect(await checkTraditionalSigningReadiness(mockSigningDb({...data,lead_payments:[]}),'c','signatura')).toEqual({allowed:false,reason:'verlo_payment_not_verified'})
  data.lead_contracts[0].owner_agreed_at=''
  expect(await checkTraditionalSigningReadiness(mockSigningDb(data),'c','signatura')).toEqual({allowed:false,reason:'both_parties_not_agreed'})
 })
 test('PowerMarket selection is contract-specific, cannot silently fall back to personal',async()=>{
  const data=fixture();data.lead_contracts[0].direct_guarantee_mode='powermarket';data.lead_contracts[0].direct_caucion_application_id='application-1'
  expect((await readContractCaucion(mockSigningDb(data),'c','t','id,status')).data?.map(a=>a.id)).toEqual(['application-1'])
  expect(await checkTraditionalSigningReadiness(mockSigningDb(data),'c','signatura')).toEqual({allowed:false,reason:'conflicting_guarantee'})
  data.contract_guarantors=[]
  expect(await checkTraditionalSigningReadiness(mockSigningDb(data),'c','signatura')).toEqual({allowed:false,reason:'operation_contract_review_pending'})
  const hash=createHash('sha256').update('Contract QA').digest('hex')
  data.caucion_contract_reviews=[{id:'review',application_id:'application-1',lead_contract_id:'c',contract_content_sha256:hash,status:'pending',version:1}]
  data.caucion_events=[{id:'event',application_id:'application-1',event_key:'powermarket:operation_approved:review',event_type:'operation_approved',actor_user_id:'partner',payload:{review_id:'review',contract_id:'c',contract_sha256:hash}}]
  expect(await checkTraditionalSigningReadiness(mockSigningDb(data),'c','signatura')).toEqual({allowed:true,reason:'operation_approved'})
  data.lead_contracts[0].direct_caucion_application_id='missing'
  expect(await checkTraditionalSigningReadiness(mockSigningDb(data),'c','signatura')).toEqual({allowed:false,reason:'caucion_lookup_unavailable'})
 })
 test('valid Argentine WhatsApp number only, no arbitrary URL',()=>{
  expect(directWhatsAppNumber('11 0000 0001')).toBe('5491100000001')
  expect(directWhatsAppNumber('+54 9 11 0000 0001')).toBe('5491100000001')
  expect(directWhatsAppNumber('123')).toBeNull()
 })
 test('consent required, push optional, real permissions reused',()=>{
  const actions=readFileSync('components/IntakePushActions.tsx','utf8')
  expect(actions).toContain('name="direct_contact_consent" required')
  expect(actions).toContain("data-push-opt-in={push?'yes':'no'}")
  expect(actions).not.toContain('name="push_opt_in" required')
  expect(readFileSync('app/api/lead-intake/route.ts','utf8')).toContain('body.direct_contact_consent !== true')
 })
 test('identity spending requires a match request before reservation or provider invocation',()=>{
  const route=readFileSync('app/api/signatura/identity-start/route.ts','utf8')
  const gate=route.indexOf('p_action:"identity_gate"')
  expect(gate).toBeGreaterThan(0)
  expect(gate).toBeLessThan(route.indexOf('.insert({ tenant_user_id: user.id'))
  expect(gate).toBeLessThan(route.indexOf('await createSignaturaIdentityInvitation('))
  const migration=readFileSync('supabase/migrations/20261231133000_direct_contact_demand_and_followup.sql','utf8')
  expect(migration).toContain("actor_role='tenant' and own_ok and other_ok and m.direct_tenant_requested_at is not null")
  expect(migration).toContain("p_action='request' and actor_role='tenant'")
 })
 test('contact readiness is notified to each role and QA never dispatches to real customers',()=>{
  const source=readFileSync('lib/direct-contact/notify-ready.ts','utf8')
  expect(source).toContain('con el inquilino.')
  expect(source).toContain('con el dueño de la propiedad.')
  expect(source).toContain('["tenant","owner"]')
  expect(source).toContain('endsWith("@example.com")')
  expect(source).toContain('direct_contact_ready:"+m.match_id+":"+leadId')
 })

 test('additional insurance offers are not exposed by QA interface or API',()=>{
  const dashboard=readFileSync('app/mi-verlo/page.tsx','utf8')
  const actions=readFileSync('components/DirectContactActions.tsx','utf8')
  const api=readFileSync('app/api/direct-contact/route.ts','utf8')
  expect(dashboard).not.toContain('InsuranceEnquiry')
  expect(actions).not.toContain('Pedir cotización de seguros')
  expect(api).not.toContain('insurance_lead')
  expect(api).not.toContain('"help","insurance"')
  const closure=readFileSync('components/DirectClosingStart.tsx','utf8')
  expect(actions).not.toContain('Seguro de caución VERLO')
  expect(actions).not.toContain('Actualizar estado')
  expect(actions).toContain('/cierre/iniciar?match=')
  expect(closure).toContain('Seguro de caución VERLO')
  expect(closure).toContain('agreed_to_start:true')
 })

})
