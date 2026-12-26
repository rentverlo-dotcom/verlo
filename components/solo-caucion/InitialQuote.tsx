'use client'
import { useState,type FormEvent } from 'react'
import { money } from '@/lib/solo-caucion/model'
import { currentAttribution } from '@/lib/solo-caucion/attribution'
import styles from './SoloCaucion.module.css'

export type InitialQuoteRow={id:string;created_at:string;email:string;full_name:string;phone:string;purpose:'external_rental'|'prequalification';rent_ars:number;expenses_ars:number;duration_months:number;status:'pending'|'quoted'|'converted';premium_ars:number|null;quote_valid_until:string|null;quote_email_status?:string}

export function InitialQuoteForm(){
  const [sent,setSent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return
    const data=Object.fromEntries(new FormData(e.currentTarget).entries())
    setBusy(true);setError('')
    try{
      const res=await fetch('/api/caucion/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,consent:data.consent==='yes',attribution:currentAttribution()})})
      const body=await res.json()
      if(!res.ok||!body.ok)throw new Error(body.error||'No pudimos registrar tu consulta')
      setSent(true)
    }catch(e){setError(e instanceof Error?e.message:'No pudimos registrar tu consulta')}finally{setBusy(false)}
  }
  if(sent)return <div className={styles.row}><h3>Recibimos tu consulta</h3><p className={styles.success} role="status">El broker asociado te enviará la cotización por correo. Si ya tenías una consulta pendiente, revisaremos esa misma solicitud. No necesitás crear una cuenta ahora.</p><p>Cuando quieras avanzar, ingresá con el correo que nos dejaste.</p></div>
  return <form onSubmit={submit}>
    <h3>Cotizá sin registrarte</h3>
    <p>Pedí una cotización orientativa. No necesitás verificar tu email ni presentar documentación para este primer paso.</p>
    <div className={styles.grid}>
      <label>Situación del alquiler<select name="purpose" defaultValue="external_rental"><option value="external_rental">Ya encontré dónde alquilar</option><option value="prequalification">Todavía estoy buscando</option></select></label>
      <label>Alquiler mensual (ARS)<input name="rent" type="number" min="1" step="0.01" required/></label>
      <label>Expensas mensuales (ARS)<input name="expenses" type="number" min="0" step="0.01" defaultValue="0" required/></label>
      <label>Plazo en meses<input name="months" type="number" min="1" max="120" defaultValue="24" required/></label>
      <label>Nombre y apellido<input name="full_name" minLength={3} maxLength={150} autoComplete="name" required/></label>
      <label>Email<input name="email" type="email" maxLength={254} autoComplete="email" required/></label>
      <label>Teléfono con código de área<input name="phone" type="tel" maxLength={30} autoComplete="tel" required/></label>
    </div>
    <div hidden><input name="website" tabIndex={-1} autoComplete="off"/></div>
    <p><label className={styles.check}><input name="consent" type="checkbox" value="yes" required/>Autorizo a VERLO a compartir mis datos de contacto y del alquiler con el broker asociado para responder esta consulta.</label></p>
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    <button className={styles.primary} disabled={busy} type="submit">{busy?'Enviando…':'Pedir cotización'}</button>
  </form>
}

export function InitialQuoteList({rows,partner,send,onDone}:{rows:InitialQuoteRow[];partner:boolean;send:(path:string,init:RequestInit)=>Promise<unknown>;onDone:()=>void}){
  const [selected,setSelected]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
  async function submit(e:FormEvent<HTMLFormElement>,id:string){
    e.preventDefault();if(busy)return
    const values=Object.fromEntries(new FormData(e.currentTarget).entries())
    setBusy(true);setError('')
    try{await send('/api/caucion/quote',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({...values,id})});setSelected(null);onDone()}catch(e){setError(e instanceof Error?e.message:'No pudimos registrar la cotización')}finally{setBusy(false)}
  }
  return <div className={styles.row}>
    <h3>Cotizaciones iniciales · sin autenticación</h3>
    <p>{rows.filter(r=>r.status==='pending').length} pendientes de cotizar · {rows.filter(r=>r.status==='quoted').length} cotizadas · {rows.filter(r=>r.status==='converted').length} continuaron la solicitud</p>
    {rows.length===0?<p>No hay consultas iniciales.</p>:<div className={styles.scroll}><table className={styles.table}><thead><tr><th>Contacto declarado</th><th>Alquiler / expensas / plazo</th><th>Estado</th><th>Cotización</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}>
      <td><strong>{row.full_name}</strong><small>{row.email}</small><small>{row.phone}</small><small>{new Date(row.created_at).toLocaleDateString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})}</small><small>Contacto todavía no verificado</small></td>
      <td>{money(row.rent_ars)} + {money(row.expenses_ars)}<small>{row.duration_months} meses · {row.purpose==='prequalification'?'Todavía buscando':'Propiedad encontrada'}</small></td>
      <td>{row.status==='pending'?'Pendiente':row.status==='quoted'?'Cotizada':'Solicitud iniciada'}</td>
      <td>{row.status==='pending'&&partner?<>{selected===row.id?<form onSubmit={e=>void submit(e,row.id)}><label>Importe orientativo (ARS)<input name="premium" type="number" min="1" step="0.01" required/></label><label>Vigencia hasta<input name="valid_until" type="date" required/></label>{error&&<p role="alert">{error}</p>}<button type="submit" disabled={busy} className={styles.primary}>Registrar y encolar correo</button><button type="button" onClick={()=>setSelected(null)} disabled={busy}>Cancelar</button></form>:<button onClick={()=>{setError('');setSelected(row.id)}}>Cotizar</button>}</>:<>{money(row.premium_ars)}{row.quote_valid_until&&<small>Vigencia: {row.quote_valid_until}</small>}{row.premium_ars!=null&&<><small>Correo: {({accepted:'Aceptado por proveedor',pending:'Pendiente de envío',failed:'Fallido',cancelled:'Cancelado',not_queued:'No encolado',unavailable:'Sin dato'} as Record<string,string>)[row.quote_email_status||'unavailable']||row.quote_email_status}</small>{partner&&<a className={styles.button} href={'mailto:'+encodeURIComponent(row.email)+'?subject='+encodeURIComponent('Tu cotización orientativa de caución')+'&body='+encodeURIComponent('Hola, tu cotización orientativa es de '+money(row.premium_ars)+', vigente hasta '+row.quote_valid_until+'. Está sujeta a evaluación. Si te interesa avanzar, ingresá a https://verlo.lat/caucion?continuar=1#solicitud')}>Abrir correo manual</a>}</>}</>}</td>
    </tr>)}</tbody></table></div>}
  </div>
}
