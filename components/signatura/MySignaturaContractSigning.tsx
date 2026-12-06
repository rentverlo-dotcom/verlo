"use client"
import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase/client"
import styles from "@/components/guarantors/GuarantorControls.module.css"

type Status={id:string;status:string;role?:string;reason?:string|null;signingUrl?:string;signedByYou?:boolean}
type Contract={id:string}
async function requestContract(id:string,method:"GET"|"POST"="GET"){
  const {data}=await supabase.auth.getSession()
  if(!data.session)throw new Error("Iniciá sesión en Mi VERLO")
  const result=await fetch(method==="GET"?"/api/signatura/contract-signing?contractId="+encodeURIComponent(id):"/api/signatura/contract-signing",{
    method,headers:{Authorization:`Bearer ${data.session.access_token}`,...(method==="POST"?{"Content-Type":"application/json"}:{})},
    ...(method==="POST"?{body:JSON.stringify({contractId:id,acknowledged:true})}:{}),
    cache:"no-store",
  })
  const body=await result.json().catch(()=>({}))
  if(!result.ok)throw new Error(body.error||"No se pudo consultar la firma")
  return body
}
export default function MySignaturaContractSigning({contracts,canPrepare=true,variant="default"}:{
  contracts:Contract[],canPrepare?:boolean,variant?:"default"|"guarantor"
}){
  const [items,setItems]=useState<Status[]>([])
  const [busy,setBusy]=useState("")
  const [error,setError]=useState("")
  const signingWindows=useRef<Record<string,Window|null>>({})
  const ids=Array.from(new Set(contracts.map(c=>c.id))).slice(0,30)
  useEffect(()=>{
    let live=true
    if(!ids.length)return
    void Promise.all(ids.map(async id=>{
      try{return {id,...(await requestContract(id))} as Status}
      catch{return {id,status:"unavailable"} as Status}
    })).then(results=>{if(live)setItems(results.filter(r=>r.status!=="unavailable"))})
    return ()=>{live=false}
  },[ids.join(",")])
  // The provider may complete a signer without navigating back. Keep Mi VERLO
  // current via authenticated, read-only webhook status polling. No second
  // document is created and completed signers never need to sign again.
  useEffect(()=>{
    if(!items.some(item=>item.status==="pending"&&!item.signedByYou))return
    let cancelled=false
    const timer=window.setInterval(()=>{
      // Poll even if Signatura occupies another tab: complete and close it.
      const pending=items.filter(item=>item.status==="pending"&&!item.signedByYou)
      void Promise.all(pending.map(async item=>{
        try{return {id:item.id,...await requestContract(item.id)} as Status}
        catch{return null}
      })).then(updated=>{
        if(cancelled)return
        setItems(current=>current.map(item=>updated.find(value=>value?.id===item.id)||item))
      })
    },5000)
    return ()=>{cancelled=true;window.clearInterval(timer)}
  },[items])
  // Signed completion is confirmed by VERLO's authenticated backend from a
  // verified provider webhook. When the provider does not honor complete_url,
  // close the browser-opened Signatura tab and focus Mi VERLO when supported.
  useEffect(()=>{
    for(const item of items){
      if(!item.signedByYou && item.status!=="completed")continue
      const popup=signingWindows.current[item.id]
      if(!popup)continue
      try{
        if(!popup.closed)popup.close()
        window.focus()
      }catch{
        // Browser may disallow closing or focusing; Mi VERLO remains available.
      }
      delete signingWindows.current[item.id]
    }
  },[items])
  function launchSigning(id:string,url:string){
    // Only the exact URL already verified by the server may be opened.
    let popup:Window|null=null
    try{
      popup=window.open("about:blank","_blank")
      if(popup){
        popup.opener=null
        popup.location.replace(url)
        signingWindows.current[id]=popup
      }
    }catch{
      popup=null
    }
    if(!popup)setError("Tu navegador bloqueó la pestaña de firma. Permití las ventanas emergentes de VERLO e intentá nuevamente.")
  }
  async function prepare(id:string){
    setBusy(id);setError("")
    try{
      await requestContract(id,"POST")
      const next=await requestContract(id)
      setItems(old=>old.map(item=>item.id===id?{id,...next}:item))
    }catch(e){setError(e instanceof Error?e.message:"No se pudo preparar la firma")}
    finally{setBusy("")}
  }
  async function reconcile(id:string){
    setBusy(id);setError("")
    try{
      const {data}=await supabase.auth.getSession()
      if(!data.session)throw new Error("Iniciá sesión en Mi VERLO")
      const response=await fetch("/api/signatura/contract-reconcile",{
        method:"POST",cache:"no-store",
        headers:{"Content-Type":"application/json",Authorization:`Bearer ${data.session.access_token}`},
        body:JSON.stringify({contractId:id}),
      })
      const body=await response.json().catch(()=>({}))
      if(!response.ok)throw new Error(body.error||"No se pudo comprobar la firma")
      const next=await requestContract(id)
      setItems(old=>old.map(item=>item.id===id?{id,...next}:item))
      if(body.status==="pending")setError("Todavía faltan firmas, validaciones o confirmaciones del proveedor.")
    }catch(e){setError(e instanceof Error?e.message:"No se pudo actualizar")}
    finally{setBusy("")}
  }
  async function download(id:string,kind:"document"|"pdf-certificate"|"zipfile"="document"){
    const popup=window.open("","_blank")
    try{
      const {data}=await supabase.auth.getSession()
      if(!data.session)throw new Error("Iniciá sesión")
      const response=await fetch("/api/signatura/contract-signed?contractId="+encodeURIComponent(id)+"&kind="+encodeURIComponent(kind),{
        headers:{Authorization:`Bearer ${data.session.access_token}`},cache:"no-store",
      })
      const body=await response.json().catch(()=>({}))
      if(!response.ok||!body.url)throw new Error(body.error||"El contrato no está disponible")
      if(popup)popup.location.href=body.url
      else setError("Permití ventanas emergentes para descargar el PDF firmado")
    }catch(e){
      popup?.close()
      setError(e instanceof Error?e.message:"No se pudo descargar")
    }
  }
  const blockedReasons: Record<string,string> = {
    both_parties_not_agreed:"Falta aceptar el contrato por ambas partes.",
    match_not_eligible:"Falta completar las decisiones posteriores a la visita.",
    rental_payment_link_unavailable:"Estamos verificando los datos de tu alquiler.",
    verlo_payment_not_verified:"Falta confirmar el pago del servicio VERLO.",
    caucion_payment_not_confirmed:"Estamos esperando la confirmación del pago de tu garantía de alquiler.",
    guarantor_acceptance_pending:"Falta la aceptación del garante.",
    guarantor_owner_review_pending:"Falta la aprobación de la documentación del garante.",
    guarantor_signature_flow_pending:"Estamos preparando el contrato para que también pueda firmarlo tu garante.",
    signatura_creation_disabled:"La firma contractual todavía no está habilitada. El pago y las aceptaciones permanecen registrados.",
    signatura_three_party_certification_pending:"Falta certificar el mapeo de identidades y la cláusula del garante antes de enviar las tres invitaciones. No tenés que volver a pagar.",
    caucion_expired:"La precalificación de caución venció.",
    ambiguous_caucion:"Estamos revisando tu solicitud de garantía.",
  }
  if(!items.length)return null
  if(variant==="guarantor"){
    // The guarantor should focus on presenting evidence until a contract can
    // actually be reviewed or signed. Never show a disabled signing CTA.
    const actionable=items.filter(item=>item.signingUrl||
      ["ready","pending","completed","manual_review_required"].includes(item.status))
    if(!actionable.length)return null
    return <section className={styles.panel} aria-label="Firma del contrato">
      <span className={styles.kicker}>ETAPA FINAL</span>
      <h2 className={styles.panelTitle}>Revisar y firmar el contrato</h2>
      <p className={styles.para}>La firma es una etapa distinta de presentar la documentación. Vas a validar tu identidad y aceptar el contrato definitivo cuando esté disponible.</p>
      {actionable.map(item=><div key={item.id} className={styles.step}>
        {item.status==="completed"?<>
          <p className={styles.notice+" "+styles.noticeGood}>El contrato ya está firmado.</p>
          <button className={styles.primary} type="button" onClick={()=>void download(item.id)}>DESCARGAR CONTRATO FIRMADO</button>
          <div className={styles.actionRow}>
            <button className={styles.secondary} type="button" onClick={()=>void download(item.id,"pdf-certificate")}>DESCARGAR CERTIFICADO</button>
            <button className={styles.secondary} type="button" onClick={()=>void download(item.id,"zipfile")}>DESCARGAR EVIDENCIAS</button>
          </div>
        </>:item.signedByYou?<>
          <p className={styles.notice+" "+styles.noticeGood}>Tu firma quedó registrada. Podés regresar a Mi VERLO mientras firman las demás partes.</p>
          <button className={styles.secondary} type="button" disabled={busy===item.id} onClick={()=>void reconcile(item.id)}>
            {busy===item.id?"COMPROBANDO…":"ACTUALIZAR ESTADO"}
          </button>
        </>:item.signingUrl?<>
          <p className={styles.notice}>Tu contrato está disponible. Leé el documento completo antes de firmarlo.</p>
          <button className={styles.primary} type="button" onClick={()=>launchSigning(item.id,item.signingUrl!)}>REVISAR Y FIRMAR CONTRATO</button>
        </>:item.status==="pending"?<>
          <p className={styles.para}>La firma del contrato está en curso. Podés comprobar si todas las partes terminaron.</p>
          <button className={styles.secondary} type="button" disabled={busy===item.id}
            onClick={()=>void reconcile(item.id)}>{busy===item.id?"COMPROBANDO…":"COMPROBAR FIRMAS"}</button>
        </>:item.status==="manual_review_required"?
          <p className={styles.notice}>Estamos verificando el resultado de la firma. No necesitás repetirla.</p>:
          <p className={styles.para}>VERLO te avisará cuando el contrato esté listo para tu firma.</p>}
      </div>)}
      {error&&<p className={styles.feedbackError} role="alert">{error}</p>}
    </section>
  }
  return <section style={{padding:20,border:"1px solid #e8dfe1",borderRadius:16,background:"white",margin:"18px 0",color:"#050002"}}>
    <h2>Firmas de contratos · Signatura</h2>
    <div style={{background:"#f2ebec",border:"1px solid #e8dfe1",borderRadius:14,padding:"14px 16px",lineHeight:1.6}}>
      <strong>¿Por qué no se dibuja una firma?</strong>
      <p style={{margin:"8px 0"}}>Una firma tiene que demostrar que esa persona aceptó este contrato y no otro. El dibujo de una firma es una imagen que puede copiarse y pegarse en otro documento. Además, no registra la presión ni el trazo como una firma manuscrita en papel.</p>
      <p style={{margin:0}}>Por eso, en Signatura cada firmante valida su identidad y confirma su consentimiento sobre el documento exacto. El proceso genera evidencias técnicas y un certificado de firma electrónica para verificar la operación, sin necesitar una imagen de la firma.</p>
    </div>
    <p>La validación de identidad y la firma se realizan en Signatura, en otra pestaña. Esta página de Mi VERLO permanece abierta y detecta tu firma. Al terminar en Signatura, cerrá esa pestaña y volvé a Mi VERLO.</p>
    {items.map(item=><div key={item.id} style={{margin:"12px 0",padding:"12px 0",borderTop:"1px solid #eee"}}>
      <p>Tu contrato: {item.status==="completed"?"firmado":item.status==="ready"?"listo para preparar":item.status==="pending"?"pendiente de firmas":item.status==="blocked"?"pendiente de requisitos":"requiere revisión"}</p>
      {item.status==="blocked"&&<p role="status">{blockedReasons[item.reason||""]||"Estamos verificando los requisitos de tu contrato antes de habilitar la firma."}</p>}
      {item.signedByYou&&<p role="status" style={{background:"#f2ebec",padding:"12px 16px",borderRadius:12}}>Tu firma quedó registrada. Las demás firmas siguen pendientes. No necesitás repetirla.</p>}
      {item.signingUrl&&!item.signedByYou&&<button type="button" onClick={()=>launchSigning(item.id,item.signingUrl!)}
        style={{display:"inline-block",background:"#f2a8a9",color:"#050002",padding:"12px 18px",borderRadius:22,cursor:"pointer"}}>Validar identidad y firmar</button>}
      {item.status==="pending"&&<button type="button" onClick={()=>void reconcile(item.id)} disabled={busy===item.id}
        style={{padding:"11px 18px",borderRadius:22,marginLeft:8}}>Actualizar firmas</button>}
      {item.status==="completed"&&<button type="button" onClick={()=>void download(item.id)}
        style={{padding:"11px 18px",borderRadius:22}}>Descargar contrato firmado</button>}
      {item.status==="completed"&&<button type="button" onClick={()=>void download(item.id,"pdf-certificate")}
        style={{padding:"11px 18px",borderRadius:22}}>Descargar certificado de auditoría</button>}
      {item.status==="completed"&&<button type="button" onClick={()=>void download(item.id,"zipfile")}
        style={{padding:"11px 18px",borderRadius:22}}>Descargar evidencias de firma</button>}
      {canPrepare&&item.status==="ready"&&<button type="button" disabled={busy===item.id} onClick={()=>void prepare(item.id)}
        style={{background:"#f2a8a9",color:"#050002",padding:"12px 18px",borderRadius:22,cursor:"pointer"}}>
        {busy===item.id?"Preparando…":"Preparar firma"}
      </button>}
      {item.status==="manual_review_required"&&<p>Estamos revisando tu firma. No necesitás repetirla ni iniciar otra solicitud.</p>}
    </div>)}
    {error&&<p role="alert" style={{color:"#892b40"}}>{error}</p>}
  </section>
}
