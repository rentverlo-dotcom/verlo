"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase/client"
import { CONTACT_CONSENT_COPY } from "@/lib/direct-contact/flow"
import MySignaturaIdentityStatus from "@/components/signatura/MySignaturaIdentityStatus"
import { directContactStatus, type DirectStatus } from "@/lib/direct-contact/browser"
import styles from "./DirectContactActions.module.css"

type Action="status"|"consent"|"whatsapp"|"request"|"help"

export default function DirectContactActions({matchId,role,onTenantVerified}:{matchId:string;role:"owner"|"tenant";onTenantVerified?:(verified:boolean)=>void}) {
  const [status,setStatus]=useState<DirectStatus|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const [consent,setConsent]=useState(false)
  const [interacted,setInteracted]=useState(false)
  const [opened,setOpened]=useState(false)
  const [help,setHelp]=useState(false)
  const root=useRef<HTMLDivElement>(null)
  const actionPending=useRef(false)
  const refreshPending=useRef(false)
  const generation=useRef(0)
  const ready=Boolean(status?.own_consent&&status?.counterpart_consent&&status?.tenant_verified)

  const applyStatus=useCallback((next:DirectStatus)=>{
    setStatus(next)
    if(typeof next.tenant_verified==="boolean")onTenantVerified?.(next.tenant_verified)
  },[onTenantVerified])
  const refresh=useCallback(async()=>{
    if(actionPending.current||refreshPending.current||document.visibilityState==="hidden")return
    const revision=generation.current
    refreshPending.current=true
    try{
      const next=await directContactStatus(matchId)
      if(!actionPending.current&&generation.current===revision)applyStatus(next)
    }catch{/* The contact remains closed if a status check fails. */}
    finally{refreshPending.current=false}
  },[matchId,applyStatus])
  useEffect(()=>{
    // Check visible cards, rather than requesting every match on a long dashboard.
    const node=root.current
    if(!node)return
    const io=new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting)){io.disconnect();void refresh()}
    },{rootMargin:"100px"})
    io.observe(node)
    const onReturn=()=>{if(document.visibilityState==="visible"&&node.getBoundingClientRect().top<window.innerHeight+100&&node.getBoundingClientRect().bottom>0)void refresh()}
    window.addEventListener("focus",onReturn)
    document.addEventListener("visibilitychange",onReturn)
    return()=>{io.disconnect();window.removeEventListener("focus",onReturn);document.removeEventListener("visibilitychange",onReturn)}
  },[refresh])
  useEffect(()=>{
    // Poll only an actively requested contact awaiting the other party/identity.
    if(!status||ready||(!interacted&&!status.identity_requested))return
    const timer=window.setInterval(()=>void refresh(),8000)
    return()=>window.clearInterval(timer)
  },[status,ready,interacted,refresh])

  async function act(action:Action) {
    if(actionPending.current)return
    actionPending.current=true;generation.current++;setBusy(true);setError("")
    if(action==="request"||action==="consent")setInteracted(true)
    const tab=action==="request"||action==="whatsapp"?window.open("about:blank","_blank"):null
    if(tab)tab.opener=null
    try {
      const {data:{session}}=await supabase.auth.getSession()
      if(!session)throw new Error("Volvé a ingresar a Mi VERLO.")
      const call=async(a:Action)=> {
        const response=await fetch("/api/direct-contact",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({match_id:matchId,action:a,accepted:consent}),cache:"no-store"})
        const result=await response.json()
        if(!response.ok||!result.ok)throw new Error(result.error||"No pudimos completar la acción.")
        return result
      }
      let result=await call(action)
      if(action==="request"&&result.own_consent&&result.counterpart_consent&&result.tenant_verified) {
        applyStatus(result);result=await call("whatsapp");action="whatsapp"
      }
      if(action==="whatsapp"){
        if(typeof result.url!=="string"||!/^https:\/\/wa\.me\/549\d{10}$/.test(result.url))throw new Error("Contacto no disponible.")
        setOpened(true)
        if(tab)tab.location.replace(result.url)
        else window.location.assign(result.url)
      } else {
        tab?.close();applyStatus(result)
        if(action==="help")setHelp(true)
      }
    }catch(e){tab?.close();setError(e instanceof Error?e.message:"Intentá nuevamente.")}
    finally{actionPending.current=false;setBusy(false)}
  }

  const helpDone=help||Boolean(status?.help_requested)
  const contactLabel=role==="tenant"?"Contactar al propietario por WhatsApp":"Contactar al inquilino por WhatsApp"
  const identityRequested=Boolean(status?.identity_requested)
  const showConsent=status&&!status.own_consent&&interacted
  return <div ref={root} className={"ph-no-capture "+styles.actions}>
    {!ready&&<button type="button" className="mv-action" disabled={busy} onClick={()=>void act("request")}>{busy?"Un momento…":contactLabel}</button>}
    {status&&<>
      {showConsent&&<div className={styles.consent}>
        <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{CONTACT_CONSENT_COPY[role]}</label>
        <button type="button" className="mv-action" disabled={!consent||busy||!status.has_phone} onClick={()=>void act("consent")}>Autorizar contacto</button>
        {!status.has_phone&&<small>Contactá a soporte para actualizar tu número.</small>}
      </div>}
      {interacted&&status.own_consent&&!status.counterpart_consent&&<p>La otra parte aún debe autorizar el contacto. Te avisaremos cuando esté disponible.</p>}
      {!status.tenant_verified&&(role==="owner"?(status.own_consent||interacted)&&<p>El inquilino todavía debe validar su identidad. Te avisaremos cuando puedan conversar.</p>:
        status.own_consent&&status.counterpart_consent&&identityRequested?<MySignaturaIdentityStatus matchId={matchId} onVerified={()=>void refresh()}/>:
          interacted&&<p>Validá tu identidad cuando el contacto esté disponible.</p>)}
      {ready&&<>
        <p className={styles.verified}>✓ Identidad del inquilino validada. Ya pueden coordinar la visita por WhatsApp.</p>
        <button className="mv-action" type="button" disabled={busy} onClick={()=>void act("whatsapp")}>{contactLabel}</button>
        {(opened||status.whatsapp_opened_at)&&<p>Si ya acordaron alquilar, formalizá la operación.</p>}
        <a className="mv-action" href={"/cierre/iniciar?match="+encodeURIComponent(matchId)}>Formalizar alquiler</a>
      </>}
      {(ready||interacted||helpDone)&&<div className={styles.help}>
        <p>¿Necesitás ayuda para comunicarte?</p>
        <button type="button" className={styles.helpLink} disabled={busy||helpDone} onClick={()=>void act("help")}>{helpDone?"Ayuda solicitada ✓":"Pedir ayuda a VERLO"}</button>
      </div>}
    </>}
    {error&&<p role="alert" className={styles.error}>{error}</p>}
  </div>
}
