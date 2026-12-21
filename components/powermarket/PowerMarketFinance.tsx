"use client"
import {useCallback,useEffect,useState,type FormEvent} from 'react'
import {createClient} from '@supabase/supabase-js'

type View='partner'|'control'
type Action='confirm_payment'|'record_net'|'settle'
type Row={
  source:'verlo'|'external';operation_id:string;application_id:string|null;full_name:string|null;email:string|null;
  approved_at:string|null;approval_current:boolean;certificate_at:string|null;external_status:string|null;
  payment_confirmed_at:string|null;payment_reference:string|null;net_premium_ars:number|string|null;
  issued_at:string|null;insurer_name:string|null;policy_number:string|null;settled_at?:string|null;
  settled_on?:string|null;settlement_reference?:string|null;settled_net_ars?:number|string|null;
  settled_commission_ars?:number|string|null;revision:number;is_test:boolean;locked?:boolean
}
const supabase=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
const money=(v:number|string|null|undefined)=>v==null?'Sin dato':new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:2}).format(Number(v))
const timestamp=(v:string|null|undefined)=>v?new Date(v).toLocaleDateString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}):'—'
const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const localMonth=(s:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit'}).format(new Date(s))
const commission=(v:number|string)=>Math.round(Math.round(Number(v)*100)/2)/100
const rowKey=(r:Row)=>r.source+':'+r.operation_id
const labels:Record<Action,string>={confirm_payment:'Confirmar cobro',record_net:'Registrar prima neta',settle:'Registrar liquidación recibida'}
const status=(r:Row)=>r.is_test?'Prueba interna · no contabiliza':r.payment_confirmed_at?'Cobro confirmado':r.source==='verlo'?r.approval_current?'Operación aprobada · gestionar cobro':'Aprobación histórica · revisar contrato':r.external_status==='payment_pending'?'Pago solicitado':'Cotización aceptada'
const box={border:'1px solid #e7dde0',borderRadius:16,background:'#fffaf8',padding:20,margin:'20px 0'}
const button={padding:'9px 12px',borderRadius:10,border:'1px solid #d8ced0',background:'#f2a8a9',color:'#050002',fontWeight:700 as const,cursor:'pointer'}
const input={padding:9,borderRadius:8,border:'1px solid #d8ced0',background:'white',color:'#050002',width:'100%'}

export default function PowerMarketFinance({view,refreshKey=0}:{view:View;refreshKey?:number}){
  const [rows,setRows]=useState<Row[]|null>(null),[canSettle,setCanSettle]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [selected,setSelected]=useState<{key:string;action:Action}|null>(null),[month,setMonth]=useState(''),[source,setSource]=useState('all')
  const load=useCallback(async()=>{
    setLoading(true);setError('')
    try{
      const {data:{session}}=await supabase.auth.getSession()
      if(!session)throw Error('Iniciá sesión para consultar.')
      const res=await fetch('/api/powermarket/accounting?view='+view,{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store'})
      const body=await res.json()
      if(!res.ok||!body.ok)throw Error(body.error||'No se pudo consultar el registro.')
      setRows(body.operations);setCanSettle(body.canSettle===true)
    }catch(e){setRows(null);setError(e instanceof Error?e.message:'No disponible')}
    finally{setLoading(false)}
  },[view])
  useEffect(()=>{void load()},[load,refreshKey])
  const visible=(rows||[]).filter(r=>(source==='all'||r.source===source)&&(!month||(r.payment_confirmed_at&&localMonth(r.payment_confirmed_at)===month))).sort((a,b)=>String(b.payment_confirmed_at||b.approved_at||'').localeCompare(String(a.payment_confirmed_at||a.approved_at||'')))
  const paid=visible.filter(r=>!r.is_test&&r.payment_confirmed_at)
  const pending=paid.filter(r=>!r.settled_at&&r.net_premium_ars!=null)
  const settled=paid.filter(r=>r.settled_at)
  const current=selected?rows?.find(r=>rowKey(r)===selected.key):null
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(!current||!selected||busy)return
    const f=new FormData(e.currentTarget)
    const action=selected.action
    setBusy(true);setError('');setNotice('')
    try{
      const {data:{session}}=await supabase.auth.getSession()
      if(!session)throw Error('Tu sesión venció.')
      const res=await fetch('/api/powermarket/accounting',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({source:current.source,operation_id:current.operation_id,revision:current.revision,action,confirmed:f.get('confirmed')==='yes',reference:f.get('reference'),net:f.get('net'),received_on:f.get('received_on'),expected_net:current.net_premium_ars==null?null:Number(current.net_premium_ars).toFixed(2)})})
      const body=await res.json()
      if(!res.ok||!body.ok)throw Error(body.error||'No se pudo guardar.')
      setSelected(null);setNotice(action==='confirm_payment'?'Cobro registrado. No se realizó ningún cargo.':action==='settle'?'Liquidación registrada.':'Prima neta registrada.')
      await load()
    }catch(e){setError(e instanceof Error?e.message:'No se pudo registrar')}
    finally{setBusy(false)}
  }
  return <section id={view==='control'?'liquidaciones-powermarket':'operaciones-aprobadas'} className="ph-no-capture ph-mask" data-ph-no-capture data-ph-mask style={box}>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><h2 style={{margin:0,fontSize:22}}>{view==='partner'?'Operaciones aprobadas · Caución VERLO':'Liquidaciones PowerMarket · Ambos circuitos'}</h2><button style={button} type="button" disabled={loading||busy} onClick={()=>{setSelected(null);void load()}}>Actualizar</button></div>
    <p style={{color:'#66565b',fontSize:13}}>{view==='partner'?'La aprobación contractual habilita la gestión comercial del cobro. Confirmá exclusivamente pagos efectivamente acreditados. Este registro no modifica el contrato, no emite pólizas ni cobra dinero. Para alquileres externos utilizá el panel Solo caución.':'Cobros efectivamente confirmados por PowerMarket. Comisión pactada: 50% de la prima neta real. Registrá la liquidación únicamente cuando VERLO reciba el dinero. Las pruebas identificadas no se contabilizan.'}</p>
    {error&&<p role="alert" style={{color:'#a12638'}}>{error}</p>}{notice&&<p role="status" style={{color:'#226344'}}>{notice}</p>}
    {loading?<p>Consultando operaciones…</p>:rows&&<>
      {view==='control'&&<div style={{display:'flex',gap:12,flexWrap:'wrap',marginBottom:14}}><label>Circuito <select value={source} onChange={e=>setSource(e.target.value)}><option value="all">Todos</option><option value="verlo">Contrato VERLO</option><option value="external">Contrato externo</option></select></label><label>Mes de confirmación del cobro <input type="month" value={month} onChange={e=>setMonth(e.target.value)} /></label><button style={button} type="button" onClick={()=>setMonth('')}>Todo el historial</button></div>}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:8,marginBottom:15}}>
        {(view==='partner'?[['Aprobadas vigentes',visible.filter(r=>r.approval_current&&!r.is_test).length],['Pendientes de cobro',visible.filter(r=>r.approval_current&&!r.payment_confirmed_at&&!r.is_test).length],['Cobros confirmados',paid.length],['Sin prima neta',paid.filter(r=>r.net_premium_ars==null).length]]:[['Cobros confirmados',paid.length],['Comisión pendiente conocida',money(pending.reduce((n,r)=>n+commission(r.net_premium_ars!),0))],['Comisión liquidada',money(settled.reduce((n,r)=>n+Number(r.settled_commission_ars||0),0))],['Cobros sin prima neta',paid.filter(r=>r.net_premium_ars==null).length]]).map(([label,value])=><div key={label} style={{padding:12,background:'#f3eeee',borderRadius:10}}><strong style={{display:'block',fontSize:20}}>{value}</strong><small>{label}</small></div>)}
      </div>
      {visible.length===0?<p>No hay operaciones para este filtro.</p>:<div style={{overflowX:'auto'}}><table style={{width:'100%',minWidth:750,textAlign:'left',borderCollapse:'collapse',fontSize:13}}><thead><tr>{['Interesado / circuito','Estado / aprobación','Cobro y referencia','Prima neta',view==='control'?'Comisión / liquidación':'Certificado','Acción'].map(h=><th key={h} style={{padding:10,borderBottom:'1px solid #e7dde0'}}>{h}</th>)}</tr></thead><tbody>{visible.map(r=><tr key={rowKey(r)} style={{borderBottom:'1px solid #e7dde0'}}><td style={{padding:10}}><strong>{r.full_name||'Sin nombre'}</strong><div>{r.email}</div><small>{r.source==='verlo'?'Contrato VERLO':'Contrato externo'}</small></td><td style={{padding:10}}>{status(r)}{r.approved_at&&<div>{timestamp(r.approved_at)}</div>}{r.issued_at&&<div>Póliza emitida: {timestamp(r.issued_at)}</div>}{view==='control'&&r.certificate_at&&<div>Certificado adjuntado: {timestamp(r.certificate_at)}</div>}</td><td style={{padding:10}}>{timestamp(r.payment_confirmed_at)}{r.payment_reference&&<div>{r.payment_reference}</div>}</td><td style={{padding:10}}>{money(r.net_premium_ars)}</td><td style={{padding:10}}>{view==='control'?<>{r.is_test?'No contabiliza':r.settled_at?<><strong>{money(r.settled_commission_ars)}</strong><div>Liquidada: {r.settled_on?.split('-').reverse().join('/')||timestamp(r.settled_at)}</div><small>{r.settlement_reference}</small>{Number(r.net_premium_ars)!==Number(r.settled_net_ars)&&<div style={{color:'#a12638'}}>Prima modificada después de liquidar: conciliar diferencia.</div>}</>:r.payment_confirmed_at&&r.net_premium_ars!=null?<><strong>{money(commission(r.net_premium_ars))}</strong><div>Pendiente de liquidación</div></>:'Sin comisión calculable'}</>:r.certificate_at?'Adjuntado · '+timestamp(r.certificate_at):'Pendiente'}</td><td style={{padding:10}}>{!r.is_test&&view==='partner'&&r.approval_current&&!r.payment_confirmed_at&&<button style={button} disabled={busy} onClick={()=>setSelected({key:rowKey(r),action:'confirm_payment'})}>Confirmar cobro</button>}{!r.is_test&&view==='partner'&&r.payment_confirmed_at&&!r.locked&&<button style={button} disabled={busy} onClick={()=>setSelected({key:rowKey(r),action:'record_net'})}>{r.net_premium_ars==null?'Registrar prima neta':'Corregir prima neta'}</button>}{!r.is_test&&view==='control'&&canSettle&&r.payment_confirmed_at&&r.net_premium_ars!=null&&!r.settled_at&&<button style={button} disabled={busy} onClick={()=>setSelected({key:rowKey(r),action:'settle'})}>Registrar liquidación</button>}</td></tr>)}</tbody></table></div>}
      {current&&selected&&<form key={selected.key+selected.action} onSubmit={submit} style={{padding:16,marginTop:12,border:'1px solid #e7dde0',borderRadius:12,background:'#fff',display:'grid',gap:10,maxWidth:550}}><h3 style={{margin:0}}>{labels[selected.action]} · {current.full_name}</h3>
        {selected.action!=='record_net'&&<label>{selected.action==='settle'?'Referencia de transferencia o liquidación recibida':'Referencia del pago acreditado'}<input style={input} name="reference" required maxLength={180}/></label>}
        {selected.action!=='settle'&&<label>Prima neta real (ARS){selected.action==='confirm_payment'?' · opcional, podés registrarla después':''}<input style={input} name="net" type="number" min="0.01" step="0.01" max="9999999999999.99" required={selected.action==='record_net'} defaultValue={current.net_premium_ars??''}/></label>}
        {selected.action==='settle'&&<><p>Comisión a liquidar: <strong>{money(commission(current.net_premium_ars!))}</strong> · liquidación completa de esta operación.</p><label>Fecha real de recepción<input style={input} type="date" name="received_on" required max={day()} defaultValue={day()}/></label></>}
        <label><input type="checkbox" name="confirmed" value="yes" required/> {selected.action==='confirm_payment'?'Confirmo que PowerMarket recibió el pago.':selected.action==='settle'?'Confirmo que VERLO recibió íntegramente esta comisión.':'Confirmo que la prima neta registrada es la real.'}</label>
        <div style={{display:'flex',gap:8}}><button type="submit" style={button} disabled={busy}>{busy?'Guardando…':'Guardar registro'}</button><button type="button" style={{...button,background:'#fff'}} disabled={busy} onClick={()=>setSelected(null)}>Cancelar</button></div>
      </form>}
    </>}
  </section>
}
