"use client"

import { useEffect, useRef, useState } from "react"
import VerloBrand from "@/components/VerloBrand"
import { directContactCall, directContactStatus, type DirectStatus } from "@/lib/direct-contact/browser"
import styles from "./DirectClosingStart.module.css"

export default function DirectClosingStart({matchId}:{matchId:string}){
 const [status,setStatus]=useState<DirectStatus|null>(null)
 const [guarantee,setGuarantee]=useState<"personal"|"powermarket"|"">("")
 const [confirmed,setConfirmed]=useState(false)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState("")
 const pending=useRef(false)
 useEffect(()=>{
  let cancelled=false
  directContactStatus(matchId).then(result=>{if(!cancelled)setStatus(result)})
   .catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:"No pudimos cargar el cierre.")})
  return()=>{cancelled=true}
 },[matchId])
 const ready=Boolean(status?.own_consent&&status?.counterpart_consent&&status?.tenant_verified)
 const available=Boolean(status?.can_personal||status?.can_powermarket)
 async function start(){
  if(!ready||pending.current||!confirmed||!guarantee)return
  if(guarantee==="personal"&&!status?.can_personal||guarantee==="powermarket"&&!status?.can_powermarket)return
  pending.current=true;setBusy(true);setError("")
  try{
   const result=await directContactCall(matchId,"start",{agreed_to_start:true,guarantee_mode:guarantee})
   if(typeof result.url!=="string"||!/^\/cierre\/[a-f0-9]{64}$/.test(result.url))throw new Error("No pudimos abrir el cierre.")
   window.location.replace(result.url)
  }catch(e){setError(e instanceof Error?e.message:"Intentá nuevamente.");pending.current=false;setBusy(false)}
 }
 return <main className={styles.root}>
  <header className={styles.header}><VerloBrand href="/mi-verlo" width={38}/><a href="/mi-verlo" className={styles.back}>Volver a Mi VERLO</a></header>
  <section className={styles.panel} aria-label="Formalizar alquiler">
   <h1>Formalizá tu alquiler.</h1>
   <p>Elegí la garantía que acordaron para esta operación.</p>
   {!status&&!error&&<p role="status">Cargando tu alquiler…</p>}
   {status&&!ready&&<p role="status">El contacto todavía no está habilitado. Volvé a Mi VERLO para continuar.</p>}
   {status?.closing_started&&<p role="status">La formalización ya está iniciada. Encontrala en tus operaciones de Mi VERLO.</p>}
   {ready&&!status?.closing_started&&<form onSubmit={e=>{e.preventDefault();void start()}} className={styles.form}>
    <fieldset className={styles.options}><legend>Garantía acordada</legend>
     {status?.can_personal&&<label className={styles.option}><input name="guarantee" type="radio" value="personal" checked={guarantee==="personal"} onChange={()=>setGuarantee("personal")}/><span><strong>Garante personal</strong><small>Invitá al garante y revisá su documentación.</small></span></label>}
     {status?.can_powermarket&&<label className={styles.option}><input name="guarantee" type="radio" value="powermarket" checked={guarantee==="powermarket"} onChange={()=>setGuarantee("powermarket")}/><span><strong>Seguro de caución VERLO</strong><small>Continuá con la solicitud de caución de este alquiler.</small></span></label>}
     {!status?.can_powermarket&&<p className={styles.note}>Para usar caución, el inquilino debe tener una solicitud disponible para esta búsqueda en Mi VERLO.</p>}
     {!available&&<p role="status">Todavía no hay una garantía disponible para esta operación.</p>}
    </fieldset>
    {available&&<>
     <label className={styles.confirm}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Ya conversamos y queremos formalizar este alquiler.</label>
     <button type="submit" className={styles.cta} disabled={busy||!confirmed||!guarantee}>{busy?"Abriendo el cierre…":"Continuar al contrato"}</button>
    </>}
   </form>}
   {error&&<p role="alert" className={styles.error}>{error}</p>}
  </section>
 </main>
}
