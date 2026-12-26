'use client'
import { useEffect,useState,useCallback,useRef,type FormEvent,type ReactNode } from 'react'
import { supabase } from '@/lib/supabase/client'
import { whatsappNumber } from '@/lib/admin/commercial-contacts'
import { actionsFor,statuses,money,terminal,documentsReady,validEmail,type Row,type Action } from '@/lib/solo-caucion/model'
import {trackPostHog} from '@/lib/posthog-client'
import {currentAttribution,clearAttribution} from '@/lib/solo-caucion/attribution'
import styles from './SoloCaucion.module.css'
import { InitialQuoteForm,InitialQuoteList,type InitialQuoteRow } from './InitialQuote'
export const soloEnabled=process.env.NEXT_PUBLIC_SOLO_CAUCION_ENABLED==='true'
type View='tenant'|'partner'|'control'
type RequestRow=Row&{marketing_attribution?:Record<string,string|number>|null;application_purpose?:'external_rental'|'prequalification';full_name:string;email:string;phone:string;dni?:string;cuit_cuil?:string;property_address?:string|null;income_ars?:number;employment_type?:string;co_income_ars?:number;duration_months:number;partner_note?:string;payment_confirmed_at?:string;payment_reference?:string;issued_at?:string;insurer_name?:string;policy_number?:string;created_at:string;updated_at:string;documents?:Record<string,boolean>}
type Payload={ok:boolean;requests:RequestRow[];source:boolean;email:string;initialQuotes?:InitialQuoteRow[]}
const employment:Record<string,string>={salary_receipt:'Recibo de sueldo',monotributo:'Monotributo',self_employed:'Autónomo',other_formal:'Otros ingresos demostrables',none:'Sin comprobante de ingresos'}
const docLabels:Record<string,string>={precontract:'Precontrato externo',proof:'Comprobante de ingresos',supplemental:'Documentación adicional',policy:'Póliza emitida'}
const actionLabels:Record<Action,string>={review:'Iniciar evaluación',request_info:'Pedir documentación',prequalify:'Precalificar',reject:'No aprobar',quote:'Enviar cotización',accept:'Aceptar cotización',decline:'Rechazar cotización',request_payment:'Solicitar pago',confirm_payment:'Confirmar cobro',issue:'Registrar emisión',record_net:'Registrar prima neta',resubmit:'Enviar documentación',complete_documents:'Completar datos y documentación del alquiler',withdraw:'Retirar solicitud'}
const date=(v:string|null|undefined)=>v?new Date(v).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}):'—'
const next:Record<string,string>={submitted:'PowerMarket debe evaluar',under_review:'Esperar resolución',more_info_required:'Inquilino completa documentación',prequalified:'PowerMarket prepara cotización',quoted:'Inquilino revisa y acepta',quote_accepted:'PowerMarket indica forma de pago',payment_pending:'PowerMarket verifica el cobro',payment_confirmed:'PowerMarket emite la póliza',issued:'Póliza disponible',not_eligible:'Operación cerrada',withdrawn:'Operación retirada'}
const nextFor=(row:RequestRow)=>row.status==='quote_accepted'&&!documentsReady(row)?'Inquilino adjunta precontrato y comprobantes antes del pago':next[row.status]
const initialHousingLabel=(r:RequestRow)=>r.application_purpose==='prequalification'?'Todavía buscaba propiedad':'Ya tenía propiedad'
const housingLabel=(r:RequestRow)=>r.property_address||r.application_purpose!=='prequalification'?'Propiedad encontrada':'Todavía buscando propiedad'
async function request(path:string,init:RequestInit={}){
  const {data:{session}}=await supabase.auth.getSession()
  if(!session)throw new Error('Iniciá sesión para continuar')
  const response=await fetch(path,{...init,cache:'no-store',headers:{...init.headers,Authorization:'Bearer '+session.access_token}})
  const body=await response.json().catch(()=>({}))
  if(!response.ok||!body.ok)throw new Error(body.error||'No pudimos completar esta acción')
  return body
}
async function document(row:RequestRow,kind:string,view:View){
  // Avoid popup blockers and keep the presigned URL out of the DOM and analytics.
  const result=await request('/api/caucion/document',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:row.id,kind,view})})
  const a=window.document.createElement('a'); a.href=result.url;a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';a.download='';a.click()
}
function ApplicationForm({verifiedEmail,initialEmail,initialQuote,onDone}:{verifiedEmail:string;initialEmail:string;initialQuote?:InitialQuoteRow;onDone:()=>void}){
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[employmentType,setEmployment]=useState('salary_receipt'),[purpose,setPurpose]=useState<'external_rental'|'prequalification'>(initialQuote?.purpose||'external_rental')
  const [enteredEmail,setEnteredEmail]=useState(initialEmail),[verificationBusy,setVerificationBusy]=useState(false),[verificationSent,setVerificationSent]=useState(''),[verificationError,setVerificationError]=useState('')
  const normalizedEmail=enteredEmail.trim().toLowerCase()
  const needsVerification=validEmail(normalizedEmail)&&normalizedEmail!==verifiedEmail.trim().toLowerCase()
  async function verifyEmail(){
    if(!needsVerification||verificationBusy)return
    setVerificationBusy(true);setVerificationError('')
    try{
      const res=await fetch('/api/caucion/access',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:normalizedEmail,attribution:currentAttribution()})})
      const body=await res.json()
      if(!res.ok||!body.ok)throw new Error(body.error||'No pudimos enviar el acceso')
      setVerificationSent(normalizedEmail)
      trackPostHog('solo_caucion_access_requested',{area:'solo_caucion'})
    }catch(e){setVerificationError(e instanceof Error?e.message:'No pudimos enviar el enlace')}finally{setVerificationBusy(false)}
  }
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy||verificationBusy)return
    const data=new FormData(e.currentTarget);setError('')
    if(String(data.get('email')||'').trim().toLowerCase()!==verifiedEmail.trim().toLowerCase()){
      setError('Verificá el email indicado antes de enviar la solicitud.');return
    }
    const normalizedPhone=whatsappNumber(data.get('phone'))
    if(!normalizedPhone){setError('Ingresá un teléfono válido con código de área.');return}
    const income=Number(data.get('income'))
    if(!Number.isFinite(income)||income<=0){setError('Los ingresos mensuales deben ser mayores a cero.');return}
    setBusy(true)
    const attribution=currentAttribution();if(attribution)data.set('marketing_attribution',JSON.stringify(attribution))
    try{
      await request('/api/caucion',{method:'POST',body:data})
      clearAttribution()
      trackPostHog('solo_caucion_submitted',{area:'solo_caucion',role:'tenant',purpose})
      onDone()
    }catch(e){setError(e instanceof Error?e.message:'No pudimos enviar la solicitud')}finally{setBusy(false)}
  }
  return <form onSubmit={submit} className="ph-no-capture ph-mask" data-ph-no-capture data-ph-mask>
    <h2>Solicitá tu caución</h2>{initialQuote?.status==="quoted"&&<p>Cotización orientativa: {money(initialQuote.premium_ars)} · Vigencia: {initialQuote.quote_valid_until}. Sujeta a evaluación y confirmación del broker.</p>}<p>Podés comenzar sin adjuntar documentación. No se genera ninguna búsqueda ni contrato VERLO.</p>
    <fieldset className={styles.formGroup}>
      <legend>¿En qué etapa estás?</legend>
      <div className={styles.purposeChoices}>
        <label className={purpose==='external_rental'?styles.choiceSelected:styles.choice}><input type="radio" name="purpose" value="external_rental" checked={purpose==='external_rental'} onChange={()=>setPurpose('external_rental')}/><span><strong>Ya encontré dónde alquilar</strong><small>Quiero cotizar mi caución.</small></span></label>
        <label className={purpose==='prequalification'?styles.choiceSelected:styles.choice}><input type="radio" name="purpose" value="prequalification" checked={purpose==='prequalification'} onChange={()=>setPurpose('prequalification')}/><span><strong>Todavía estoy buscando</strong><small>Quiero saber si puedo precalificar.</small></span></label>
      </div>
    </fieldset>
    <fieldset className={styles.formGroup}><legend>Tus datos</legend>
    <div className={styles.grid}>
      <label>Nombre y apellido<input required name="full_name" defaultValue={initialQuote?.full_name} minLength={3} maxLength={150} autoComplete="name"/></label>
      <div><label>Email<input required name="email" type="email" maxLength={254} autoComplete="email" value={enteredEmail} onChange={e=>{setEnteredEmail(e.target.value);setVerificationError('');setError('')}}/></label>
      {needsVerification&&<div className={styles.buttons} style={{marginTop:8}}>{verificationSent===normalizedEmail?<small role="status">Revisá tu correo y abrí el enlace para continuar.</small>:<button type="button" disabled={verificationBusy||busy} onClick={()=>void verifyEmail()}>{verificationBusy?'Enviando…':'Verificar email'}</button>}{verificationError&&<small role="alert" className={styles.error}>{verificationError}</small>}</div>}</div>
      <label>Teléfono (con código de área)<input required name="phone" defaultValue={initialQuote?.phone} type="tel" minLength={8} maxLength={30} autoComplete="tel"/></label>
      <label>DNI<input name="dni" required inputMode="numeric" pattern="[0-9]{6,9}" maxLength={9}/></label>
      <label>CUIT/CUIL (11 dígitos)<input required name="cuit_cuil" inputMode="numeric" pattern="[0-9]{11}" maxLength={11}/></label>
    </div></fieldset>
    <fieldset className={styles.formGroup}><legend>Tu alquiler y tus ingresos</legend>
    <div className={styles.grid}>
      {purpose==='external_rental'&&<label>Dirección y localidad del alquiler<input required name="address" minLength={5} maxLength={250}/></label>}
      <label>{purpose==='prequalification'?'Alquiler mensual estimado (ARS)':'Alquiler mensual (ARS)'}<input required name="rent" defaultValue={initialQuote?.rent_ars} inputMode="decimal" type="number" min="1" step="0.01"/></label>
      <label>{purpose==='prequalification'?'Expensas estimadas (ARS)':'Expensas mensuales (ARS)'}<input required name="expenses" inputMode="decimal" type="number" min="0" step="0.01" defaultValue={initialQuote?.expenses_ars??0}/></label>
      <label>Plazo en meses<input required name="months" type="number" min="1" max="120" step="1" defaultValue={initialQuote?.duration_months??24}/></label>
      <label>Ingresos mensuales (ARS)<input required name="income" type="number" min="0.01" step="0.01"/></label>
      <label>Tipo de ingresos<select name="employment" value={employmentType} onChange={e=>setEmployment(e.target.value)}>{Object.entries(employment).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label>Ingresos del co-inquilino, si corresponde (ARS)<input name="co_income" type="number" min="0" step="0.01"/></label>
    </div></fieldset>
    <details className={styles.optionalDocs}>
      <summary>¿Tenés documentación? Podés adjuntarla ahora.</summary>
      <p>Es opcional para iniciar. Antes del pago vas a completar el precontrato y los comprobantes correspondientes. PDF, JPG o PNG; los archivos juntos deben pesar menos de 3,8 MB.</p>
      <div className={styles.grid}>{purpose==='external_rental'&&<label>Precontrato de alquiler externo<input name="precontract" type="file" accept="application/pdf,image/jpeg,image/png"/></label>}
      <label>Comprobante de ingresos<input name="proof" type="file" accept="application/pdf,image/jpeg,image/png"/></label></div>
    </details>
    <p><label className={styles.check}><input type="checkbox" name="consent" value="yes" required/>Autorizo a VERLO a compartir estos datos y archivos con PowerMarket para evaluar y gestionar exclusivamente mi solicitud de caución.</label></p>
    {process.env.NEXT_PUBLIC_SOLO_CAUCION_META_ENABLED==='true'&&<p><label className={styles.check}><input type="checkbox" name="marketing_consent" value="yes"/>Acepto, de manera opcional, que VERLO comunique a Meta la finalización de mi solicitud y el identificador de clic publicitario para medir anuncios, sin compartir mis datos personales declarados ni documentación.</label></p>}
    {error&&<p role="alert" className={styles.error}>{error}</p>}<button className={styles.primary} disabled={busy||verificationBusy||needsVerification} type="submit">{busy?'Enviando…':'Enviar solicitud de caución'}</button>
  </form>
}
function PushConsent(){
  const [feedback,setFeedback]=useState(''),[busy,setBusy]=useState(false)
  async function activate(){
    setBusy(true);setFeedback('')
    try{
      if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window))throw new Error('Este dispositivo no admite notificaciones web. Te avisaremos por email.')
      const permission=await Notification.requestPermission()
      if(permission!=='granted')throw new Error('No se concedió el permiso. Te avisaremos por email.')
      const registration=await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>window.setTimeout(()=>reject(new Error('No pudimos preparar las notificaciones. Reintentá más tarde.')),5000))])
      let subscription=await registration.pushManager.getSubscription()
      if(!subscription){
        const key=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
        if(!key)throw new Error('Notificaciones no disponibles por ahora')
        const base64=key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4)
        subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(base64),c=>c.charCodeAt(0))})
      }
      await request('/api/caucion/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(subscription.toJSON())})
      setFeedback('Notificaciones activadas para esta caución.')
    }catch(e){setFeedback(e instanceof Error?e.message:'No pudimos activar los avisos.')}finally{setBusy(false)}
  }
  return <div className={styles.buttons}><button disabled={busy} onClick={()=>void activate()}>{busy?'Activando…':'Activar notificaciones'}</button>{feedback&&<small role="status">{feedback}</small>}</div>
}
function ActionForm({row,action,view,onDone,onCancel}:{row:RequestRow;action:Action;view:View;onDone:()=>void;onCancel:()=>void}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return
    const data=new FormData(e.currentTarget);data.set('id',row.id);data.set('revision',String(row.revision));data.set('view',view);data.set('action',action)
    let body:BodyInit=data;let headers:Record<string,string>={}
    if(action!=='resubmit'&&action!=='issue'&&action!=='complete_documents'){
      const json:Record<string,unknown>=Object.fromEntries(data.entries())
      if(action==='confirm_payment')json.confirmed=data.get('confirmed')==='yes'
      if(action==='quote'){json.valid_until=new Date(String(data.get('valid_until'))).toISOString()}
      body=JSON.stringify(json);headers={'Content-Type':'application/json'}
    }
    setBusy(true);setError('')
    try{await request('/api/caucion',{method:'PATCH',headers,body});trackPostHog('solo_caucion_action_completed',{area:'solo_caucion',role:view,action});onDone()}catch(e){setError(e instanceof Error?e.message:'No pudimos registrar la acción')}finally{setBusy(false)}
  }
  return <form className={styles.row} onSubmit={submit}><h3>{actionLabels[action]}</h3>
    <div className={styles.grid}>
      {action==='prequalify'&&<label>Cobertura mensual aprobada (alquiler + expensas)<input name="coverage" type="number" min="1" step="0.01" required defaultValue={Number(row.rent_ars)+Number(row.expenses_ars)}/></label>}
      {action==='quote'&&<><label>Prima total cotizada (ARS)<input type="number" min="1" step="0.01" name="premium" defaultValue={row.premium_ars||''} required/></label><label>Vigente hasta<input name="valid_until" type="datetime-local" required/></label></>}
      {['request_info','reject','request_payment','prequalify','quote'].includes(action)&&<label>{action==='request_payment'?'Instrucciones para coordinar el pago con PowerMarket':'Observaciones para el inquilino'}<textarea name="note" maxLength={2000} required={['request_info','reject','request_payment'].includes(action)}/></label>}
      {action==='confirm_payment'&&<><label>Referencia del cobro acreditado<input name="payment_reference" maxLength={180} required/></label><label className={styles.check}><input type="checkbox" name="confirmed" value="yes" required/>Confirmo que el pago de la caución fue efectivamente acreditado.</label></>}
      {['confirm_payment','record_net'].includes(action)&&<label>Prima neta real (ARS){action==='confirm_payment'?' · opcional':''}<input name="net_premium" type="number" min="0.01" step="0.01" required={action==='record_net'} defaultValue={row.net_premium_ars||''}/></label>}
      {action==='issue'&&<><label>Aseguradora<input name="insurer" required maxLength={150}/></label><label>Número de póliza<input name="policy_number" required maxLength={120}/></label><label>Póliza emitida<input type="file" name="file" accept="application/pdf,image/jpeg,image/png" required/></label></>}
      {action==='resubmit'&&<label>Adjuntá la documentación solicitada<input type="file" name="file" accept="application/pdf,image/jpeg,image/png" required/></label>}
      {action==='complete_documents'&&<>
        <label>Dirección y localidad del alquiler<input name="address" minLength={5} maxLength={250} required defaultValue={row.property_address||''}/></label>
        <label>Alquiler mensual (ARS)<input name="rent" type="number" min="1" step="0.01" required defaultValue={row.rent_ars}/></label>
        <label>Expensas mensuales (ARS)<input name="expenses" type="number" min="0" step="0.01" required defaultValue={row.expenses_ars}/></label>
        <label>Plazo en meses<input name="months" type="number" min="1" max="120" step="1" required defaultValue={row.duration_months}/></label>
        <label>{row.documents?.precontract?'Precontrato actualizado (si cambian las condiciones)':'Precontrato externo'}<input name="precontract" type="file" accept="application/pdf,image/jpeg,image/png" required={!row.documents?.precontract}/></label>
        {!row.documents?.proof&&row.employment_type!=='none'&&<label>Comprobante de ingresos<input name="proof" type="file" accept="application/pdf,image/jpeg,image/png" required/></label>}
      </>}
    </div>
    {action==='complete_documents'&&<p>Si cambian los importes o el plazo, PowerMarket volverá a evaluar y cotizar la solicitud. Los archivos juntos deben pesar menos de 3,8 MB.</p>}
    {action==='accept'&&<p>Aceptás la cotización de {money(row.premium_ars)} sin pagar todavía. PowerMarket te indicará cómo continuar. Si todavía no presentaste la documentación, completala antes de coordinar el pago.</p>}
    {action==='withdraw'&&<p>La solicitud quedará retirada, no se iniciará ningún contrato ni cobro de VERLO.</p>}
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    <div className={styles.buttons} style={{marginTop:12}}><button type="submit" className={styles.primary} disabled={busy}>{busy?'Guardando…':'Confirmar'}</button><button type="button" disabled={busy} onClick={onCancel}>Cancelar</button></div>
  </form>
}
function Detail({row,view,onDone}:{row:RequestRow;view:View;onDone:()=>void}){
  const [action,setAction]=useState<Action|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const actor=view==='partner'?'partner':'tenant'
  return <article className={styles.row}>
    <div className={styles.bar}><h3>{view==='partner'?row.full_name:'Tu solicitud · Solo caución'}</h3><span className={styles.badge}>{statuses[row.status]}</span></div>
    <small>Última actualización: {date(row.updated_at)}</small>
    <div className={styles.grid} style={{marginTop:12}}>
      {view==='partner'&&<div><strong>Contacto</strong><p>{row.email}<br/>{row.phone}<br/>DNI declarado: {row.dni}<br/>CUIT/CUIL: {row.cuit_cuil}</p></div>}
      <div><strong>{housingLabel(row)}</strong><p>{row.property_address||'Propiedad por definir'}<br/>{money(row.rent_ars)} + {money(row.expenses_ars)} de expensas<br/>{row.duration_months} meses</p></div>
      {view==='partner'&&<div><strong>Ingresos declarados</strong><p>{money(row.income_ars)} · {employment[row.employment_type||'']??'—'}<br/>Co-inquilino: {money(row.co_income_ars)}</p></div>}
      <div><strong>Cobertura y prima</strong><p>Cobertura: {money(row.approved_total_ars)}<br/>Prima total: {money(row.premium_ars)}<br/>Vigencia cotización: {date(row.quote_valid_until)}</p></div>
      {row.payment_confirmed_at&&<div><strong>Cobro acreditado</strong><p>{date(row.payment_confirmed_at)}{view==='partner'&&<><br/>Referencia: {row.payment_reference}<br/>Prima neta: {money(row.net_premium_ars)}</>}</p></div>}
      {row.issued_at&&<div><strong>Póliza emitida</strong><p>{row.insurer_name}<br/>{row.policy_number}<br/>{date(row.issued_at)}</p></div>}
    </div>
    {!documentsReady(row)&&!terminal(row.status)&&<p><strong>Documentación pendiente:</strong> completala cuando tengas el alquiler definido, antes de coordinar el pago.</p>}
    <strong>Próximo paso</strong><p>{nextFor(row)}{row.partner_note&&<><br/>{row.partner_note}</>}</p>
    <div className={styles.buttons}>{Object.entries(row.documents||{}).filter(([,exists])=>exists).map(([kind])=><button disabled={busy} key={kind} onClick={async()=>{setBusy(true);setError('');try{await document(row,kind,view)}catch(e){setError(e instanceof Error?e.message:'No pudimos abrir el archivo')}finally{setBusy(false)}}}>{docLabels[kind]}</button>)}</div>
    {view==='tenant'&&['prequalified','quoted','quote_accepted'].includes(row.status)&&<p><a className={styles.button} href="mailto:hola@verlo.lat?subject=Certificado%20de%20precalificaci%C3%B3n">Pedir certificado de precalificación gratuito</a></p>}
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    {!action&&<div className={styles.buttons} style={{marginTop:14}}>{actionsFor(row,actor).map(a=><button key={a} className={['withdraw','reject','decline'].includes(a)?'':styles.primary} onClick={()=>setAction(a)}>{actionLabels[a]}</button>)}</div>}
    {action&&<ActionForm key={row.id+action+row.revision} row={row} action={action} view={view} onCancel={()=>setAction(null)} onDone={()=>{setAction(null);onDone()}}/>}
  </article>
}
export default function SoloCaucionPanel({view,publicPage=false,showEntry=false,missingProfile=false,fallback}:{view:View;publicPage?:boolean;showEntry?:boolean;missingProfile?:boolean;fallback?:ReactNode}){
  const [data,setData]=useState<Payload|null>(null),[loading,setLoading]=useState(soloEnabled),[error,setError]=useState(''),[login,setLogin]=useState(false),[sent,setSent]=useState(false),[email,setEmail]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState<string|null>(null),[query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[newForm,setNewForm]=useState(false)
  const [continueQuote,setContinueQuote]=useState(false)
  useEffect(()=>{if(publicPage&&new URLSearchParams(window.location.search).get('continuar')==='1')setContinueQuote(true)},[publicPage])
  const serial=useRef(0)
  const freshVerification=useRef<string|null>(null)
  const load=useCallback(async()=>{
    if(!soloEnabled)return
    const current=++serial.current;setLoading(true);setError('')
    try{
      const {data:{session}}=await supabase.auth.getSession()
      if(current!==serial.current)return
      if(!session){freshVerification.current=null;setLogin(true);setData(null);return}
      setLogin(false)
      const res=await request('/api/caucion?view='+view)
      if(current!==serial.current)return
      if(publicPage){
        if(freshVerification.current!==session.user.id)freshVerification.current=null
        try{
          if(sessionStorage.getItem('verlo:solo-caucion:verified')===session.user.id){
            freshVerification.current=session.user.id
            sessionStorage.removeItem('verlo:solo-caucion:verified')
          }
        }catch{/* Optional prefill only. */}
      }
      setData(res as Payload)
    }catch(e){if(current===serial.current)setError(e instanceof Error?e.message:'No pudimos cargar las solicitudes')}
    finally{if(current===serial.current)setLoading(false)}
  },[view,publicPage])
  useEffect(()=>{if(!soloEnabled)return;if(publicPage)currentAttribution();void load();const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'||event==='SIGNED_IN')window.setTimeout(()=>void load(),0)});return()=>{serial.current++;subscription.unsubscribe()}},[load,publicPage])
  async function send(e:FormEvent){
    e.preventDefault();if(busy)return
    setBusy(true);setError('')
    try{const res=await fetch('/api/caucion/access',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,attribution:currentAttribution()})});const body=await res.json();if(!res.ok||!body.ok)throw new Error(body.error||'No pudimos enviar el enlace');setSent(true);trackPostHog('solo_caucion_access_requested',{area:'solo_caucion'})}catch(e){setError(e instanceof Error?e.message:'No pudimos enviar el enlace')}finally{setBusy(false)}
  }
  if(!soloEnabled)return missingProfile?fallback:publicPage?<section className={styles.panel}><h2>Próximamente</h2><p>La solicitud de caución independiente todavía no está disponible.</p></section>:null
  if(missingProfile&&(!data||!data.source&&!data.requests.length))return <>{fallback}{!loading&&!error&&showEntry&&<section className={styles.panel}><h2>¿Ya encontraste dónde alquilar?</h2><a className={styles.button+' '+styles.primary} href="/caucion">Solicitar solo caución</a></section>}</>
  if(!publicPage&&view==='tenant'&&!loading&&!error&&!data?.requests.length&&!showEntry&&!missingProfile)return null
  if(!publicPage&&login)return null
  if(loading&&!publicPage&&!missingProfile&&!data&&view==='tenant')return null
  const rows=data?.requests||[],active=rows.some(row=>!terminal(row.status)),visible=rows.filter(r=>(filter==='all'||r.status===filter)&&[r.full_name,r.email,r.phone].join(' ').toLowerCase().includes(query.toLowerCase()))
  const initialQuote=data?.initialQuotes?.find(r=>r.status!=='converted')
  const current=rows.find(r=>r.id===selected)
  const paid=rows.filter(r=>r.payment_confirmed_at),issued=rows.filter(r=>r.issued_at)
  const net=paid.filter(r=>r.net_premium_ars!=null).reduce((s,r)=>s+Number(r.net_premium_ars),0)
  return <section className={styles.panel+' ph-no-capture ph-mask'} data-ph-no-capture data-ph-mask>
    <div className={styles.bar}><h2>{view==='tenant'?'Solo caución':'Caución externa · /caucion'}</h2>{data&&<div className={styles.buttons}>{(!publicPage||rows.length>0)&&<button type="button" disabled={loading} onClick={()=>void load()}>Actualizar</button>}{(missingProfile||publicPage&&rows.length>0&&(active||!newForm))&&<button type="button" onClick={async()=>{await supabase.auth.signOut({scope:'local'});window.location.assign('/caucion')}}>Cerrar sesión</button>}</div>}</div>
    {loading?<p>Cargando…</p>:login&&publicPage?<>{!continueQuote&&<InitialQuoteForm/>}<div className={styles.divider}/>{!continueQuote?<button type="button" onClick={()=>setContinueQuote(true)}>Ya recibí una cotización / continuar solicitud</button>:<form onSubmit={send}><p>Verificá tu correo para avanzar con la solicitud y seguirla desde Mi VERLO.</p><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={254} required autoComplete="email"/></label><div className={styles.buttons} style={{marginTop:12}}><button type="submit" disabled={busy} className={styles.primary}>{busy?'Enviando…':'Recibir acceso por email'}</button></div>{sent&&<p className={styles.success} role="status">Te enviamos un acceso. Abrí el último correo recibido (revisá Spam) para volver a este formulario.</p>}<button type="button" onClick={()=>setContinueQuote(false)} style={{marginTop:12}}>Volver a pedir cotización</button></form>}</>:error?<><p role="alert" className={styles.error}>{error}</p><button onClick={()=>void load()}>Reintentar</button></>:data&&view==='tenant'?<>
      {rows.map(row=><Detail key={row.id+':'+row.revision} row={row} view={view} onDone={()=>void load()}/>)}
      {rows.length>0&&<PushConsent/>}
      {!active&&(publicPage&&(rows.length===0||newForm)?<ApplicationForm key={data.email} verifiedEmail={data.email} initialEmail={freshVerification.current||initialQuote?data.email:''} initialQuote={initialQuote} onDone={()=>{freshVerification.current=null;setNewForm(false);void load()}}/>:publicPage?<button className={styles.primary} onClick={()=>setNewForm(true)}>Nueva solicitud</button>:<div><p>{rows.length?'Podés iniciar otra solicitud si ya tenés un nuevo alquiler.':'Si conseguiste una vivienda por fuera de VERLO, podés solicitar el seguro de caución sin contratar el contrato.'}</p><a className={styles.button+' '+styles.primary} href="/caucion">{rows.length?'Nueva solicitud':'Solicitar solo caución'}</a></div>)}
      {publicPage&&<p><a href="/mi-verlo">Volver a Mi VERLO</a></p>}
    </>:data&&<>
      <InitialQuoteList rows={data.initialQuotes||[]} partner={view==='partner'} send={request} onDone={()=>void load()}/>
      <p>Solicitudes recibidas desde /caucion · todo el historial. No generan matches ni contratos VERLO.</p>
      <div className={styles.grid}>{[['Solicitudes',rows.length],['Pendientes',rows.filter(r=>!terminal(r.status)).length],['Cobros confirmados',paid.length],['Pólizas emitidas',issued.length],...(view==='control'?[['Prima neta registrada',money(net)],['Comisión estimada al 50%',money(net/2)],['Cobros sin prima neta',paid.filter(r=>r.net_premium_ars==null).length]]:[])].map(([label,value])=><div key={label} className={styles.metric}><strong>{value}</strong>{label}</div>)}</div>
      {view==='control'&&<p>Comisión devengada estimada sobre la prima neta registrada por PowerMarket. No acredita liquidación ni cobro por VERLO.</p>}
      <div className={styles.grid} style={{margin:'14px 0'}}><label>Buscar<input placeholder="Nombre, email o teléfono" value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Estado<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todos</option>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
      <div className={styles.scroll}><table className={styles.table}><thead><tr><th>Solicitante</th><th>{view==='partner'?'Situación del alquiler':'Situación inicial'}</th><th>Alquiler + expensas</th><th>Estado / próximo paso</th><th>Prima</th>{view==='control'?<th>Comisión estimada</th>:<th>Ficha</th>}</tr></thead><tbody>{visible.map(row=><tr key={row.id}><td><strong>{row.full_name}</strong><small>{row.email}</small><small>{row.phone}</small><small>{documentsReady(row)?'Documentación presentada':'Documentación pendiente'}</small><small>{date(row.created_at)}</small>{view==='control'&&<small>Origen: {row.marketing_attribution?.utm_source||'No identificado'}{row.marketing_attribution?.utm_campaign?' · '+row.marketing_attribution.utm_campaign:''}</small>}{view==='control'&&<small><a href={'mailto:'+encodeURIComponent(row.email)}>Email</a></small>}</td><td>{view==='partner'?housingLabel(row):initialHousingLabel(row)}</td><td>{money(Number(row.rent_ars)+Number(row.expenses_ars))}</td><td><span className={styles.badge}>{statuses[row.status]}</span><small>{nextFor(row)}</small><small>{date(row.updated_at)}</small></td><td>{money(row.premium_ars)}</td>{view==='control'?<td>{row.payment_confirmed_at&&row.net_premium_ars!=null?money(Number(row.net_premium_ars)/2):'Pendiente'}</td>:<td><button onClick={()=>setSelected(row.id)}>Ver ficha</button></td>}</tr>)}</tbody></table>{!visible.length&&<p>No hay solicitudes para mostrar.</p>}</div>
      {view==='partner'&&current&&<><button onClick={()=>setSelected(null)}>Cerrar ficha</button><Detail key={current.id+':'+current.revision} row={current} view={view} onDone={()=>void load()}/></>}
    </>}
    {error&&login&&<p className={styles.error} role="alert">{error}</p>}
  </section>
}

