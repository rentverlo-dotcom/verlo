"use client"
import {useEffect,useState} from "react"
import {supabase} from "@/lib/supabase/client"
import {trackPostHog} from "@/lib/posthog-client"
import {initialQuoteEligible,initialQuoteState,initialQuoteMoney,type InitialQuote} from "@/lib/powermarket/initial-quote"
type Quote={id:string;premium_ars:number;coverage_total_ars:number;status:string;valid_until:string|null}
type Item=InitialQuote & {id:string;status:string;requested_rent_ars:number;estimated_expenses_ars:number;approved_max_total_ars:number|null;decision_expires_at:string|null;created_at:string}
const labels:Record<string,string>={submitted:"Solicitud recibida",under_review:"En evaluación",more_info_required:"Documentación pendiente",prequalified:"Precalificada",not_eligible:"No precalificada",alternative_offered:"Oferta de monto alternativo",expired:"Vencida",withdrawn:"Retirada"}
const money=(n:number)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:0}).format(n)
export default function MyCaucionStatus(){
 const [items,setItems]=useState<Item[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("")
 const [uploadMessage,setUploadMessage]=useState<Record<string,string>>({})
 const [quotes,setQuotes]=useState<Record<string,Quote|null>>({}),[busy,setBusy]=useState(false)
 useEffect(()=>{let active=true;(async()=>{const {data}=await supabase.auth.getSession();if(!data.session){if(active)setLoading(false);return}
 const res=await fetch("/api/powermarket/my-status",{headers:{Authorization:`Bearer ${data.session.access_token}`},cache:"no-store"})
 const body=await res.json().catch(()=>({}));if(!active)return;if(!res.ok)setError(body.error||"No disponible");else {
 const apps:Item[]=body.applications||[]
 setItems(apps)
 const found=await Promise.all(apps.map(async item=>{
  const response=await fetch(`/api/powermarket/my-quote?application_id=${encodeURIComponent(item.id)}`,{headers:{Authorization:`Bearer ${data.session!.access_token}`},cache:"no-store"})
  const result=await response.json().catch(()=>({}))
  return [item.id,response.ok?(result.quote||null):null] as const
 }))
 if(active)setQuotes(Object.fromEntries(found))
}setLoading(false)})();return()=>{active=false}},[])
 async function accept(item:Item,quote:Quote){
 if(busy||quote.status!=="offered")return
 if(!window.confirm("¿Aceptás esta cotización de caución? No implica pago ni emisión de póliza."))return
 setBusy(true);setError("")
 const {data}=await supabase.auth.getSession()
 const res=await fetch("/api/powermarket/my-quote",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:`Bearer ${data.session?.access_token||""}`},body:JSON.stringify({application_id:item.id,quote_id:quote.id,action:"accept"})}).catch(()=>null)
 const result=await res?.json().catch(()=>({}))
 if(res?.ok&&result?.quote){setQuotes(prev=>({...prev,[item.id]:{...quote,status:"accepted"}}));trackPostHog("caucion_quote_accepted",{area:"powermarket",role:"tenant"})}
 else {setError(result?.error||"No se pudo aceptar la cotización");trackPostHog("caucion_quote_accept_failed",{area:"powermarket",role:"tenant"})}
 setBusy(false)
 }
 async function respondInitial(item:Item,action:"accept"|"decline"){
  if(busy||initialQuoteState(item)!=="offered")return
  if(!window.confirm(action==="accept"?"¿Aceptás el precio estimado para continuar con la precalificación? No implica pago ni emisión.":"¿Rechazás este precio estimado?"))return
  setBusy(true);setError("")
  try{
   const {data}=await supabase.auth.getSession()
   const res=await fetch("/api/powermarket/my-status",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+(data.session?.access_token||"")},body:JSON.stringify({application_id:item.id,quote_id:item.initial_quote_id,action})})
   const body=await res.json().catch(()=>({}));if(!res.ok)throw Error(body.error||"No pudimos guardar tu respuesta.")
   setItems(prev=>prev.map(row=>row.id===item.id?{...row,...body.application}:row))
   trackPostHog("caucion_initial_quote_responded",{area:"powermarket",role:"tenant",decision:action})
  }catch(e){setError(e instanceof Error?e.message:"No pudimos guardar tu respuesta.")}
  finally{setBusy(false)}
 }
 async function uploadDocument(e:React.FormEvent<HTMLFormElement>,item:Item){
  e.preventDefault();if(busy)return
  const form=e.currentTarget,data=new FormData(form);data.set("application_id",item.id)
  setBusy(true);setUploadMessage(prev=>({...prev,[item.id]:"Subiendo comprobante..."}))
  try{
   const {data:session}=await supabase.auth.getSession()
   const res=await fetch("/api/powermarket/documents",{method:"POST",headers:{Authorization:"Bearer "+(session.session?.access_token||"")},body:data})
   const json=await res.json().catch(()=>({}));if(!res.ok)throw Error(json.error||"No se pudo guardar el comprobante.")
   form.reset();setUploadMessage(prev=>({...prev,[item.id]:"Comprobante guardado. Podés subir otro."}))
  }catch(e){setUploadMessage(prev=>({...prev,[item.id]:e instanceof Error?e.message:"No se pudo subir el archivo."}))}
  finally{setBusy(false)}
 }
 if(loading||(!items.length&&!error))return null
 return <section style={{background:"#fff",border:"1px solid rgba(5,0,2,.10)",borderRadius:22,padding:22,margin:"20px 0",color:"#050002"}}>
 <h2 style={{fontSize:24,margin:"0 0 12px"}}>Mi caución</h2>
 <p style={{fontSize:13,lineHeight:1.6,margin:"0 0 12px"}}>PowerMarket, broker de seguros asociado a VERLO, gestiona el seguimiento de tu solicitud con la compañía aseguradora. Te avisaremos cuando haya novedades. El pago de la caución se realiza por fuera de VERLO, con la entidad correspondiente.</p>
 {error&&<p role="alert">{error}</p>}{items.map(item=><div key={item.id} style={{padding:"12px 0",borderTop:"1px solid #eee6e8"}}>
 <strong>{labels[item.status]||item.status}</strong>
 <p style={{margin:"6px 0"}}>Importe solicitado: {money(Number(item.requested_rent_ars)+Number(item.estimated_expenses_ars))} mensuales (alquiler + expensas).</p>
 {item.approved_max_total_ars!=null&&<p style={{margin:"6px 0"}}>Límite de caución precalificado: {money(Number(item.approved_max_total_ars))}</p>}
 {item.decision_expires_at&&<p style={{margin:"6px 0"}}>Vigencia: {new Date(item.decision_expires_at).toLocaleDateString("es-AR")}</p>}
 {item.initial_quote_id&&<div style={{border:"1px solid #e7dde0",borderRadius:12,padding:14,marginTop:12}}>
  <strong>Cotización inicial de PowerMarket</strong>
  <p>Precio total estimado: {initialQuoteMoney(item.initial_quote_amount_ars)}</p>
  {item.initial_quote_valid_until&&<p>Válida hasta: {new Date(item.initial_quote_valid_until).toLocaleString("es-AR")}</p>}
  <p>El importe está sujeto a evaluación y comprobación de los datos. No es una aprobación de la caución ni requiere pagar ahora.</p>
  {initialQuoteState(item)==="offered"&&initialQuoteEligible(item.status)&&<div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" disabled={busy} onClick={()=>void respondInitial(item,"accept")} style={{background:"#f2a8a9",color:"#050002",border:0,borderRadius:999,padding:"11px 17px",fontWeight:800}}>Aceptar precio y avanzar</button><button type="button" disabled={busy} onClick={()=>void respondInitial(item,"decline")} style={{background:"#fff",color:"#050002",border:"1px solid #ddd",borderRadius:999,padding:"11px 17px",fontWeight:700}}>No aceptar</button></div>}
  {item.initial_quote_status==="accepted"&&<p style={{color:"#226344",fontWeight:700}}>Precio aceptado. Consultá el estado de la solicitud para conocer los próximos pasos.</p>}
  {item.initial_quote_status==="declined"&&<p>Precio rechazado. PowerMarket podrá enviarte otra propuesta.</p>}
  {initialQuoteState(item)==="expired"&&<p>La cotización venció. Esperá una nueva propuesta.</p>}
 </div>}
 {item.initial_quote_status==="accepted"&&["submitted","under_review","more_info_required","prequalified","alternative_offered"].includes(item.status)&&<form onSubmit={e=>void uploadDocument(e,item)} style={{display:"grid",gap:8,marginTop:12,padding:14,border:"1px solid #e7dde0",borderRadius:12}}>
  <strong>Comprobantes de ingresos</strong><small>Enviá los comprobantes para que PowerMarket complete la evaluación. No adjuntes DNI. PDF o imagen, hasta 3,8 MB.</small>
  <select name="kind" required><option value="salary_receipt">Recibo de sueldo</option><option value="billing_proof">Factura / comprobante monotributo</option><option value="co_tenant_income_proof">Ingresos del co-inquilino</option></select>
  <input name="file" type="file" accept=".pdf,image/jpeg,image/png,image/webp" required style={{maxWidth:"100%"}}/>
  <button type="submit" disabled={busy} style={{background:"#f2a8a9",color:"#050002",border:0,borderRadius:999,padding:"10px 14px",fontWeight:800}}>Enviar comprobante</button>{uploadMessage[item.id]&&<p role="status">{uploadMessage[item.id]}</p>}
 </form>}
 {quotes[item.id]&&<div style={{border:"1px solid #e7dde0",borderRadius:12,padding:14,marginTop:12}}>
  <strong>Oferta de caución: {quotes[item.id]!.status==="accepted"?"Aceptada":"Disponible"}</strong>
  <p>Prima: {money(Number(quotes[item.id]!.premium_ars))} · Cobertura: {money(Number(quotes[item.id]!.coverage_total_ars))}</p>
  {quotes[item.id]!.valid_until&&<p>Válida hasta: {new Date(quotes[item.id]!.valid_until!).toLocaleDateString("es-AR")}</p>}
  {quotes[item.id]!.status==="offered"&&<button type="button" disabled={busy} onClick={()=>void accept(item,quotes[item.id]!)} style={{background:"#050002",color:"#fff",border:0,borderRadius:999,padding:"11px 17px",fontWeight:700}}>Aceptar cotización</button>}
  {quotes[item.id]!.status==="accepted"&&<p>Oferta aceptada. Pago y emisión de póliza pendientes.</p>}
 </div>}
 </div>)}</section>
}
