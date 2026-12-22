import test from 'node:test'
import assert from 'node:assert/strict'
import {whatsappNumber} from '../../lib/admin/commercial-contacts.ts'
import {transition,actionsFor,documentsReady,amount,validCuit,terminal,type Row} from '../../lib/solo-caucion/model.ts'
const now=new Date('2026-12-18T14:00:00Z')
const base:Row={id:'00000000-0000-4000-8000-000000000001',status:'submitted',revision:0,premium_ars:null,quote_valid_until:null,approved_total_ars:null,rent_ars:500000,expenses_ars:100000,net_premium_ars:null,duration_months:24,property_address:'Calle de prueba 123',precontract_key:'test/precontract',proof_key:'test/proof',employment_type:'salary_receipt'}
const row=(status:Row['status'],values:Partial<Row>={}):Row=>({...base,status,...values})
test('external request progresses through its own approval, quote, acceptance, payment and issue',()=>{
  const reviewed=transition(base,'partner','review',{},now)
  assert.deepEqual(reviewed,{status:'under_review'})
  const approved=transition(row('under_review'),'partner','prequalify',{coverage:600000},now)
  assert.equal(approved.status,'prequalified')
  const quoted=transition(row('prequalified',approved as Partial<Row>),'partner','quote',{premium:300000,valid_until:'2026-12-19T14:00:00Z'},now)
  assert.equal(quoted.status,'quoted')
  const quote=row('quoted',{premium_ars:300000,quote_valid_until:'2026-12-19T14:00:00Z'})
  assert.equal(transition(quote,'tenant','accept',{},now).status,'quote_accepted')
  assert.equal(transition(row('quote_accepted'),'partner','request_payment',{note:'Coordinar con PowerMarket'},now).status,'payment_pending')
  const paid=transition(row('payment_pending',{premium_ars:300000}),'partner','confirm_payment',{confirmed:true,payment_reference:'TEST ONLY',net_premium:200000},now)
  assert.equal(paid.status,'payment_confirmed')
  assert.equal(paid.net_premium_ars,200000)
  assert.equal(transition(row('payment_confirmed'),'partner','issue',{insurer:'Aseguradora QA',policy_number:'QA-001'},now).status,'issued')
})
test('unverified coverage cannot be approved',()=>assert.throws(()=>transition(base,'partner','prequalify',{coverage:599999},now)))
test('tenant cannot approve, quote, confirm payment, record net or issue a policy',()=>{
 for(const action of ['prequalify','quote','confirm_payment','record_net','issue'] as const)assert.throws(()=>transition(row('submitted'),'tenant',action,{},now))
})
test('partner cannot accept the quote on behalf of the tenant',()=>assert.throws(()=>transition(row('quoted'),'partner','accept',{},now)))
test('expired quote cannot be accepted',()=>assert.throws(()=>transition(row('quoted',{quote_valid_until:'2026-12-18T13:59:00Z'}),'tenant','accept',{},now)))
test('missing reference or confirmation cannot mark payment confirmed',()=>{
 assert.throws(()=>transition(row('payment_pending'),'partner','confirm_payment',{payment_reference:'QA',confirmed:false},now))
 assert.throws(()=>transition(row('payment_pending'),'partner','confirm_payment',{confirmed:true},now))
})
test('payment confirmation does not imply issuance; no premature issuance',()=>{
 assert.throws(()=>transition(row('payment_pending'),'partner','issue',{insurer:'QA',policy_number:'QA'},now))
 assert.equal(terminal('payment_confirmed'),false)
 assert.equal(terminal('issued'),true)
})
test('net premium is optional but never exceeds the actual quote',()=>{
 assert.throws(()=>transition(row('payment_pending',{premium_ars:100}),'partner','confirm_payment',{payment_reference:'QA',confirmed:true,net_premium:101},now))
 assert.equal(transition(row('payment_pending',{premium_ars:100}),'partner','confirm_payment',{payment_reference:'QA',confirmed:true},now).net_premium_ars,null)
 assert.throws(()=>transition(row('issued',{premium_ars:100}),'partner','record_net',{net_premium:101},now))
})
test('additional documents cycle and rejection reason',()=>{
 assert.throws(()=>transition(base,'partner','request_info',{},now))
 assert.equal(transition(base,'partner','request_info',{note:'Adjuntar recibo'},now).status,'more_info_required')
 assert.equal(transition(row('more_info_required'),'tenant','resubmit',{},now).status,'submitted')
 assert.throws(()=>transition(base,'partner','reject',{},now))
})
test('cannot withdraw after acceptance or payment',()=>{
 for(const status of ['quote_accepted','payment_pending','payment_confirmed','issued'] as const)assert.equal(actionsFor(row(status),'tenant').includes('withdraw'),false)
})
test('amount and taxpayer identifier input validation',()=>{
 assert.equal(amount('123.45'),123.45)
 for(const bad of [null,'','Infinity','1e6',-1,'1.001'])assert.throws(()=>amount(bad))
 assert.equal(validCuit('20123456786'),true)
 assert.equal(validCuit('20123456789'),false)
})

test('prequalification without documents can be assessed and quoted but cannot reach payment',()=>{
 const draft=row('submitted',{property_address:null,precontract_key:null,proof_key:null})
 assert.equal(documentsReady(draft),false)
 assert.equal(transition(draft,'partner','prequalify',{coverage:600000},now).status,'prequalified')
 const accepted={...draft,status:'quote_accepted' as const}
 assert.equal(actionsFor(accepted,'partner').includes('request_payment'),false)
 assert.equal(actionsFor(accepted,'tenant').includes('complete_documents'),true)
 assert.throws(()=>transition(accepted,'partner','request_payment',{note:'Pago'},now))
 assert.throws(()=>transition(accepted,'partner','complete_documents',{},now))
})
test('documents can be completed after quote acceptance; changed terms invalidate the quote',()=>{
 const accepted=row('quote_accepted',{property_address:null,precontract_key:null,proof_key:null,premium_ars:300000})
 const terms={address:'Calle de prueba 345',rent:'500000',expenses:'100000',months:'24'}
 const result=transition(accepted,'tenant','complete_documents',terms,now)
 assert.equal(result.status,'quote_accepted')
 const amended=transition(accepted,'tenant','complete_documents',{...terms,rent:'550000'},now)
 assert.equal(amended.status,'submitted')
 assert.equal(amended.premium_ars,null)
 assert.equal(actionsFor(row('quote_accepted'),'partner').includes('request_payment'),true)
 assert.equal(actionsFor(row('payment_pending'),'tenant').includes('complete_documents'),false)
})


test('solo caucion accepts only a valid normalized contact number and positive income',()=>{
  for(const raw of ['+54 9 11 1234-5678','1112345678','01112345678','541112345678','5491112345678','2611234567']){
    const expected=raw==='2611234567'?'5492611234567':'5491112345678'
    assert.equal(whatsappNumber(raw),expected)
  }
  for(const raw of ['','-------','1234','+54 9 11','abc12345678','5491234567890123456'])assert.equal(whatsappNumber(raw),null)
  assert.equal(amount('0.01',true),0.01)
  assert.equal(amount('100000',true),100000)
  for(const bad of [null,'','0','0.00',0,-1])assert.throws(()=>amount(bad,true))
})
