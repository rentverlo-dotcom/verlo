"use client"

import { useState } from "react"
import { supabase } from "@/lib/supabase/client"
import { CONTACT_CONSENT_COPY } from "@/lib/direct-contact/flow"
import MySignaturaIdentityStatus from "@/components/signatura/MySignaturaIdentityStatus"

type Status = {own_consent:boolean;counterpart_consent:boolean;tenant_verified:boolean;has_phone:boolean;closing_started:boolean;can_personal:boolean;can_powermarket:boolean;identity_requested?:boolean;help_requested?:string|null;insurance_requested?:string|null;whatsapp_opened_at?:string|null}
type Action="status"|"consent"|"whatsapp"|"start"|"request"|"help"|"insurance"

export default function DirectContactActions({matchId,role}:{matchId:string;role:"owner"|"tenant"}) {
  const [status,setStatus]=useState<Status|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const [consent,setConsent]=useState(false)
  const [started,setStarted]=useState(false)
  const [startConfirmed,setStartConfirmed]=useState(false)
  const [guarantee,setGuarantee]=useState<"personal"|"powermarket"|"">("")
  const [opened,setOpened]=useState(false)
  const [help,setHelp]=useState(false)
  const [insurance,setInsurance]=useState(false)
  const ready=Boolean(status?.own_consent&&status?.counterpart_consent&&status?.tenant_verified)

  async function act(action:Action) {
    if(busy)return
    setBusy(true);setError("")
    // A real user gesture opens the tab. Never open WhatsApp before the authenticated gate.
    const tab=action==="request"||action==="whatsapp"?window.open("about:blank","_blank"):null
    if(tab)tab.opener=null
    try {
      const {data:{session}}=await supabase.auth.getSession()
      if(!session)throw new Error("Volvé a ingresar a Mi VERLO.")
      const call=async(a:Action)=>{
        const response=await fetch("/api/direct-contact",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({match_id:matchId,action:a,accepted:consent,agreed_to_start:startConfirmed,guarantee_mode:guarantee}),cache:"no-store"})
        const result=await response.json()
        if(!response.ok||!result.ok)throw new Error(result.error||"No pudimos completar la acción.")
        return result
      }
      let result=await call(action)
      if(action==="request"&&result.own_consent&&result.counterpart_consent&&result.tenant_verified) {
        setStatus(result);result=await call("whatsapp");action="whatsapp"
      }
      if(action==="whatsapp"){
        if(typeof result.url!=="string"||!/^https:\/\/wa\.me\/549\d{10}$/.test(result.url))throw new Error("Contacto no disponible.")
        setOpened(true)
        if(tab)tab.location.replace(result.url)
        else window.location.assign(result.url)
      } else if(action==="start"){
        if(typeof result.url!=="string"||!/^\/cierre\/[a-f0-9]+$/.test(result.url))throw new Error("Cierre no disponible.")
        window.location.assign(result.url)
      } else {
        tab?.close();setStatus(result)
        if(action==="request")setStarted(true)
        if(action==="help")setHelp(true)
        if(action==="insurance")setInsurance(true)
      }
    }catch(e){tab?.close();setError(e instanceof Error?e.message:"Intentá nuevamente.")}
    finally{setBusy(false)}
  }

  const helpDone=help||Boolean(status?.help_requested)
  const insuranceDone=insurance||Boolean(status?.insurance_requested)
  const contactLabel=role==="tenant"?"Contactar al propietario por WhatsApp":"Contactar al inquilino por WhatsApp"
  return <div className="ph-no-capture" style={{display:"grid",gap:10,marginTop:12}}>
    {!ready&&<button type="button" className="mv-action" disabled={busy} onClick={()=>void act("request")}>{busy?"Consultando…":contactLabel}</button>}
    {status&&<>
      {!status.own_consent&&<div style={{display:"grid",gap:8}}>
        <label style={{display:"flex",gap:8,alignItems:"flex-start",fontSize:13}}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{CONTACT_CONSENT_COPY[role]}</label>
        <button type="button" className="mv-action" disabled={!consent||busy||!status.has_phone} onClick={()=>void act("consent")}>Autorizar contacto</button>
        {!status.has_phone&&<small>Contactá a soporte para actualizar tu número.</small>}
      </div>}
      {status.own_consent&&!status.counterpart_consent&&<p style={{fontSize:13,margin:0}}>La otra parte aún debe autorizar el contacto y confirmar su cuenta.</p>}
      {!status.tenant_verified&&(role==="owner"?<p style={{fontSize:13,margin:0}}>El inquilino todavía debe validar su identidad. Le avisaremos cuando pueda contactarte.</p>:
        status.own_consent&&status.counterpart_consent&&status.identity_requested&&started?<MySignaturaIdentityStatus matchId={matchId}/>:
          <p style={{fontSize:13,margin:0}}>No necesitás validar tu identidad hasta que puedas solicitar el contacto de este match.</p>)}
      {ready?<><p style={{fontSize:13,margin:0,color:"#17638c",fontWeight:700}}>✓ Identidad del inquilino validada. Ya pueden conversar por WhatsApp y coordinar la visita.</p>
        <button className="mv-action" type="button" disabled={busy} onClick={()=>void act("whatsapp")}>{contactLabel}</button>
        {(opened||status.whatsapp_opened_at)&&<small>Accediste al contacto. Si ya acordaron alquilar, podés formalizarlo desde acá.</small>}
        <fieldset style={{border:"1px solid #e6d8dc",borderRadius:12,padding:12,display:"grid",gap:8}}>
          <legend>Garantía acordada</legend>
          {status.can_personal&&<label><input type="radio" name={"guarantee-"+matchId} checked={guarantee==="personal"} onChange={()=>setGuarantee("personal")}/> Garante personal</label>}
          {status.can_powermarket&&<label><input type="radio" name={"guarantee-"+matchId} checked={guarantee==="powermarket"} onChange={()=>setGuarantee("powermarket")}/> Seguro de caución VERLO</label>}
          {!status.can_powermarket&&<small>Para usar caución, el inquilino debe tener una solicitud correspondiente a esta búsqueda. Solicitála en Mi VERLO.</small>}
        </fieldset>
        <label style={{display:"flex",gap:8,alignItems:"flex-start",fontSize:13}}><input type="checkbox" checked={startConfirmed} onChange={e=>setStartConfirmed(e.target.checked)}/>Ya conversamos y queremos formalizar este alquiler.</label>
        <button type="button" className="mv-action" disabled={!startConfirmed||!guarantee||busy} onClick={()=>void act("start")}>Formalizar alquiler</button>
      </>:<button type="button" className="mv-action" disabled={busy} onClick={()=>void act("status")}>Actualizar estado</button>}
      <div style={{borderTop:"1px solid #e6d8dc",paddingTop:10}}>
        <p style={{fontSize:13,margin:"0 0 6px"}}>¿No lográs comunicarte con la otra parte? Podemos ayudarte.</p>
        <button type="button" className="mv-action" disabled={busy||helpDone} onClick={()=>void act("help")}>{helpDone?"Ayuda solicitada ✓":"Pedir ayuda a VERLO"}</button>
      </div>
    </>}
    <div style={{border:"1px solid #e6d8dc",background:"#fffaf8",borderRadius:12,padding:12}}>
      <strong style={{fontSize:14}}>{role==="owner"?"¿Necesitás algún seguro para tu propiedad?":"¿Necesitás otros seguros?"}</strong>
      <p style={{fontSize:12,margin:"5px 0 9px"}}>{role==="owner"?"Incendio, hogar u otras coberturas.":"Hogar, responsabilidad civil u otras coberturas."} Pedinos una cotización sin compromiso.</p>
      <button type="button" className="mv-action" disabled={busy||insuranceDone} onClick={()=>void act("insurance")}>{insuranceDone?"Solicitud de cotización registrada ✓":"Pedir cotización de seguros"}</button>
    </div>
    {error&&<p role="alert" style={{fontSize:13,color:"#a21c34",margin:0}}>{error}</p>}
  </div>
}
