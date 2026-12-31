'use client'
import { DIRECT_CONTACT_ENABLED } from '@/lib/direct-contact/flow'
import { useCallback,useEffect,useMemo,useState,useRef } from 'react'
import { supabase } from '@/lib/supabase/client'
import VerloBrand from '@/components/VerloBrand'
import SoloCaucionPanel from "@/components/solo-caucion/SoloCaucionPanel"
import PowerMarketFinance from "@/components/powermarket/PowerMarketFinance"
import { whatsappNumber,mailtoLink } from '@/lib/admin/commercial-contacts'
import { initialQuoteMoney } from '@/lib/powermarket/initial-quote'
import WhatsAppTracker from '@/components/control/WhatsAppTracker'

type Person={insuranceRequestedAt?:string|null;authConfirmed?:boolean;contactConsented?:boolean;key:string;name:string;email:string;phone:string;role:string;zone:string;first:string|null;recentFirst:string|null;forms:number;stage:string;matchCount:number;application:string;hasApplication:boolean;applicationStatus:string|null;applicationApprovedTotal:number|string|null;applicationDecidedAt:string|null;initialQuoteStatus:string|null;initialQuoteLabel:string|null;initialQuoteAmount:number|string|null;initialQuoteDecidedAt:string|null;initialQuotePriority:boolean;photos:number;emailAcceptedAt:string|null;legacySentAt:string|null;emailFailedAt:string|null;pushActive:number;pushAccepted:string|null;delivered:string|null;displayed:string|null;clicked:string|null;opened:string|null;last:string|null;next:string;matchIds:string[]}
type Match={tenantWhatsappLast?:string;ownerWhatsappLast?:string;tenantRequested?:string;tenantHelp?:string;ownerHelp?:string;tenantInsurance?:string;ownerInsurance?:string;tenantViewed?:string;ownerViewed?:string;tenantWhatsapp?:string;ownerWhatsapp?:string;closingStarted?:string;id:string;tenant:string;tenantEmail:string;tenantPhone:string;owner:string;ownerEmail:string;ownerPhone:string;zone:string;tenantKey:string;ownerKey:string;score:number;step:number;stage:string;discarded:boolean;created:string;last:string|null;tenantInterest:string|null;ownerInterest:string|null;verified:string|null;application:string;hasApplication:boolean;policy:string;next:string}
type Data={asOf:string;people:Person[];matches:Match[];totalPeople:number;commercialSender?:string|null}
const dt=(s:string|null|undefined)=>s?new Date(s).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',dateStyle:'short',timeStyle:'short'}):'Sin registro'
const roles:Record<string,string>={tenant:'Inquilino',owner:'Propietario'}
const caucionLabels:Record<string,string>={submitted:'Enviada · pendiente de resolución',prequalified:'Precalificada',rejected:'Rechazada',approved:'Aprobada',draft:'Borrador',expired:'Vencida'}
const caucionLabel=(s:string)=>s.split(', ').map(x=>caucionLabels[x]??x).join(' · ')
const pesos=(v:number|string)=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0}).format(Number(v))
type WhatsAppStatus='sent'|'replied'|'followup'|'done'|'reset'
type WhatsAppEvent={id:string;email:string;role:string;status:WhatsAppStatus;lead_match_id:string|null;followup_at:string|null;note:string|null;created_at:string}
type WhatsAppTarget={key:string;name:string;email:string;role:'tenant'|'owner';matchId?:string}
const waStatusNames:Record<WhatsAppStatus,string>={sent:'WhatsApp enviado',replied:'Respondió',followup:'Seguimiento pendiente',done:'Gestión finalizada',reset:'Sin contactar'}
const waKey=(role:string,email:string)=>role+':'+email.trim().toLowerCase()
function Contacts({email,phone,onEmail,onRegister,event}:{email?:string|null;phone?:string|null;onEmail?:(email:string)=>void;onRegister?:()=>void;event?:WhatsAppEvent|null}){

  const wa=whatsappNumber(phone), mail=mailtoLink(email)
  const [copyState,setCopyState]=useState<'idle'|'copied'|'failed'>('idle')
  const copyEmail=()=>{if(!email)return;void navigator.clipboard?.writeText(email.trim()).then(()=>setCopyState('copied'),()=>setCopyState('failed'));if(!navigator.clipboard)setCopyState('failed')}
  return <div className="contact-details">
    <small>{email||'Sin email'}</small>{copyState==='failed'&&<small role="status">Copiá el email manualmente</small>}<small>{phone||'Sin teléfono'}</small>
    <div className="contact-actions">{mail&&onEmail&&<button type="button" className="contact-mail" onClick={()=>onEmail(email!.trim())}>Email</button>}{mail&&<button type="button" className="contact-copy" onClick={copyEmail}>{copyState==='copied'?'Copiado':'Copiar email'}</button>}{wa&&<a className="contact-wa" href={'https://wa.me/'+wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}{wa&&onRegister&&<button type="button" className="contact-register" onClick={onRegister}>Registrar gestión</button>}{phone&&!wa&&<small>Revisar formato de teléfono</small>}</div>
    {wa&&onRegister&&<small className="contact-management">WhatsApp: {event===undefined?'Historial no consultado':event===null?'Sin registro':waStatusNames[event.status]+' · '+dt(event.created_at)}{event?.followup_at&&<> · Próximo: {dt(event.followup_at)}</>}</small>}
  </div>
}
function EmailComposer({to,from,onClose}:{to:string;from:string;onClose:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null), busy=useRef(false)
  const [subject,setSubject]=useState(''),[body,setBody]=useState(''),[sending,setSending]=useState(false),[result,setResult]=useState(''),[sent,setSent]=useState(false)
  useEffect(()=>{dialog.current?.showModal()},[])
  const send=async()=>{
    if(busy.current||sent||!subject.trim()||!body.trim())return
    busy.current=true;setSending(true);setResult('')
    try{
      const {data:{session}}=await supabase.auth.getSession()
      if(!session)throw new Error('Iniciá sesión nuevamente')
      const response=await fetch('/api/control/commercial/mail',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({to,subject,body})})
      const j=await response.json()
      if(!response.ok||!j.ok)throw new Error(j.error||'Zoho no confirmó el envío')
      setSent(true);setResult(j.trackingSaved?'Correo aceptado por Zoho.':'Correo aceptado por Zoho; no se pudo registrar el seguimiento.')
    }catch(e){setResult(e instanceof Error?e.message:'No se confirmó el envío. Revisá Enviados antes de reintentar.')}
    finally{busy.current=false;setSending(false)}
  }
  return <dialog ref={dialog} className="commercial-compose ph-no-capture ph-mask" onCancel={e=>{e.preventDefault();if(!busy.current)onClose()}} aria-labelledby="commercial-mail-title">
    <form onSubmit={e=>{e.preventDefault();void send()}}>
      <h2 id="commercial-mail-title">Enviar email</h2>
      <label>De <strong>{from}</strong></label><label>Para <strong>{to}</strong></label>
      <label>Asunto<input value={subject} onChange={e=>setSubject(e.target.value)} required maxLength={180} disabled={sending||sent}/></label>
      <label>Mensaje<textarea value={body} onChange={e=>setBody(e.target.value)} required maxLength={10000} rows={8} disabled={sending||sent}/></label>
      {result&&<p role="status" className={sent?'mail-ok':'danger'}>{result}</p>}
      <div className="compose-actions"><button type="button" disabled={sending} onClick={onClose}>{sent?'Cerrar':'Cancelar'}</button>{!sent&&<button type="submit" className="active" disabled={sending||!subject.trim()||!body.trim()}>{sending?'Enviando…':'Enviar email'}</button>}</div>
    </form>
  </dialog>
}
function WhatsAppManagement({target,matches,onClose,onSaved}:{target:WhatsAppTarget;matches:Match[];onClose:()=>void;onSaved:(event:WhatsAppEvent)=>void}){
  const dialog=useRef<HTMLDialogElement>(null),busy=useRef(false)
  const [status,setStatus]=useState<WhatsAppStatus>('sent'),[note,setNote]=useState(''),[due,setDue]=useState(''),[matchId,setMatchId]=useState(target.matchId??''),[saving,setSaving]=useState(false),[saved,setSaved]=useState(false),[error,setError]=useState('')
  useEffect(()=>{dialog.current?.showModal()},[])
  const send=async()=>{
    if(busy.current||saved)return
    if(status==='followup'&&(!due||!Number.isFinite(Date.parse(due)))){setError('Indicá la fecha para el seguimiento.');return}
    busy.current=true;setSaving(true);setError('')
    try{
      const {data:{session}}=await supabase.auth.getSession()
      if(!session)throw new Error('La sesión venció. Ingresá nuevamente.')
      const response=await fetch('/api/control/commercial/whatsapp',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({email:target.email,role:target.role,status,lead_match_id:matchId||null,followup_at:status==='followup'?new Date(due).toISOString():null,note:note.trim()||null})})
      const json=await response.json().catch(()=>({}))
      if(!response.ok||!json.ok||!json.event)throw new Error(json.error||'No se pudo guardar el registro')
      setSaved(true);onSaved(json.event)
    }catch(e){setError(e instanceof Error?e.message:'No se pudo guardar')}
    finally{busy.current=false;setSaving(false)}
  }
  const related=matches.filter(m=>(target.role==='tenant'?m.tenantKey:m.ownerKey)===target.key)
  return <dialog ref={dialog} className="commercial-compose ph-no-capture ph-mask" onCancel={e=>{e.preventDefault();if(!busy.current)onClose()}} aria-labelledby="commercial-wa-title">
    <form onSubmit={e=>{e.preventDefault();void send()}}>
      <h2 id="commercial-wa-title">Registrar gestión de WhatsApp</h2>
      <p><strong>{target.name||target.email}</strong> · {roles[target.role]}</p>
      <small>{target.email}</small>
      <p>El registro es manual. No se envía ningún mensaje desde este formulario.</p>
      <label>Resultado<select value={status} disabled={saving||saved} onChange={e=>setStatus(e.target.value as WhatsAppStatus)}>{Object.entries(waStatusNames).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      {status==='followup'&&<label>Próximo seguimiento<input type="datetime-local" required value={due} disabled={saving||saved} onChange={e=>setDue(e.target.value)}/></label>}
      <label>Match relacionado<select value={matchId} disabled={saving||saved} onChange={e=>setMatchId(e.target.value)}><option value="">General, sin match específico</option>{related.map(m=><option key={m.id} value={m.id}>{target.role==='tenant'?m.owner||m.ownerEmail:m.tenant||m.tenantEmail} · {m.zone||'Sin zona'}</option>)}</select></label>
      <label>Nota opcional<textarea rows={3} maxLength={500} value={note} disabled={saving||saved} onChange={e=>setNote(e.target.value)} placeholder="Respuesta / próxima acción"/></label>
      {error&&<p role="alert" className="danger">{error}</p>}
      {saved&&<p role="status" className="mail-ok">Gestión guardada en el historial compartido.</p>}
      <div className="compose-actions"><button type="button" disabled={saving} onClick={onClose}>{saved?'Cerrar':'Cancelar'}</button>{!saved&&<button type="submit" className="active" disabled={saving}>{saving?'Guardando…':'Guardar registro'}</button>}</div>
    </form>
  </dialog>
}
const priority=(m:Match)=>m.discarded||m.step===8?-1:(m.tenantHelp||m.ownerHelp?100:0)+(m.tenantInsurance||m.ownerInsurance?80:0)+(m.tenantWhatsapp||m.ownerWhatsapp?20:0)+m.step*3+(m.hasApplication?2:0)
export default function CommercialControl(){
  const [mailTo,setMailTo]=useState<string|null>(null)
  const [waTarget,setWaTarget]=useState<WhatsAppTarget|null>(null)
  const [waHistory,setWaHistory]=useState<WhatsAppEvent[]|null>(null),[waVersion,setWaVersion]=useState(0)
  const [data,setData]=useState<Data|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[login,setLogin]=useState(false)
  const [scope,setScope]=useState<'launch'|'all'>('launch'),[tab,setTab]=useState<'today'|'people'|'matches'|'notifications'|'whatsapp'>('today'),[query,setQuery]=useState(''),[role,setRole]=useState('all'),[stage,setStage]=useState('all'),[detail,setDetail]=useState<string|null>(null)
  const load=useCallback(async(signal?:AbortSignal)=>{setLoading(true);setError('');setData(null);setLogin(false);try{const {data:{session}}=await supabase.auth.getSession();if(signal?.aborted)return;if(!session){setLogin(true);return}const request=(token:string)=>fetch('/api/control/commercial?scope='+scope,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal});let res=await request(session.access_token);if(res.status===401&&!signal?.aborted){const refreshed=await supabase.auth.refreshSession();if(signal?.aborted)return;if(refreshed.error||!refreshed.data.session){setLogin(true);return}res=await request(refreshed.data.session.access_token);if(res.status===401){setLogin(true);return}}const j=await res.json();if(signal?.aborted)return;if(!res.ok||!j.ok)throw new Error(j.error||'No se pudo cargar');setData(j)}catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:'Error de lectura')}finally{if(!signal?.aborted)setLoading(false)}},[scope])
  useEffect(()=>{const c=new AbortController();void load(c.signal);return()=>c.abort()},[load])
  useEffect(()=>{const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){setData(null);setDetail(null);setMailTo(null);setWaTarget(null);setWaHistory(null);setLogin(true)}});return()=>subscription.unsubscribe()},[])
  // One shared read per view/refresh, not one request per contact.
  useEffect(()=>{
    if(!data||tab==='whatsapp')return
    const controller=new AbortController()
    async function loadHistory(){
      try{
        const {data:{session}}=await supabase.auth.getSession()
        if(!session||controller.signal.aborted)return
        const response=await fetch('/api/control/commercial/whatsapp',{cache:'no-store',signal:controller.signal,headers:{Authorization:'Bearer '+session.access_token}})
        const json=await response.json()
        if(!response.ok||!json.ok||!Array.isArray(json.events))throw new Error('Historial no disponible')
        if(!controller.signal.aborted)setWaHistory(json.events)
      }catch{if(!controller.signal.aborted)setWaHistory(null)}
    }
    void loadHistory()
    return()=>controller.abort()
  },[data,tab,waVersion])
  const waLatest=useMemo(()=>{
    const latest=new Map<string,WhatsAppEvent>()
    for(const ev of waHistory??[]){
      const k=waKey(ev.role,ev.email),old=latest.get(k)
      if(!old||ev.created_at>old.created_at||(ev.created_at===old.created_at&&ev.id>old.id))latest.set(k,ev)
    }
    return latest
  },[waHistory])
  const registered=(event:WhatsAppEvent)=>{
    setWaHistory(prev=>prev?[event,...prev]:null)
    setWaVersion(v=>v+1)
  }
  const waProps=(key:string,name:string,email:string,role:string,matchId?:string)=>{
    if(!email||!mailtoLink(email)||(role!=='tenant'&&role!=='owner'))return {}
    const target:WhatsAppTarget={key,name,email,role,matchId}
    return {onRegister:()=>setWaTarget(target),event:waHistory===null?undefined:waLatest.get(waKey(role,email))??null}
  }
  const filtered=useMemo(()=>{const q=query.toLowerCase().trim();return (data?.people??[]).filter(p=>(role==='all'||p.role===role)&&(stage==='all'||p.stage===stage)&&(!q||[p.name,p.email,p.phone,p.zone].some(s=>s?.toLowerCase().includes(q)))).sort((a,b)=>String(b.last??'').localeCompare(String(a.last??'')))},[data,query,role,stage])
  const matches=useMemo(()=>{const q=query.toLowerCase().trim();return (data?.matches??[]).filter(m=>!q||[m.tenant,m.tenantEmail,m.owner,m.ownerEmail,m.zone].some(s=>s?.toLowerCase().includes(q))).sort((a,b)=>priority(b)-priority(a)||String(b.last??'').localeCompare(String(a.last??'')))},[data,query])
  const actions=(data?.matches??[]).filter(m=>!m.discarded&&m.step<8).sort((a,b)=>priority(b)-priority(a))
  const contactFollowups=actions.filter(m=>!m.closingStarted&&(m.tenantWhatsapp||m.ownerWhatsapp)||m.tenantHelp||m.ownerHelp||m.tenantInsurance||m.ownerInsurance)
  const contactDue=(m:Match)=>Boolean(m.tenantHelp||m.ownerHelp||m.tenantInsurance||m.ownerInsurance||(!m.closingStarted&&Date.now()-Date.parse(m.tenantWhatsapp&&m.ownerWhatsapp?[m.tenantWhatsapp,m.ownerWhatsapp].sort()[0]:m.tenantWhatsapp||m.ownerWhatsapp||"")>=24*3600000))
  const applicants=(data?.people??[]).filter(p=>p.role==='tenant'&&p.hasApplication).sort((a,b)=>Number(b.initialQuotePriority)-Number(a.initialQuotePriority)||Number(b.applicationStatus==='prequalified')-Number(a.applicationStatus==='prequalified')||Number(b.matchCount>0)-Number(a.matchCount>0)||String(b.last??'').localeCompare(String(a.last??'')))
  const supply=applicants.filter(p=>!p.matchCount)
  const selected=data?.people.find(p=>p.key===detail)
  const openPerson=(key:string)=>{if(data&&!data.people.some(p=>p.key===key))setScope('all');setDetail(key);setTab('people')}
  const stages=[...new Set((data?.people??[]).map(p=>p.stage))]
  const tabs=[['today','Prioridades'],['people','Personas'],['matches','Matches'],['whatsapp','WhatsApp manual'],['notifications','Comunicaciones']] as const
  const badge=(s:string)=> <span className="pill">{s}</span>
  const emailStatus=(p:Person)=>p.emailAcceptedAt?'Aceptado por proveedor':p.legacySentAt?'Enviado (registro anterior)':p.emailFailedAt?'Error registrado':'Sin registro'
  const viewMatch=(m:Match)=><tr key={m.id}><td><button className="link" onClick={()=>openPerson(m.tenantKey)}>{m.tenant||m.tenantEmail}</button><Contacts onEmail={data?.commercialSender?setMailTo:undefined} email={m.tenantEmail} phone={m.tenantPhone} {...waProps(m.tenantKey,m.tenant,m.tenantEmail,'tenant',m.id)}/></td><td><button className="link" onClick={()=>openPerson(m.ownerKey)}>{m.owner||m.ownerEmail}</button><small>{m.zone||'Zona sin registrar'}</small><Contacts onEmail={data?.commercialSender?setMailTo:undefined} email={m.ownerEmail} phone={m.ownerPhone} {...waProps(m.ownerKey,m.owner,m.ownerEmail,'owner',m.id)}/></td><td>{badge(m.stage)}{DIRECT_CONTACT_ENABLED?<small>Vista inquilino: {dt(m.tenantViewed)}<br/>Vista propietario: {dt(m.ownerViewed)}<br/>Identidad: {dt(m.verified)}<br/>Solicitud inquilino: {dt(m.tenantRequested)}<br/>WhatsApp inquilino · primero: {dt(m.tenantWhatsapp)}<br/>Último: {dt(m.tenantWhatsappLast||m.tenantWhatsapp)}<br/>WhatsApp propietario · primero: {dt(m.ownerWhatsapp)}<br/>Último: {dt(m.ownerWhatsappLast||m.ownerWhatsapp)}{m.tenantHelp&&<><br/>Ayuda solicitada por inquilino: {dt(m.tenantHelp)}</>}{m.ownerHelp&&<><br/>Ayuda solicitada por propietario: {dt(m.ownerHelp)}</>}{m.tenantInsurance&&<><br/>Cotización inquilino: {dt(m.tenantInsurance)}</>}{m.ownerInsurance&&<><br/>Cotización propietario: {dt(m.ownerInsurance)}</>}<br/>Cierre: {dt(m.closingStarted)}</small>:<small>Inquilino: {dt(m.tenantInterest)}<br/>Propietario: {dt(m.ownerInterest)}</small>}</td><td>{caucionLabel(m.application)}<small>{m.policy}</small></td><td>{m.next}<small>{dt(m.last)}</small></td></tr>
  return <main className="followup ph-no-capture ph-mask" data-ph-no-capture data-ph-mask><style>{`
    .followup{min-height:100vh;background:#f3eeee;color:#050002;padding:30px max(16px,calc((100vw - 1440px)/2));font-family:Inter,system-ui,sans-serif} .followup *{box-sizing:border-box}.followup h1{font-size:clamp(26px,3vw,36px);letter-spacing:-.045em;margin:6px 0 4px}.followup h2{font-size:24px;letter-spacing:-.04em;margin:0 0 12px}.followup p{color:#655b60}.followup .control-head,.followup .control-tabs,.followup .tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.followup .control-head{position:relative;justify-content:space-between;background:#fffaf8;border:1px solid #e2d8da;border-radius:20px;padding:20px 24px;align-items:center}.followup .control-head p{margin:0;font-size:14px}.followup .control-head .tools{margin:0}.followup .control-tabs{margin:22px 0}.followup .prequalified{background:#e0f0e7;color:#175c39}.followup .period{font-size:14px;margin:4px 0 16px}.followup button,.followup select,.followup input,.followup .login{font:inherit;border:1px solid #d8ced0;border-radius:12px;background:#fffaf8;padding:10px 14px;color:#050002}.followup button,.followup .login{cursor:pointer;font-weight:650}.followup button.active,.followup .login{background:#f2a8a9;border-color:#f2a8a9;text-decoration:none}.followup .tools{margin:14px 0}.followup input{flex:1;min-width:180px}.followup .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:18px 0}.followup .cards article,.followup .panel{background:#fffaf8;border:1px solid #e2d8da;border-radius:20px;padding:18px}.followup .cards strong{display:block;font-size:32px;letter-spacing:-.04em}.followup .panel{margin:14px 0}.followup .scroll{overflow:auto}.followup table{width:100%;border-collapse:collapse;min-width:850px;text-align:left}.followup td,.followup th{padding:12px 10px;border-bottom:1px solid #ece2e4;vertical-align:top}.followup th{font-size:12px;color:#655b60;white-space:nowrap}.followup small{display:block;color:#655b60;margin-top:5px;overflow-wrap:anywhere}.followup .link{padding:0;border:0;border-radius:0;background:none;text-align:left;text-decoration:underline;color:#050002}.followup .pill{display:inline-block;padding:5px 9px;border-radius:999px;background:#f7e0e0;font-size:13px;font-weight:650}.followup .contact-details{margin-top:6px}.followup .contact-details small{overflow-wrap:anywhere}.followup .contact-actions{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}.followup .contact-actions a{display:inline-flex;align-items:center;padding:6px 9px;border-radius:8px;font-size:12px;font-weight:700;text-decoration:none;white-space:nowrap}.followup .contact-actions .contact-copy{display:inline-flex;align-items:center;padding:6px 9px;border-radius:8px;font-size:12px;font-weight:650;text-decoration:none;white-space:nowrap;color:#655b60;background:#fffaf8;border:1px solid #d8ced0}.followup .contact-actions .contact-register{display:inline-flex;align-items:center;padding:6px 9px;border-radius:8px;font-size:12px;font-weight:700;color:#175c39;background:#fffaf8;border:1px solid #a9c9b7}.followup .commercial-compose select{display:block;width:100%;margin-top:6px}.followup .contact-actions .contact-mail{display:inline-flex;align-items:center;padding:6px 9px;border-radius:8px;font-size:12px;font-weight:700;color:#522d37;background:#f7e0e0;border:none}.followup .commercial-compose{width:min(540px,calc(100vw - 28px));max-height:90vh;border:1px solid #e2d8da;border-radius:20px;padding:24px;background:#fffaf8;color:#050002;overflow:auto}.followup .commercial-compose::backdrop{background:rgba(0,0,0,.4)}.followup .commercial-compose label{display:block;margin:12px 0;font-size:14px}.followup .commercial-compose input,.followup .commercial-compose textarea{display:block;width:100%;margin-top:6px;min-width:0;border:1px solid #d8ced0;border-radius:10px;background:#fff;padding:12px;font:inherit;color:#050002}.followup .compose-actions{display:flex;justify-content:flex-end;gap:8px}.followup .mail-ok{color:#175c39}.followup .commercial-compose button:disabled{opacity:.55;cursor:not-allowed}.followup .contact-wa{background:#e0f0e7;color:#175c39}.followup .danger{color:#aa2538}.followup .facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}.followup .facts div{padding:10px;background:#f3eeee;border-radius:10px;overflow-wrap:anywhere}
  `}</style><div className="control-head"><div><VerloBrand/><h1>Seguimiento comercial</h1><p>Personas, operaciones y próximas acciones · Tradicionales</p></div><div className="tools"><a className="login" href="/mi-verlo">Mi VERLO</a><button onClick={()=>void load()} disabled={loading}>Actualizar</button></div></div>
  {login?<section className="panel"><h2>Acceso comercial privado</h2><p>Ingresá con tu cuenta individual autorizada.</p><a className="login" href="/login?next=%2Fcontrol%2Fseguimiento">Ingresar a VERLO</a></section>:loading?<p>Cargando datos reales…</p>:error?<section className="panel"><p className="danger">{error}</p><button onClick={()=>void load()}>Reintentar</button></section>:data&&<>
    <div className="tools"><button className={scope==='launch'?'active':''} onClick={()=>{setDetail(null);setScope('launch')}}>Desde 09/12/2026</button><button className={scope==='all'?'active':''} onClick={()=>{setDetail(null);setScope('all')}}>Todo el historial</button><small>Actualizado: {dt(data.asOf)} · Zona horaria Argentina</small></div>
    <p className="period">{scope==='launch'?'Personas con al menos un formulario desde el 9 de diciembre de 2026 (00:00, Argentina); se incluyen sus matches con usuarios anteriores. No implica actividad reciente ni sesión iniciada.':'Todas las personas registradas en el historial, salvo pruebas identificadas. No implica actividad reciente.'}</p>
    <div className="cards">{[['Personas únicas',data.totalPeople],['Matches activos',data.matches.filter(m=>!m.discarded&&m.step<8).length],['Matches con solicitud de caución',actions.filter(m=>m.hasApplication).length],['Solicitantes de caución',applicants.length],['Precio aceptado · precalificar',applicants.filter(p=>p.initialQuotePriority).length],['Precalificados',applicants.filter(p=>p.applicationStatus==='prequalified').length],['Caución sin match',supply.length],['Firmas completadas',data.matches.filter(m=>m.step===8&&!m.discarded).length]].map(([label,value])=><article key={label}><strong>{value}</strong>{label}</article>)}</div>
    <PowerMarketFinance view="control" />
    <div id="solo-caucion"><SoloCaucionPanel view="control" /></div>
    <div className="tools"><a className="login" href="/control/accesos">Historial de accesos</a></div>
    <div className="control-tabs" role="navigation" aria-label="Seguimiento">{tabs.map(([id,label])=><button key={id} className={tab===id?'active':''} onClick={()=>{setTab(id);setQuery('');setDetail(null)}}>{label}</button>)}</div>
    {tab==='whatsapp'?<WhatsAppTracker people={data.people} matches={data.matches}/>:tab==='today'?<>{DIRECT_CONTACT_ENABLED&&<><section className="panel"><h2>Solicitudes de cotización de otros seguros</h2><p>Usuarios que pidieron una cotización desde Mi VERLO, incluso sin matches.</p><div className="scroll"><table><thead><tr><th>Persona</th><th>Rol</th><th>Solicitud</th><th>Gestionar</th></tr></thead><tbody>{data.people.filter(p=>p.insuranceRequestedAt).sort((a,b)=>String(b.insuranceRequestedAt).localeCompare(String(a.insuranceRequestedAt))).map(p=><tr key={p.key}><td><button className="link" onClick={()=>openPerson(p.key)}>{p.name||p.email}</button></td><td>{roles[p.role]||p.role}</td><td>{dt(p.insuranceRequestedAt)}</td><td><Contacts onEmail={data?.commercialSender?setMailTo:undefined} email={p.email} phone={p.phone} {...waProps(p.key,p.name,p.email,p.role)}/></td></tr>)}</tbody></table></div>{!data.people.some(p=>p.insuranceRequestedAt)&&<p>No hay solicitudes registradas.</p>}</section><section className="panel"><h2>Contacto directo · seguimiento ({contactFollowups.length})</h2><p>{contactFollowups.filter(contactDue).length} pendientes prioritarios. Si pasaron 24 horas desde el primer acceso al WhatsApp sin iniciar el cierre, consultá si coordinaron la visita. Los clics no acreditan mensajes enviados ni respuestas.</p><div className="scroll"><table><thead><tr>{['Inquilino','Propietario','Accesos y solicitudes','Caución','Próxima acción'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{[...contactFollowups].sort((a,b)=>Number(contactDue(b))-Number(contactDue(a))||priority(b)-priority(a)).map(viewMatch)}</tbody></table></div>{!contactFollowups.length&&<p>No hay accesos ni pedidos de asistencia pendientes.</p>}</section></>}<section className="panel"><h2>Caución VERLO · {applicants.length} solicitantes</h2><p>Primero quienes aceptaron el precio y esperan precalificación. Incluye solicitudes con y sin coincidencias.</p><div className="scroll"><table><thead><tr>{['Inquilino / zona','Estado de caución','Cotización inicial','Cobertura total máxima','Matches no descartados','Próxima acción'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{applicants.map(p=><tr key={p.key}><td><button className="link" onClick={()=>openPerson(p.key)}>{p.name||p.email}</button><small>{p.zone}</small><Contacts onEmail={data?.commercialSender?setMailTo:undefined} email={p.email} phone={p.phone} {...waProps(p.key,p.name,p.email,p.role)}/></td><td><span className={'pill '+(p.applicationStatus==='prequalified'?'prequalified':'')}>{caucionLabel(p.applicationStatus||p.application)}</span>{p.applicationDecidedAt&&<small>Resolución: {dt(p.applicationDecidedAt)}</small>}</td><td>{p.initialQuoteLabel||"Sin cotización inicial"}{p.initialQuoteAmount!=null&&<small>{initialQuoteMoney(p.initialQuoteAmount)}</small>}{p.initialQuoteDecidedAt&&<small>{dt(p.initialQuoteDecidedAt)}</small>}</td><td>{p.applicationApprovedTotal!=null?pesos(p.applicationApprovedTotal):'Sin monto aprobado'}</td><td><strong>{p.matchCount}</strong>{data.matches.filter(m=>m.tenantKey===p.key&&!m.discarded).map(m=><small key={m.id}>{m.owner||m.ownerEmail} · {m.zone} · {m.score} puntos</small>)}</td><td>{p.next}</td></tr>)}</tbody></table></div>{!applicants.length&&<p>Sin solicitudes registradas.</p>}</section><section className="panel"><h2>Operaciones para empujar</h2><p>Primero las más avanzadas; en igualdad de etapa, las que tienen solicitud de caución. No se envían comunicaciones automáticamente.</p><div className="scroll"><table><thead><tr>{['Inquilino','Propietario','Etapa real','Caución','Próxima acción'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{actions.map(viewMatch)}</tbody></table></div>{!actions.length&&<p>No hay operaciones pendientes registradas.</p>}</section></>:<>
    <div className="tools"><input aria-label="Buscar personas o matches" placeholder="Buscar nombre, email o zona" value={query} onChange={e=>setQuery(e.target.value)}/>{tab!=='matches'&&<><select aria-label="Rol" value={role} onChange={e=>setRole(e.target.value)}><option value="all">Todos los roles</option><option value="tenant">Inquilinos</option><option value="owner">Propietarios</option></select><select aria-label="Etapa" value={stage} onChange={e=>setStage(e.target.value)}><option value="all">Todas las etapas</option>{stages.map(s=><option key={s}>{s}</option>)}</select></>}</div>
    {selected&&tab==='people'&&<section className="panel"><button onClick={()=>setDetail(null)}>Cerrar ficha</button><h2>{selected.name||selected.email}</h2><Contacts onEmail={data?.commercialSender?setMailTo:undefined} email={selected.email} phone={selected.phone} {...waProps(selected.key,selected.name,selected.email,selected.role)}/><div className="facts">{[['Rol',roles[selected.role]||selected.role],['Email',selected.email],['Teléfono',selected.phone],['Zona',selected.zone],['Alta original',dt(selected.first)],['Formularios',selected.forms],['Etapa actual',selected.stage],['Matches no descartados',selected.matchCount],['Caución',caucionLabel(selected.application)],['Cotización inicial',selected.initialQuoteLabel||'Sin cotización inicial'],['Precio estimado',selected.initialQuoteAmount!=null?initialQuoteMoney(selected.initialQuoteAmount):'Sin cotización'],['Cobertura total máxima',selected.applicationApprovedTotal!=null?pesos(selected.applicationApprovedTotal):'Sin monto aprobado'],['Multimedia registrada',selected.photos],['Email aceptado',dt(selected.emailAcceptedAt)],['Último enlace de coincidencias',dt(selected.opened)],['Último evento registrado',dt(selected.last)],['Push activo',selected.pushActive?'Sí':'Sin suscripción activa'],...(DIRECT_CONTACT_ENABLED?[['Email confirmado',selected.authConfirmed?'Sí':'No'],['Consentimiento de contacto',selected.contactConsented?'Sí':'No']]:[]),['Próxima acción',selected.next]].map(([label,value])=><div key={label}><small>{label}</small><strong>{value||'Sin registro'}</strong></div>)}</div><h3>Matches de esta persona</h3><div className="scroll"><table><thead><tr>{['Inquilino','Propietario','Etapa','Caución','Próxima acción'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{data.matches.filter(m=>selected.matchIds.includes(m.id)).map(viewMatch)}</tbody></table></div></section>}
    {tab==='matches'?<section className="panel"><h2>Matches ({matches.length})</h2><div className="scroll"><table><thead><tr>{['Inquilino','Propietario','Etapa real','Caución','Próxima acción'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{matches.map(viewMatch)}</tbody></table></div></section>:<section className="panel"><h2>{tab==='people'?'Personas por rol':'Comunicaciones'} ({filtered.length})</h2><div className="scroll"><table><thead><tr>{(tab==='people'?['Persona','Rol / zona','Etapa','Caución','Último evento','Próxima acción']:['Persona','Email','Enlace coincidencias','Push activo','Push recibido / mostrado','Push clic']).map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{filtered.map(p=><tr key={p.key}><td><button className="link" onClick={()=>{setDetail(p.key);setTab('people')}}>{p.name||p.email}</button><Contacts onEmail={data?.commercialSender?setMailTo:undefined} email={p.email} phone={p.phone} {...waProps(p.key,p.name,p.email,p.role)}/></td>{tab==='people'?<><td>{roles[p.role]||p.role}<small>{p.zone}</small></td><td>{badge(p.stage)}<small>{p.matchCount} matches no descartados · {p.forms} forms</small></td><td>{caucionLabel(p.application)}</td><td>{dt(p.last)}</td><td>{p.next}</td></>:<><td>{emailStatus(p)}<small>Aceptación: {dt(p.emailAcceptedAt)}<br/>Último error: {dt(p.emailFailedAt)}<br/>Apertura/entrega: sin medición confirmada</small></td><td>{dt(p.opened)}</td><td>{p.pushActive?'Sí · '+p.pushActive+' dispositivo(s)':'No registrada'}</td><td><small>Proveedor: {dt(p.pushAccepted)}<br/>Recibido: {dt(p.delivered)}<br/>Mostrado: {dt(p.displayed)}</small></td><td>{dt(p.clicked)}</td></>}</tr>)}</tbody></table></div>{!filtered.length&&<p>Sin resultados.</p>}</section>}</>}
    <p>El estado de cada operación se deriva de los hitos guardados. Un email aceptado no acredita entrega ni lectura; un enlace abierto no acredita sesión en Mi VERLO. Solicitud de caución no equivale a póliza emitida. {DIRECT_CONTACT_ENABLED?"En QA se incluyen datos de prueba.":"Se excluyen pruebas conocidas; registros históricos sin identificar pueden permanecer."} Las personas con dos roles aparecen en ambos roles, pero se cuentan una sola vez en el total por email.</p>
  </>}
  {waTarget&&data&&<WhatsAppManagement key={waTarget.key+':'+(waTarget.matchId??'')} target={waTarget} matches={data.matches} onClose={()=>setWaTarget(null)} onSaved={registered}/>}
  {mailTo&&data?.commercialSender&&<EmailComposer key={mailTo} to={mailTo} from={data.commercialSender} onClose={()=>{setMailTo(null);void load()}}/>}
  </main>
}
