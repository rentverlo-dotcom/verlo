'use client'

import {useCallback,useEffect,useMemo,useState} from 'react'
import {supabase} from '@/lib/supabase/client'
import {whatsappNumber} from '@/lib/admin/commercial-contacts'

type Person={key:string;name:string;email:string;phone:string;role:string;stage:string;matchCount:number;hasApplication:boolean;first:string|null;recentFirst:string|null}
type Match={id:string;tenant:string;owner:string;zone:string;tenantKey:string;ownerKey:string;discarded:boolean;step:number;created:string;tenantInterest:string|null;ownerInterest:string|null}
type EventStatus='sent'|'replied'|'followup'|'done'|'reset'
type ContactEvent={id:string;email:string;role:string;status:EventStatus;lead_match_id:string|null;followup_at:string|null;note:string|null;created_at:string;actor_user_id:string}
type Group='caucion'|'owner-interest'|'tenant-interest'|'owner-matches'|'tenant-matches'|'owner-none'|'tenant-none'
const groups:[Group,string][]=[
 ['caucion','Inquilinos con caución'],
 ['owner-interest','Propietarios con interés'],
 ['tenant-interest','Inquilinos con interés'],
 ['owner-matches','Propietarios con matches'],
 ['tenant-matches','Inquilinos con matches'],
 ['owner-none','Propietarios sin matches'],
 ['tenant-none','Inquilinos sin matches']
]
const statusNames:Record<EventStatus,string>={sent:'WhatsApp enviado',replied:'Respondió',followup:'Seguimiento pendiente',done:'Gestión finalizada',reset:'Sin contactar'}
const prettyDate=(s:string|null|undefined)=>s?new Date(s).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',dateStyle:'short',timeStyle:'short'}):'Sin registro'
const personId=(role:string,email:string)=>role+':'+email.trim().toLowerCase()
function getGroup(p:Person,matches:Match[]):Group{
 const active=matches.filter(m=>!m.discarded&&m.step<8&&(p.role==='tenant'?m.tenantKey:m.ownerKey)===p.key)
 if(p.role==='tenant'&&p.hasApplication)return 'caucion'
 if(active.some(m=>m.tenantInterest||m.ownerInterest))return p.role==='owner'?'owner-interest':'tenant-interest'
 if(active.length)return p.role==='owner'?'owner-matches':'tenant-matches'
 return p.role==='owner'?'owner-none':'tenant-none'
}

