"use client"
import {useCallback,useEffect,useState,useRef} from 'react'
import {supabase} from '@/lib/supabase/client'
import VerloBrand from '@/components/VerloBrand'

type Attempt={id:string;email:string;flow:string;requested_at:string;status:string;resolved_at:string|null;error_code:string|null;last_sign_in_at:string|null}
const fmt=(value:string|null)=>value?new Date(value).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',dateStyle:'short',timeStyle:'medium'}):'—'
const signed=(a:Attempt)=>!!a.last_sign_in_at&&Date.parse(a.last_sign_in_at)>=Date.parse(a.requested_at)
const labels:Record<string,string>={requested:'En proceso / sin confirmación',accepted:'Solicitud aceptada por Auth',rejected:'Rechazo de solicitud',rate_limited:'Límite temporal'}
export default function AccessControl(){
 const [rows,setRows]=useState<Attempt[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(true),[allowed,setAllowed]=useState(false)
 const version=useRef(0)
 const [filter,setFilter]=useState('all'),[query,setQuery]=useState('')
 const load=useCallback(async()=>{
   const current=++version.current
   setBusy(true);setError('');setRows([]);setAllowed(false)
   try{
     const {data:{session}}=await supabase.auth.getSession()
     if(!session)throw new Error('Ingresá con tu cuenta comercial autorizada.')
     const result=await fetch('/api/control/accesos',{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store'})
     const json=await result.json()
     if(!result.ok||!json.ok)throw new Error(json.error||'No se pudo consultar')
     if(current!==version.current)return
     setRows(json.attempts);setAllowed(true)
   }catch(e){if(current===version.current)setError(e instanceof Error?e.message:'No se pudo consultar')}
   finally{if(current===version.current)setBusy(false)}
 },[])
 useEffect(()=>{void load();const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){++version.current;setBusy(false);setRows([]);setAllowed(false);setError('Ingresá con tu cuenta comercial autorizada.')}});return()=>{++version.current;subscription.unsubscribe()}},[load])
 const shown=rows.filter(a=>a.email.includes(query.trim().toLowerCase())&&(filter==='all'||(filter==='pending'?!signed(a):filter==='failed'?a.status==='rejected'||a.status==='rate_limited':signed(a))))
 return <main className="access-control ph-no-capture ph-mask" data-ph-no-capture data-ph-mask>
   <style>{`
    .access-control{min-height:100vh;background:#f3eeee;color:#050002;padding:28px max(16px,calc((100vw - 1200px)/2));font-family:Inter,system-ui,sans-serif}.access-control *{box-sizing:border-box}.access-control section{background:#fffaf8;border:1px solid #e2d8da;border-radius:20px;padding:20px;margin-bottom:16px}.access-control h1{font-size:clamp(26px,4vw,36px);letter-spacing:-.045em;margin:10px 0}.access-control p{color:#655b60;line-height:1.5}.access-control nav,.access-control .tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:14px}.access-control button,.access-control a,.access-control select,.access-control input{font:inherit;border:1px solid #d8ced0;border-radius:12px;background:#fffaf8;padding:10px 14px;color:#050002;text-decoration:none}.access-control button,.access-control a{font-weight:700;cursor:pointer}.access-control a{background:#f2a8a9;border-color:#f2a8a9}.access-control input{min-width:180px;flex:1}.access-control .scroll{overflow:auto}.access-control table{width:100%;min-width:750px;border-collapse:collapse;text-align:left}.access-control th,.access-control td{padding:12px 10px;border-bottom:1px solid #ece2e4;vertical-align:top;overflow-wrap:anywhere}.access-control th{font-size:12px;color:#655b60}.access-control small{display:block;color:#655b60;margin-top:5px}.access-control .ok{color:#175c39;font-weight:700}.access-control .bad{color:#8c2533;font-weight:700}
   `}</style>
   <section><VerloBrand/><h1>Historial de accesos</h1><p>Últimas 200 solicitudes de los últimos siete días, a partir de la activación del registro.</p>
   <nav><a href="/control/seguimiento">Volver a Seguimiento</a><button disabled={busy} onClick={()=>void load()}>Actualizar</button></nav></section>
   {busy&&<section>Consultando accesos…</section>}
   {error&&<section role="alert">{error} <nav><a href="/login?next=%2Fcontrol%2Faccesos">Ingresar a VERLO</a></nav></section>}
   {allowed&&!busy&&<section><p><strong>{rows.length}</strong> solicitudes registradas · <strong>{rows.filter(a=>a.status==='rejected').length}</strong> rechazadas · <strong>{rows.filter(a=>a.status==='rate_limited').length}</strong> limitadas · <strong>{rows.filter(signed).length}</strong> con un inicio de sesión posterior.</p>
     <div className="tools"><input aria-label="Buscar por email" placeholder="Buscar por email" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Filtrar accesos" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todas</option><option value="failed">Rechazos y límites</option><option value="pending">Sin ingreso posterior</option><option value="signed">Con ingreso posterior</option></select></div>
     <div className="scroll"><table><thead><tr><th>Email</th><th>Solicitud (Argentina)</th><th>Resultado</th><th>Ingreso posterior</th></tr></thead><tbody>{shown.map(a=><tr key={a.id}><td>{a.email}</td><td>{fmt(a.requested_at)}<small>{a.flow==='activation'?'Desde formulario':'Desde login'}</small></td><td className={a.status==='rejected'||a.status==='rate_limited'?'bad':''}>{labels[a.status]||a.status}{a.error_code&&<small>{a.error_code}</small>}</td><td className={signed(a)?'ok':''}>{signed(a)?fmt(a.last_sign_in_at):'No registrado'}</td></tr>)}</tbody></table></div>
     {!shown.length&&<p>No hay solicitudes para este filtro.</p>}<p><small>Una solicitud aceptada no acredita entrega en la bandeja de entrada. El ingreso posterior confirma actividad de autenticación de esa cuenta, no el uso de un enlace particular.</small></p>
   </section>}
 </main>
}
