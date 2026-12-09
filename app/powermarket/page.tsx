"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import PowerMarketButton from "@/components/powermarket/PowerMarketButton"
import actionStyles from "@/components/powermarket/PowerMarketButton.module.css"
import { createClient } from "@supabase/supabase-js"
import VerloBrand from "@/components/VerloBrand"
import {trackPostHog} from "@/lib/posthog-client"

type Application = {
 id:string;tenant_lead_id:string;status:string;requested_rent_ars:number;estimated_expenses_ars:number;monthly_income_ars:number;
 duration_months:number;employment_type:string;has_co_tenant:boolean;co_tenant_income_ars:number|null;
 approved_max_total_ars:number|null;approved_max_rent_ars:number|null;decision_expires_at:string|null;created_at:string;
 tenant?:{full_name:string|null;first_name?:string|null;last_name?:string|null;dni?:string|null;email:string|null;phone:string|null}|null
}
type PolicyRow={id:string;status:string;quote_id:string;lead_contract_id:string;insurer_name:string|null;policy_number:string|null;issued_at:string|null}
type QuoteRow={id:string;status:string;premium_ars:number|null;coverage_total_ars:number|null;valid_until:string|null}
type DocumentRow={id:string;kind:string;original_filename:string|null}
type ContractReview={id:string;lead_contract_id:string;version:number;status:string;pdf_sha256:string;partner_note:string|null;reviewed_at:string|null;current:boolean;operation_approved?:boolean;viewed_by_operator?:boolean}