export default function WhatsAppTracker({people,matches}:{people:Person[];matches:Match[]}){
 const [events,setEvents]=useState<ContactEvent[]|null>(null)
 const [loading,setLoading]=useState(true),[error,setError]=useState('')
 const [group,setGroup]=useState<Group|'all'>('all')
 const [filter,setFilter]=useState<'pending'|'due'|'all'>('pending')
 const [search,setSearch]=useState('')
 const [editing,setEditing]=useState<string|null>(null)
 const [status,setStatus]=useState<EventStatus>('sent')
 const [note,setNote]=useState('')
 const [due,setDue]=useState('')
 const [matchId,setMatchId]=useState('')
 const [saving,setSaving]=useState(false)

 const refresh=useCallback(async()=>{
  setLoading(true);setError('')
  try{
   const {data:{session}}=await supabase.auth.getSession()
   if(!session)throw new Error('Iniciá sesión nuevamente')
   const res=await fetch('/api/control/commercial/whatsapp',{cache:'no-store',headers:{Authorization:'Bearer '+session.access_token}})
   const json=await res.json().catch(()=>({}))
   if(!res.ok||!json.ok)throw new Error(json.error||'No se pudo consultar WhatsApp')
   setEvents(json.events)
  }catch(e){setEvents(null);setError(e instanceof Error?e.message:'Error al consultar WhatsApp')}
  finally{setLoading(false)}
 },[])
 useEffect(()=>{void refresh()},[refresh])

 const latest=useMemo(()=>{
  const result=new Map<string,ContactEvent>()
  for(const ev of events||[]){
   const key=personId(ev.role,ev.email),old=result.get(key)
   if(!old||ev.created_at>old.created_at||(ev.created_at===old.created_at&&ev.id>old.id))result.set(key,ev)
  }
  return result
 },[events])
 const rows=useMemo(()=>people.filter(p=>Boolean(whatsappNumber(p.phone))).map(p=>{
  const event=latest.get(personId(p.role,p.email))||null
  const related=matches.filter(m=>!m.discarded&&m.step<8&&(p.role==='tenant'?m.tenantKey:m.ownerKey)===p.key)
  const newMatch=Boolean(event&&event.status!=='reset'&&related.some(m=>m.created>event.created_at))
  const untouched=!event||event.status==='reset'
  const dueNow=event?.status==='followup'&&!!event.followup_at&&Date.parse(event.followup_at)<=Date.now()
  return {p,event,segment:getGroup(p,matches),untouched,newMatch,dueNow}
 }).sort((a,b)=>String(b.p.recentFirst||b.p.first||'').localeCompare(String(a.p.recentFirst||a.p.first||''))),[people,matches,latest])
 const visible=rows.filter(r=>(group==='all'||r.segment===group)&&(filter==='all'||(filter==='due'?r.dueNow:r.untouched||r.newMatch))&&(!search||[r.p.name,r.p.email,r.p.phone].some(v=>v?.toLowerCase().includes(search.toLowerCase()))))
 const getMatches=(p:Person)=>matches.filter(m=>(p.role==='tenant'?m.tenantKey:m.ownerKey)===p.key)
 const begin=(p:Person)=>{
  setEditing(p.key);setStatus('sent');setNote('');setDue('');setMatchId('');setError('')
 }
 async function save(p:Person){
  if(saving)return
  if(status==='followup'&&(!due||!Number.isFinite(Date.parse(due)))){setError('Indicá la fecha para el seguimiento.');return}
  setSaving(true);setError('')
  try{
   const {data:{session}}=await supabase.auth.getSession()
   if(!session)throw new Error('La sesión venció. Ingresá nuevamente.')
   const res=await fetch('/api/control/commercial/whatsapp',{
    method:'POST',
    headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({email:p.email,role:p.role,status,lead_match_id:matchId||null,
      followup_at:status==='followup'?new Date(due).toISOString():null,note:note.trim()||null})
   })
   const json=await res.json().catch(()=>({}))
   if(!res.ok||!json.ok)throw new Error(json.error||'No se pudo guardar el registro')
   setEvents(prev=>[json.event,...(prev||[])])
   setEditing(null)
  }catch(e){setError(e instanceof Error?e.message:'No se pudo guardar')}
  finally{setSaving(false)}
 }
 const count=(id:Group)=>rows.filter(r=>r.segment===id).length
 return <section className="panel">
  <h2>WhatsApp · gestión comercial manual</h2>
  <p>El chat se abre por WhatsApp. <strong>El envío solo se registra cuando lo confirmás acá.</strong> Juan y Ale comparten este historial; no se envían mensajes automáticamente.</p>
  {loading?<p>Cargando historial de contactos…</p>:events===null?<p role="alert" className="danger">{error||'No se pudo cargar el historial. No se muestran pendientes sin comprobarlo.'}</p>:<>
   <div className="cards">
    {([['Sin contactar',rows.filter(r=>r.untouched).length],['Nuevos matches',rows.filter(r=>r.newMatch).length],['Seguimientos vencidos',rows.filter(r=>r.dueNow).length],['Ya gestionados',rows.filter(r=>!r.untouched).length]] as const).map(([label,value])=><article key={label}><strong>{value}</strong>{label}</article>)}
   </div>
   <div className="tools">
    <button className={filter==='pending'?'active':''} onClick={()=>setFilter('pending')}>Nuevos / sin contactar</button>
    <button className={filter==='due'?'active':''} onClick={()=>setFilter('due')}>Seguimientos vencidos</button>
    <button className={filter==='all'?'active':''} onClick={()=>setFilter('all')}>Todos</button>
    <button onClick={()=>void refresh()} disabled={loading}>Actualizar historial</button>
   </div>
   <div className="tools">
    <select aria-label="Grupo comercial" value={group} onChange={e=>setGroup(e.target.value as Group|'all')}>
     <option value="all">Todos los grupos ({rows.length})</option>
     {groups.map(([key,label])=><option key={key} value={key}>{label} ({count(key)})</option>)}
    </select>
    <input aria-label="Buscar persona" placeholder="Buscar nombre, email o teléfono" value={search} onChange={e=>setSearch(e.target.value)}/>
   </div>
   {error&&<p role="alert" className="danger">{error}</p>}
   <p><strong>{visible.length} personas</strong> en el filtro. Los WhatsApp anteriores a la instalación no se pueden inferir: se registran manualmente.</p>
   <div className="scroll"><table><thead><tr>{['Persona','Grupo / matches','Última gestión','WhatsApp / seguimiento'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>
    {visible.map(({p,event,segment,newMatch,dueNow})=>{
     const wa=whatsappNumber(p.phone),ownMatches=getMatches(p)
     return <tr key={p.key}>
      <td><strong>{p.name||p.email}</strong><small>{p.role==='tenant'?'Inquilino':'Propietario'}</small><small>{p.email}</small><small>{p.phone}</small></td>
      <td><strong>{groups.find(([id])=>id===segment)?.[1]}</strong><small>{p.matchCount} matches · {p.stage}</small>{newMatch&&<small><strong>Nuevo match desde el contacto anterior</strong></small>}</td>
      <td>{event?statusNames[event.status]:'Sin registro'}<small>{event?prettyDate(event.created_at):'No se registró WhatsApp'}</small>{event?.followup_at&&<small>Próximo: {prettyDate(event.followup_at)}{dueNow?' · vencido':''}</small>}{event?.note&&<small>{event.note}</small>}</td>
      <td>
       {wa&&<a className="contact-wa" style={{display:'inline-block',padding:'8px 12px',marginRight:8,borderRadius:8,fontWeight:700,textDecoration:'none'}} href={'https://wa.me/'+wa} target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>}
       <button onClick={()=>editing===p.key?setEditing(null):begin(p)}>{editing===p.key?'Cerrar':'Registrar gestión'}</button>
       {editing===p.key&&<div style={{display:'grid',gap:9,marginTop:12,minWidth:220}}>
        <label>Resultado<select style={{display:'block',width:'100%',marginTop:4}} value={status} onChange={e=>setStatus(e.target.value as EventStatus)}>{Object.entries(statusNames).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        {status==='followup'&&<label>Próximo seguimiento<input type="datetime-local" style={{display:'block',width:'100%',marginTop:4}} value={due} onChange={e=>setDue(e.target.value)}/></label>}
        <label>Match relacionado<select style={{display:'block',width:'100%',marginTop:4}} value={matchId} onChange={e=>setMatchId(e.target.value)}><option value="">General, sin match específico</option>{ownMatches.map(m=><option key={m.id} value={m.id}>{p.role==='tenant'?m.owner:m.tenant} · {m.zone||'Sin zona'}</option>)}</select></label>
        <label>Nota opcional<input style={{display:'block',width:'100%',marginTop:4}} value={note} onChange={e=>setNote(e.target.value)} maxLength={500} placeholder="Respuesta / próxima acción"/></label>
        <button disabled={saving} onClick={()=>void save(p)}>{saving?'Guardando…':'Guardar registro'}</button>
       </div>}
      </td>
     </tr>
    })}
   </tbody></table></div>
  </>}
 </section>
}
