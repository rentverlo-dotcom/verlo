"use client"

import { useState } from "react"
import { supabase } from "@/lib/supabase/client"
import { CONTACT_CONSENT_COPY } from "@/lib/direct-contact/flow"

type Status = {own_consent:boolean;counterpart_consent:boolean;tenant_verified:boolean;has_phone:boolean;closing_started:boolean;can_personal:boolean;can_powermarket:boolean}

export default function DirectContactActions({matchId,role}:{matchId:string;role:"owner"|"tenant"}) {
  const [status,setStatus]=useState<Status|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const [consent,setConsent]=useState(false)
  const [startConfirmed,setStartConfirmed]=useState(false)
  const [guarantee,setGuarantee]=useState<"personal"|"powermarket"|"">("")

  async function act(action:"status"|"consent"|"whatsapp"|"start") {
    if (busy) return
    setBusy(true);setError("")
    // The browser opens a tab synchronously on the gesture, not after fetch.
    const tab=action==="whatsapp"?window.open("about:blank","_blank"):null
    if(tab) tab.opener=null
    try {
      const {data:{session}}=await supabase.auth.getSession()
      if(!session) throw new Error("Volvé a ingresar a Mi VERLO.")
      const response=await fetch("/api/direct-contact",{
        method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},
        body:JSON.stringify({match_id:matchId,action,accepted:consent,agreed_to_start:startConfirmed,guarantee_mode:guarantee}),
        cache:"no-store",
      })
      const result=await response.json()
      if(!response.ok || !result.ok) throw new Error(result.error||"No pudimos completar la acción.")
      if(action==="whatsapp"){
        if(typeof result.url!=="string"||!/^https:\/\/wa\.me\/549\d{10}$/.test(result.url)) throw new Error("Contacto no disponible.")
        if(tab) tab.location.replace(result.url)
        else window.location.assign(result.url)
      } else if(action==="start"){
        if(typeof result.url!=="string"||!/^\/cierre\/[a-f0-9]+$/.test(result.url)) throw new Error("Cierre no disponible.")
        window.location.assign(result.url)
      } else setStatus(result)
    }catch(e){tab?.close();setError(e instanceof Error?e.message:"Intentá nuevamente.")}
    finally{setBusy(false)}
  }
  const ready=status?.own_consent&&status?.counterpart_consent&&status?.tenant_verified
  return <div className="ph-no-capture" style={{display:"grid",gap:10,marginTop:12}}>
    {!status ? <button type="button" className="mv-action" disabled={busy} onClick={()=>void act("status")}>{busy?"Consultando…":"Ver contacto"}</button> : <>
      {!status.own_consent && <div style={{display:"grid",gap:8}}>
        <label style={{display:"flex",gap:8,alignItems:"flex-start",fontSize:13}}>
          <input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} />
          {CONTACT_CONSENT_COPY[role]}
        </label>
        <button type="button" className="mv-action" disabled={!consent||busy||!status.has_phone} onClick={()=>void act("consent")}>Autorizar contacto</button>
        {!status.has_phone&&<small>Contactá a soporte para actualizar tu número.</small>}
      </div>}
      {!status.tenant_verified && <p style={{fontSize:13,margin:0}}>{role==="tenant"?<><a href="#direct-tenant-identity">Validá tu identidad</a> en Mi VERLO. No tendrás que repetirla si ya está validada.</>:"El inquilino todavía debe validar su identidad."}</p>}
      {status.own_consent && !status.counterpart_consent && <p style={{fontSize:13,margin:0}}>La otra parte aún debe autorizar el contacto y confirmar su cuenta.</p>}
      {ready ? <>
        <p style={{fontSize:13,margin:0}}>Identidad del inquilino validada. Ya pueden conversar y coordinar la visita por WhatsApp.</p>
        <button type="button" className="mv-action" disabled={busy} onClick={()=>void act("whatsapp")}>Contactar por WhatsApp</button>
        <fieldset style={{border:"1px solid #e6d8dc",borderRadius:12,padding:12,display:"grid",gap:8}}>
          <legend>Garantía acordada</legend>
          {status.can_personal&&<label><input type="radio" name={"guarantee-"+matchId} checked={guarantee==="personal"} onChange={()=>setGuarantee("personal")}/> Garante personal</label>}
          {status.can_powermarket&&<label><input type="radio" name={"guarantee-"+matchId} checked={guarantee==="powermarket"} onChange={()=>setGuarantee("powermarket")}/> Caución VERLO con PowerMarket</label>}
          {!status.can_powermarket&&<small>Para usar caución, el inquilino debe tener una solicitud correspondiente a esta búsqueda. Solicitála en Mi VERLO.</small>}
        </fieldset>
        <label style={{display:"flex",gap:8,alignItems:"flex-start",fontSize:13}}>
          <input type="checkbox" checked={startConfirmed} onChange={e=>setStartConfirmed(e.target.checked)} />
          Ya conversamos y queremos formalizar este alquiler.
        </label>
        <button type="button" className="mv-action" disabled={!startConfirmed||!guarantee||busy} onClick={()=>void act("start")}>Formalizar alquiler</button>
      </> : <button type="button" className="mv-action" disabled={busy} onClick={()=>void act("status")}>Actualizar estado</button>}
    </>}
    {error&&<p role="alert" style={{fontSize:13,color:"#a21c34",margin:0}}>{error}</p>}
  </div>
}