const supabase=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
const money=(n:number|null|undefined)=>n==null?"—":new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:0}).format(n)
const labels:Record<string,string>={submitted:"Nueva",under_review:"En evaluación",more_info_required:"Documentación pendiente",prequalified:"Precalificada",not_eligible:"Rechazada",alternative_offered:"Monto alternativo",expired:"Vencida",withdrawn:"Retirada"}
const actions=[
 ["under_review","En evaluación","Revisar antecedentes y comprobantes","clock"],
 ["more_info_required","Pedir documentación","Solicitar información adicional","file"],
 ["prequalified","Precalificar","Aprobar el límite indicado","shield"],
 ["alternative_offered","Ofrecer otro monto","Proponer un límite alternativo","refresh"],
 ["not_eligible","Rechazar","Cerrar sin precalificación","x"],
] as const
const employmentLabels:Record<string,string>={
 salary_receipt:"Recibo de sueldo",
 monotributo:"Monotributo",
 self_employed:"Trabajador independiente",
 other_formal:"Otros ingresos formales",
 none:"Sin documentación de ingresos",
}
export default function PowerMarketDashboard(){
 const [items,setItems]=useState<Application[]>([]),[selected,setSelected]=useState<string|null>(null)
 const [error,setError]=useState(""),[loading,setLoading]=useState(true),[email,setEmail]=useState("")
 const [logged,setLogged]=useState(false),[busy,setBusy]=useState(false),[filter,setFilter]=useState("all"),[search,setSearch]=useState("")
 const [notice,setNotice]=useState("")
 const [pendingAction,setPendingAction]=useState<string|null>(null)
 const [actionFeedback,setActionFeedback]=useState<{kind:"success"|"error";message:string}|null>(null)
 const actionLock=useRef(false)
 const uiBusy=busy||pendingAction!==null
 const [amount,setAmount]=useState(""),[note,setNote]=useState(""),[docs,setDocs]=useState<DocumentRow[]|null>(null)
 const [reviews,setReviews]=useState<ContractReview[]|null>(null)
 const [quotes,setQuotes]=useState<QuoteRow[]|null>(null)
 const [policies,setPolicies]=useState<PolicyRow[]|null>(null)
 const current=items.find(item=>item.id===selected)||null
 const visible=useMemo(()=>items.filter(item=>(filter==="all"||item.status===filter)&&(!search||[item.tenant?.full_name,item.tenant?.email,item.tenant?.phone,item.id].some(v=>String(v||"").toLowerCase().includes(search.toLowerCase())))),[items,filter,search])
 const counts={new:items.filter(i=>i.status==="submitted").length,review:items.filter(i=>["under_review","more_info_required"].includes(i.status)).length,approved:items.filter(i=>["prequalified","alternative_offered"].includes(i.status)).length}
 async function token(){return (await supabase.auth.getSession()).data.session?.access_token}
 async function refresh(){
  const access=await token()
  if(!access){setLogged(false);setLoading(false);return}
  // QA: a verified email can self-activate only if it is explicitly allowlisted.
  // The server keeps the operator-first rule and checks Supabase Auth identity.
  if(process.env.NEXT_PUBLIC_SUPABASE_URL==="https://anptswspguyotnasoacq.supabase.co"){
    const grant=await fetch("/api/qa/powermarket/access",{
      method:"POST",headers:{Authorization:`Bearer ${access}`},cache:"no-store"
    })
    const verdict=await grant.json().catch(()=>({}))
    if(!grant.ok){setError(verdict.error||"Acceso QA no autorizado");setItems([]);setLogged(false);setLoading(false);return}
  }
  const res=await fetch("/api/powermarket/applications",{headers:{Authorization:`Bearer ${access}`},cache:"no-store"})
  const json=await res.json().catch(()=>({}))
  if(!res.ok){setError(json.error||"Acceso denegado");setItems([]);setLogged(false)}
  else{setError("");setItems(json.applications||[]);setLogged(true)}
  setLoading(false)
 }
 useEffect(()=>{
  // A VERLO-branded email opens this first-party page with a one-use hash.
  // Never transmit or log the hash in analytics, referrers or API requests.
  void (async()=>{
    const hash=new URLSearchParams(window.location.hash.slice(1))
    const tokenHash=hash.get("token_hash")
    const linkType=hash.get("type")
    if(tokenHash){
      window.history.replaceState(null,"",window.location.pathname)
      if(!["signup","magiclink"].includes(linkType||"")||!/^[a-f0-9]+$/i.test(tokenHash)){
        setError("Enlace de VERLO inválido");setLoading(false);return
      }
      const {error:verifyError}=await supabase.auth.verifyOtp({
        token_hash:tokenHash,type:linkType as "signup"|"magiclink",
      })
      if(verifyError){
        setError("El enlace venció o ya se utilizó. Solicitá uno nuevo desde VERLO.")
        setLoading(false);return
      }
      setNotice("Tu correo fue verificado. Accediendo al panel...")
    }
    await refresh()
  })()
 },[])
 function select(item:Application){if(uiBusy)return;trackPostHog("powermarket_application_opened",{area:"powermarket",role:"partner",status:item.status});setSelected(item.id);setActionFeedback(null);setDocs(null);setReviews(null);setQuotes(null);setPolicies(null);setNote("");setAmount(String(item.approved_max_total_ars??""));void runUiAction("reviews",async()=>{const total=await loadReviews(item.id);return total?total+" contrato(s) disponible(s).":"Todavía no hay un contrato generado para esta solicitud."})}
 async function requestVerloAccess(){
  setError("");setNotice("")
  const address=email.trim().toLowerCase()
  if(!["rentverlo@gmail.com","mpagoto@pmb.com.ar"].includes(address)){
    setError("Este acceso está reservado a usuarios autorizados de VERLO y PowerMarket.");return
  }
  setBusy(true)
  try{
    const response=await fetch("/api/qa/powermarket/invite",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({email:address}),
    })
    const body=await response.json().catch(()=>({}))
    if(!response.ok){setError(body.error||"No pudimos enviar el acceso");return}
    setNotice("Te enviamos un enlace de acceso desde VERLO. Abrí ese correo para entrar al panel.")
    setActionFeedback({kind:"success",message:"Enlace de acceso enviado. Revisá tu email."})
  }catch{setError("No pudimos comunicarnos con VERLO")}
  finally{setBusy(false)}
 }


 async function runUiAction(key:string,task:()=>Promise<string>){
  if(actionLock.current||busy)return
  actionLock.current=true
  setPendingAction(key)
  setActionFeedback(null)
  setError("")
  setNotice("")
  try{
   const message=await task()
   setActionFeedback({kind:"success",message})
  }catch(err){
   setActionFeedback({kind:"error",message:err instanceof Error?err.message:"No se pudo completar la acción. Reintentá."})
  }finally{
   actionLock.current=false
   setPendingAction(null)
  }
 }
 async function decide(status:string){
  if(!current||uiBusy)return
  const application=current
  const label=labels[status]||status
  if(application.status===status)return
  const hasLimit=status==="prequalified"||status==="alternative_offered"
  const approvedLimit=Number(amount)
  if(hasLimit&&(!amount.trim()||!Number.isFinite(approvedLimit)||approvedLimit<=0)){
   setActionFeedback({kind:"error",message:"Ingresá un límite mayor a cero (alquiler + expensas) antes de "+(status==="prequalified"?"precalificar.":"ofrecer otro monto.")})
   return
  }
  await runUiAction("decision:"+status,async()=>{
   const access=await token()
   if(!access)throw Error("Tu sesión venció. Volvé a ingresar a VERLO.")
   const res=await fetch("/api/powermarket/applications",{
    method:"PATCH",
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
    body:JSON.stringify({id:application.id,status,approved_max_total_ars:hasLimit?approvedLimit:null,note}),
   })
   const data=await res.json().catch(()=>({}))
   if(!res.ok){
    trackPostHog("powermarket_application_decision_failed",{area:"powermarket",role:"partner",decision:status})
    throw Error(data.error||"No se pudo guardar la decisión. Reintentá.")
   }
   trackPostHog("powermarket_application_decision_completed",{area:"powermarket",role:"partner",decision:status})
   setItems(prev=>prev.map(item=>item.id===application.id?{
    ...item,status,approved_max_total_ars:hasLimit?approvedLimit:null,
   }:item))
   // The request succeeded; a background refresh does not delay confirmation.
   void refresh().catch(()=>console.error("No se pudo actualizar el listado de PowerMarket"))
   return "Decisión guardada: "+label+". El estado está disponible en Mi VERLO del inquilino."
  })
 }
 async function loadReviews(applicationId?:string):Promise<number>{
  const id=applicationId||current?.id
  if(!id)throw Error("Elegí una solicitud.")
  const access=await token()
  if(!access)throw Error("Tu sesión venció. Volvé a ingresar.")
  // A recovered contract is displayed immediately in the partner's existing
  // view-only module; no tenant/owner action or second contract is needed.
  const sync=await fetch("/api/powermarket/contract-reviews",{
    method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
    body:JSON.stringify({application_id:id}),cache:"no-store",
  })
  const syncResult=await sync.json().catch(()=>({}))
  if(!sync.ok)throw Error(syncResult.error||"No se pudo sincronizar el contrato con VERLO.")
  const res=await fetch("/api/powermarket/contract-reviews?application_id="+encodeURIComponent(id),{headers:{Authorization:"Bearer "+access},cache:"no-store"})
  const data=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(data.error||"No se pudieron consultar los contratos.")
  const rows:ContractReview[]=data.reviews||[]
  setReviews(rows)
  return rows.length
 }
 async function openReviewPdf(review:ContractReview):Promise<string>{
  const win=window.open("","_blank")
  try{
   const access=await token()
   if(!access)throw Error("Tu sesión venció. Volvé a ingresar.")
   const res=await fetch("/api/powermarket/contract-reviews/pdf",{
    method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
    body:JSON.stringify({review_id:review.id}),
   })
   const data=await res.json().catch(()=>({}))
   if(!res.ok||!data.url)throw Error(data.error||"No se pudo abrir el PDF.")
   if(!win)throw Error("Permití ventanas emergentes para visualizar el PDF.")
   win.location.href=data.url
   await loadReviews().catch(()=>console.error("No se pudo actualizar la visualización del contrato"))
   return "PDF privado abierto en otra pestaña."
  }catch(err){win?.close();throw err}
 }
 async function approveOperation(review:ContractReview):Promise<string>{
  if(!current||!review.current||review.operation_approved)
    throw Error("Esta operación ya fue aprobada o el contrato no es vigente.")
  if(!window.confirm("¿Confirmás que PowerMarket aprobó esta operación y que corresponde continuar el contrato en VERLO? No modifica el contrato ni genera un cobro en VERLO."))return "No se registraron cambios."
  const access=await token()
  if(!access)throw Error("Tu sesión venció. Volvé a ingresar.")
  const res=await fetch("/api/powermarket/approve-operation",{
    method:"POST",
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
    body:JSON.stringify({review_id:review.id,acknowledged:true}),
    cache:"no-store",
  })
  const data=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(data.error||"No se pudo aprobar la operación.")
  trackPostHog("powermarket_operation_approved", {area:"powermarket",role:"partner"})
  await loadReviews().catch(()=>console.error("No se pudo actualizar el estado de la operación"))
  return data.notification_errors?.length
    ? "Operación aprobada. La notificación de alguna parte requiere reintento; pueden continuar desde Mi VERLO."
    : "Operación aprobada. Las partes pueden retomar desde Mi VERLO; se iniciaron las notificaciones por email y push."
 }
 async function loadQuotes():Promise<number>{
  if(!current)throw Error("Elegí una solicitud.")
  const access=await token()
  if(!access)throw Error("Tu sesión venció. Volvé a ingresar.")
  const res=await fetch("/api/powermarket/quotes?application_id="+encodeURIComponent(current.id),{headers:{Authorization:"Bearer "+access},cache:"no-store"})
  const data=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(data.error||"No se pudieron consultar las cotizaciones.")
  const rows:QuoteRow[]=data.quotes||[]
  setQuotes(rows)
  return rows.length
 }
 async function offerQuote(quote:QuoteRow){
  if(uiBusy||!current||quote.status!=="draft")return
  if(!window.confirm("¿Publicar esta cotización para que el inquilino pueda aceptarla?"))return
  await runUiAction("quote:"+quote.id,async()=>{
   const access=await token()
   if(!access)throw Error("Tu sesión venció. Volvé a ingresar.")
   const res=await fetch("/api/powermarket/quotes",{
    method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
    body:JSON.stringify({quote_id:quote.id,action:"offer"}),
   })
   const data=await res.json().catch(()=>({}))
   if(!res.ok){
    trackPostHog("powermarket_quote_offer_failed",{area:"powermarket",role:"partner"})
    throw Error(data.error||"No se pudo publicar la cotización.")
   }
   trackPostHog("powermarket_quote_offered",{area:"powermarket",role:"partner"})
   await loadQuotes().catch(()=>console.error("No se pudo refrescar la lista de cotizaciones"))
   return "Cotización publicada. Alejandro podrá revisarla en Mi VERLO."
  })
 }
 async function loadPolicies():Promise<number>{
  if(!current)throw Error("Elegí una solicitud.")
  const access=await token()
  if(!access)throw Error("Tu sesión venció. Volvé a ingresar.")
  const res=await fetch("/api/powermarket/policies?application_id="+encodeURIComponent(current.id),{headers:{Authorization:"Bearer "+access},cache:"no-store"})
  const data=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(data.error||"No se pudieron consultar las pólizas.")
  const rows:PolicyRow[]=data.policies||[]
  setPolicies(rows)
  return rows.length
 }
 async function advancePolicy(policy:PolicyRow){
  if(uiBusy)return
  const next=policy.status==="pending"?"final_review":policy.status==="final_review"?"payment_pending":null
  if(!next||!window.confirm("¿Avanzar el registro interno? Esto no confirma pago ni emisión de póliza."))return
  await runUiAction("policy:"+policy.id,async()=>{
   const access=await token()
   if(!access)throw Error("Tu sesión venció. Volvé a ingresar.")
   const res=await fetch("/api/powermarket/policies",{
    method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
    body:JSON.stringify({policy_id:policy.id,status:next}),
   })
   const data=await res.json().catch(()=>({}))
   if(!res.ok){
    trackPostHog("powermarket_policy_advance_failed",{area:"powermarket",role:"partner",next_state:next})
    throw Error(data.error||"No se pudo actualizar el registro.")
   }
   trackPostHog("powermarket_policy_advanced",{area:"powermarket",role:"partner",next_state:next})
   await loadPolicies().catch(()=>console.error("No se pudo refrescar la lista de pólizas"))
   return "Registro actualizado: "+(next==="final_review"?"Revisión final.":"Pago pendiente.")+" Esto no acredita pago ni emisión."
  })
 }
 async function confirmOperation(policy:PolicyRow){
  if(uiBusy||policy.status!=="payment_pending")return
  if(!window.confirm("¿Confirmás que PowerMarket ya recibió el pago de esta caución? Esta acción quedará registrada en VERLO. No emite la póliza ni cobra dinero."))return
  await runUiAction("confirm:"+policy.id,async()=>{
   const access=await token()
   if(!access)throw Error("Tu sesión venció. Volvé a ingresar.")
   const res=await fetch("/api/powermarket/confirm-operation",{
    method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
    body:JSON.stringify({policy_id:policy.id,action:"confirm_operation"}),
   })
   const data=await res.json().catch(()=>({}))
   if(!res.ok){
    trackPostHog("powermarket_operation_confirmation_failed",{area:"powermarket",role:"partner"})
    throw Error(data.error||"No se pudo confirmar la operación.")
   }
   trackPostHog("powermarket_operation_confirmed",{area:"powermarket",role:"partner"})
   await loadPolicies().catch(()=>console.error("No se pudo refrescar la lista de pólizas"))
   return "Pago confirmado por PowerMarket. La póliza aún no está emitida."
  })
 }
 async function uploadCertificate(policy:PolicyRow,file:File,insurerName:string,policyNumber:string){
  if(uiBusy||policy.status!=="payment_confirmed")return
  if(!window.confirm("¿Este PDF es el certificado oficial de emisión de la aseguradora? Se vinculará al contrato y no podrá reemplazarse desde este formulario."))return
  await runUiAction("certificate:"+policy.id,async()=>{
   const access=await token()
   if(!access)throw Error("Tu sesión venció. Volvé a ingresar.")
   const form=new FormData()
   form.set("policy_id",policy.id)
   form.set("insurer_name",insurerName)
   form.set("policy_number",policyNumber)
   form.set("certificate",file)
   const res=await fetch("/api/powermarket/policy-certificate",{
    method:"POST",headers:{Authorization:"Bearer "+access},body:form,
   })
   const data=await res.json().catch(()=>({}))
   if(!res.ok)throw Error(data.error||"No se pudo registrar el certificado.")
   trackPostHog("powermarket_certificate_registered",{area:"powermarket",role:"partner"})
   await loadPolicies().catch(()=>console.error("No se pudo refrescar la lista de pólizas"))
   return "Póliza emitida registrada. Certificado vinculado al contrato."
  })
 }
 async function documents():Promise<number>{
  if(!current)throw Error("Elegí una solicitud.")
  const access=await token()
  if(!access)throw Error("Tu sesión venció. Volvé a ingresar.")
  const res=await fetch("/api/powermarket/partner-documents?application_id="+encodeURIComponent(current.id),{headers:{Authorization:"Bearer "+access},cache:"no-store"})
  const data=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(data.error||"No se pudieron consultar los comprobantes.")
  const rows:DocumentRow[]=data.documents||[]
  setDocs(rows)
  return rows.length
 }
 async function openDoc(id:string):Promise<string>{
  if(!current)throw Error("Elegí una solicitud.")
  const applicationId=current.id
  const win=window.open("","_blank")
  try{
   const access=await token()
   if(!access)throw Error("Tu sesión venció. Volvé a ingresar.")
   const res=await fetch("/api/powermarket/partner-documents",{
    method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
    body:JSON.stringify({application_id:applicationId,document_id:id}),
   })
   const data=await res.json().catch(()=>({}))
   if(!res.ok||!data.url)throw Error(data.error||"No se pudo abrir el comprobante.")
   if(!win)throw Error("Permití ventanas emergentes para abrir el comprobante.")
   win.location.href=data.url
   return "Comprobante abierto en otra pestaña."
  }catch(err){win?.close();throw err}
 }
 const control:React.CSSProperties={background:"#fff",color:"#050002",border:"1px solid #ddd5d7",borderRadius:12,padding:"11px 13px",width:"100%",fontSize:14}
 const cell:React.CSSProperties={padding:"14px 12px",borderBottom:"1px solid #eee6e8",verticalAlign:"middle",fontSize:13,textAlign:"left"}
 return <main style={{background:"#f2ebec",minHeight:"100vh",padding:"26px 20px 80px",color:"#050002",fontFamily:"Inter,system-ui,sans-serif",fontSize:14}}>
 <div style={{maxWidth:1180,margin:"0 auto"}}>
  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,background:"#f2ebec",borderBottom:"1px solid #dfd2d6",padding:"0 0 20px",position:"relative",top:"auto",backdropFilter:"none"}}>
   <div><VerloBrand width={42}/><div style={{fontSize:14,fontWeight:750,marginTop:11}}>PowerMarket · Gestión de cauciones</div></div>
   {logged&&<PowerMarketButton label="Cerrar sesión" icon="x" compact disabled={uiBusy} onClick={async()=>{await supabase.auth.signOut();setLogged(false);setItems([]);setSelected(null);setActionFeedback(null)}}/>}
  </div>
  {error&&<p role="alert" style={{background:"#fff",border:"1px solid #c37986",borderRadius:10,padding:12,color:"#892b40"}}>{error}</p>}
  {notice&&<p role="status" style={{background:"#fff",borderRadius:10,padding:12}}>{notice}</p>}
  {actionFeedback&&<div className={[actionStyles.toast,actionFeedback.kind==="error"?actionStyles.toastError:actionStyles.toastSuccess].join(" ")} role={actionFeedback.kind==="error"?"alert":"status"} aria-live={actionFeedback.kind==="error"?"assertive":"polite"}>
   <span className={actionStyles.toastIcon} aria-hidden="true">{actionFeedback.kind==="success"?"✓":"!"}</span>
   <span>{actionFeedback.message}</span>
   <button type="button" className={actionStyles.toastClose} onClick={()=>setActionFeedback(null)} aria-label="Cerrar aviso">×</button>
  </div>}
  {loading?<p style={{marginTop:28}}>Cargando…</p>:!logged?
   <form onSubmit={e=>{e.preventDefault();void requestVerloAccess()}} style={{background:"#fff",maxWidth:420,padding:28,borderRadius:20,marginTop:32,display:"grid",gap:15}}>
    <h1 style={{fontSize:24,lineHeight:1.2,margin:0}}>Acceso privado</h1>
    <label>Email<input type="email" style={{...control,display:"block",marginTop:6}} required value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <PowerMarketButton label="Enviar acceso desde VERLO" detail="Recibir enlace por email" icon="arrow" loading={busy} busyLabel="Enviando acceso..." disabled={uiBusy} onClick={()=>void requestVerloAccess()}/>

    <small>Recibirás un enlace personal desde VERLO. No se necesita contraseña.</small>
   </form>:
   <div style={{paddingTop:28}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",flexWrap:"wrap",gap:8,marginBottom:18}}>
     <h1 style={{fontSize:27,lineHeight:1.2,margin:0}}>Solicitudes de caución</h1><span style={{color:"#66565b"}}>{items.length} registros · últimas 100 solicitudes</span>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:12,marginBottom:20}}>
     {[[counts.new,"Nuevas"],[counts.review,"En evaluación"],[counts.approved,"Precalificadas"]].map(([count,label])=><div key={label} style={{background:"#fff",border:"1px solid #e7dde0",borderRadius:16,padding:18}}><div style={{fontSize:29,fontWeight:800}}>{count}</div><div style={{color:"#66565b"}}>{label}</div></div>)}
    </div>
    <div style={{background:"#fff",border:"1px solid #e7dde0",borderRadius:18,overflow:"hidden"}}>
     <div style={{padding:16,display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}>
      <input aria-label="Buscar interesado" placeholder="Buscar nombre, email o teléfono" value={search} onChange={e=>setSearch(e.target.value)} style={{...control,maxWidth:340}}/>
      <select aria-label="Filtrar estado" value={filter} onChange={e=>setFilter(e.target.value)} style={{...control,maxWidth:230}}><option value="all">Todos los estados</option>{Object.entries(labels).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select>
      <PowerMarketButton label="Actualizar" icon="refresh" compact style={{marginLeft:"auto"}} loading={pendingAction==="refresh"} busyLabel="Actualizando..." disabled={uiBusy} onClick={()=>void runUiAction("refresh",async()=>{await refresh();return "Listado actualizado con los últimos estados."})}/>
     </div>
     <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:760}}>
      <thead><tr style={{background:"#f8f4f5"}}>{["Interesado","Alquiler + expensas","Ingresos","Estado","Fecha",""].map(t=><th key={t} style={{...cell,fontWeight:750}}>{t}</th>)}</tr></thead>
      <tbody>{visible.map(item=><tr key={item.id}>
       <td style={cell}><strong>{item.tenant?.full_name||"Sin nombre"}</strong><div style={{color:"#66565b",fontSize:12}}>{item.tenant?.email||"Sin email"}</div></td>
       <td style={cell}>{money(Number(item.requested_rent_ars)+Number(item.estimated_expenses_ars))}</td><td style={cell}>{money(item.monthly_income_ars)}</td>
       <td style={cell}>{labels[item.status]||item.status}</td><td style={cell}>{new Date(item.created_at).toLocaleDateString("es-AR")}</td>
       <td style={cell}><PowerMarketButton label="Ver ficha" icon="file" compact disabled={uiBusy} onClick={()=>select(item)}/></td>
      </tr>)}</tbody>
     </table>{visible.length===0&&<p style={{padding:"12px 20px",color:"#66565b"}}>No hay solicitudes para mostrar.</p>}</div>
    </div>
    {current&&<section id="powermarket-ficha" style={{background:"#fff",marginTop:18,padding:"22px",borderRadius:18,border:"1px solid #e7dde0"}}>
     <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><h2 style={{fontSize:21,margin:0}}>Ficha · {current.tenant?.full_name||"Interesado"}</h2><PowerMarketButton label="Cerrar ficha" icon="x" compact disabled={uiBusy} onClick={()=>{setSelected(null);setActionFeedback(null)}}/></div>
     <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:18,marginTop:20}}>
      <div><strong>Identificación del solicitante</strong><p>Nombre y apellido: {([current.tenant?.first_name,current.tenant?.last_name].filter(Boolean).join(" ") || current.tenant?.full_name || "No informado")}<br/>DNI: {current.tenant?.dni || "No informado"}</p><p style={{fontSize:12,color:"#66565b"}}>DNI declarado o registrado; no implica validación biométrica.</p><strong>Contacto</strong><p>Email: {current.tenant?.email||"No informado"}<br/>Teléfono: {current.tenant?.phone||"No informado"}</p><p>Estado: {labels[current.status]||current.status}</p></div>
      <div><strong>Solicitud</strong><p>Alquiler: {money(current.requested_rent_ars)}<br/>Expensas: {money(current.estimated_expenses_ars)}<br/>Plazo: {current.duration_months} meses</p></div>
      <div><strong>Ingresos</strong><p>Declarados: {money(current.monthly_income_ars)}<br/>Tipo: {employmentLabels[current.employment_type]||current.employment_type}<br/>Co-inquilino: {current.has_co_tenant?money(current.co_tenant_income_ars):"No"}</p></div>
     </div>
     <div style={{borderTop:"1px solid #eee6e8",paddingTop:17,marginTop:8}}>
      <div style={{border:"1px solid #e7dde0",borderRadius:14,padding:15,marginBottom:16}}>
       <strong>Registros de póliza</strong>
       <p style={{fontSize:12,color:"#66565b"}}>Estados internos. No acreditan cobro ni emisión por la aseguradora.</p>
       <PowerMarketButton label="Consultar registros" icon="file" compact busyLabel="Consultando..." loading={pendingAction==="policies"} disabled={uiBusy} onClick={()=>void runUiAction("policies",async()=>{const total=await loadPolicies();return total?total+" registro(s) de póliza cargado(s).":"Todavía no hay registros de póliza."})}/>
       {policies!==null&&(policies.length===0?<p>Todavía no hay registros de póliza.</p>:policies.map(p=><div key={p.id} style={{borderTop:"1px solid #eee6e8",marginTop:10,paddingTop:10}}>
        <strong>{p.status==="pending"?"Pendiente":p.status==="final_review"?"Revisión final":p.status==="payment_pending"?"Pago pendiente":p.status==="payment_confirmed"?"Pago confirmado por PowerMarket":p.status}</strong>
        <p style={{fontSize:12}}>Contrato: {p.lead_contract_id}</p>
        {(p.status==="pending"||p.status==="final_review")&&<PowerMarketButton label="Avanzar al siguiente estado" icon="arrow" compact loading={pendingAction==="policy:"+p.id} busyLabel="Actualizando..." disabled={uiBusy} onClick={()=>void advancePolicy(p)}/>}
        {p.status==="payment_pending"&&<div style={{marginTop:10}}><p>PowerMarket cobra directamente al cliente. Confirmá solo cuando el pago esté acreditado.</p><PowerMarketButton label="Confirmar operación" icon="shield" compact loading={pendingAction==="confirm:"+p.id} busyLabel="Confirmando..." disabled={uiBusy} onClick={()=>void confirmOperation(p)}/></div>}
         {p.status==="payment_confirmed"&&<div style={{display:"grid",gap:9,marginTop:12,maxWidth:480}}>
          <strong>Pago confirmado. Falta registrar el certificado oficial de emisión de la aseguradora.</strong>
          <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const file=f.get("certificate");if(file instanceof File)void uploadCertificate(p,file,String(f.get("insurer_name")||""),String(f.get("policy_number")||""))}} style={{display:"grid",gap:8}}>
           <label>Aseguradora<input name="insurer_name" required maxLength={180} style={control}/></label>
           <label>Número de póliza<input name="policy_number" required maxLength={100} style={control}/></label>
           <label>Certificado oficial en PDF<input name="certificate" type="file" accept="application/pdf" required style={control}/></label>
           <PowerMarketButton type="submit" label="Registrar póliza emitida y vincular al contrato" icon="shield" compact loading={pendingAction==="certificate:"+p.id} busyLabel="Registrando póliza..." disabled={uiBusy}/>
          </form>
         </div>}
         {p.status==="issued"&&<p style={{color:"#226344",fontWeight:700}}>Póliza emitida y certificado archivado como anexo del contrato. Aseguradora: {p.insurer_name} · Póliza Nº {p.policy_number}</p>}
       </div>))}
      </div>
      <strong>Cotizaciones de caución</strong>
      <p style={{color:"#66565b",fontSize:12}}>La cotización publicada aparece en Mi VERLO del inquilino.</p>
      <PowerMarketButton label="Consultar cotizaciones" icon="file" compact busyLabel="Consultando..." loading={pendingAction==="quotes"} disabled={uiBusy} onClick={()=>void runUiAction("quotes",async()=>{const total=await loadQuotes();return total?total+" cotización(es) cargada(s).":"No hay cotizaciones registradas."})}/>
      {quotes!==null&&(quotes.length===0?<p>No hay cotizaciones registradas.</p>:quotes.map(q=><div key={q.id} style={{padding:"12px 0",borderBottom:"1px solid #eee6e8"}}>
       <strong>{q.status}</strong><p>Prima: {money(q.premium_ars)} · Cobertura: {money(q.coverage_total_ars)}</p>
       {q.valid_until&&<p>Vence: {new Date(q.valid_until).toLocaleDateString("es-AR")}</p>}
       {q.status==="draft"&&<PowerMarketButton label="Publicar oferta" icon="arrow" compact loading={pendingAction==="quote:"+q.id} busyLabel="Publicando..." disabled={uiBusy} onClick={()=>void offerQuote(q)}/>}
      </div>))}
     </div>
     <div style={{borderTop:"1px solid #eee6e8",paddingTop:17,marginTop:8}}>
      <div style={{margin:"18px 0",padding:16,border:"1px solid #e7dde0",borderRadius:14}}>
       <strong>Contrato de alquiler asociado</strong>
       <p style={{color:"#66565b",fontSize:12}}>Etapa 2: cuando las partes generen su contrato, PowerMarket lo puede consultar aquí. Para habilitar la firma, PowerMarket debe confirmar el cobro de la caución desde «Confirmar operación»; no aprueba ni modifica cláusulas.</p>
       <PowerMarketButton label="Consultar contratos" icon="file" compact loading={pendingAction==="reviews"} busyLabel="Consultando..." disabled={uiBusy} onClick={()=>void runUiAction("reviews",async()=>{const total=await loadReviews();return total?total+" contrato(s) disponible(s).":"Todavía no hay contrato asociado."})}/>
       {reviews!==null&&(reviews.length===0?<p>Todavía no existe un contrato generado para esta solicitud.</p>:reviews.map(r=><div key={r.id} style={{borderTop:"1px solid #e7dde0",marginTop:14,paddingTop:12}}>
         <strong>Contrato · versión {r.version}</strong>
         <p style={{fontSize:12,color:"#66565b"}}>Versión disponible para consulta</p>
         {r.partner_note&&<p>Observación: {r.partner_note}</p>}
         <PowerMarketButton label="Abrir PDF privado" icon="file" compact style={{marginBottom:10}} loading={pendingAction==="pdf:"+r.id} busyLabel="Abriendo..." disabled={uiBusy} onClick={()=>void runUiAction("pdf:"+r.id,()=>openReviewPdf(r))}/>
         {r.operation_approved?<p style={{fontWeight:750,color:"#226344"}}>Operación aprobada. Las partes pueden retomar su contrato desde Mi VERLO.</p>
          :r.current&&r.viewed_by_operator&&["prequalified","alternative_offered"].includes(current.status)&&
          <PowerMarketButton label="APROBAR OPERACIÓN" icon="shield" compact style={{marginBottom:10}}
            loading={pendingAction==="approve:"+r.id} busyLabel="Aprobando operación..." disabled={uiBusy}
            onClick={()=>void runUiAction("approve:"+r.id,()=>approveOperation(r))}/>}
         {r.current&&!r.viewed_by_operator&&!r.operation_approved&&<p style={{fontSize:12,color:"#66565b"}}>Abrí el PDF para habilitar «Aprobar operación».</p>}
         {!r.current&&<p style={{fontWeight:750}}>Esta versión fue reemplazada. Consultá la vigente desde VERLO.</p>}
       </div>))}
      </div><PowerMarketButton label="Consultar comprobantes" icon="file" compact loading={pendingAction==="docs"} busyLabel="Consultando..." disabled={uiBusy} onClick={()=>void runUiAction("docs",async()=>{const total=await documents();return total?total+" comprobante(s) cargado(s).":"No hay comprobantes cargados."})}/>
      {docs&&<div style={{marginTop:12}}>{docs.length===0?"No hay comprobantes cargados.":docs.map(doc=><div key={doc.id} style={{marginBottom:9}}><PowerMarketButton label={"Abrir "+(doc.original_filename||doc.kind)} icon="file" compact loading={pendingAction==="doc:"+doc.id} busyLabel="Abriendo..." disabled={uiBusy} onClick={()=>void runUiAction("doc:"+doc.id,()=>openDoc(doc.id))}/></div>)}</div>}
     </div>
     <div style={{borderTop:"1px solid #eee6e8",paddingTop:18,marginTop:18}}>
      <h3 style={{fontSize:17,margin:"0 0 10px"}}>Decisión de PowerMarket</h3>
      <p className={actionStyles.currentStatus} role="status">Estado actual: <strong>{labels[current.status]||current.status}</strong> <span aria-hidden="true">✓</span></p>
      <p style={{fontSize:13,color:"#66565b",margin:"4px 0 15px"}}>La decisión seleccionada queda marcada. Una nueva decisión se registra en VERLO y actualiza Mi VERLO del inquilino.</p>
      <label style={{display:"block",maxWidth:380}}>Límite precalificado, alquiler + expensas (ARS)<input type="number" min="0" style={{...control,display:"block",marginTop:7}} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      <label style={{display:"block",marginTop:12}}>Observaciones<textarea value={note} onChange={e=>setNote(e.target.value)} style={{...control,display:"block",marginTop:7,minHeight:75}}/></label>
      <div className={actionStyles.decisionGrid} role="group" aria-label="Decisión de PowerMarket">
       {actions.map(([status,label,detail,icon])=><PowerMarketButton
        key={status} label={label} detail={current.status===status?"Estado actual · ya guardado":detail}
        icon={icon} full selected={current.status===status}
        danger={status==="not_eligible"}
        loading={pendingAction==="decision:"+status} busyLabel="Guardando decisión..."
        disabled={uiBusy} onClick={()=>void decide(status)}
       />)}
      </div>
     </div>
    </section>}
   </div>}
 </div></main>
}