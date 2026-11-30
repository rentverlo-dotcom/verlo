"use client"

import { Suspense, useState } from "react"
import { useSearchParams } from "next/navigation"
import VerloBrand from "@/components/VerloBrand"

function AccessContent() {
  const params = useSearchParams()
  const token = params.get("token") || ""
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle")
  const [message, setMessage] = useState("")

  async function requestAccess() {
    if (!token || state === "sending" || state === "sent") return
    setState("sending")
    try {
      const response = await fetch("/api/matches/reactivation-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        cache: "no-store",
      })
      const result = await response.json().catch(() => ({}))
      setMessage(String(result?.message || (response.ok ? "Revisá tu correo." : "No pudimos enviar tu acceso.")))
      setState(response.ok ? "sent" : "error")
    } catch {
      setMessage("No pudimos enviar tu acceso. Volvé a intentarlo.")
      setState("error")
    }
  }

  return <main style={{
    minHeight:"100vh",
    background:"radial-gradient(circle at 12% 13%,#f2cbd0,transparent 40%),radial-gradient(circle at 86% 80%,#d8e6ed,transparent 40%),#f2ebec",
    display:"grid",placeItems:"center",padding:24,fontFamily:"Arial,Helvetica,sans-serif",color:"#050002"
  }}>
    <section style={{maxWidth:560,width:"100%",padding:"42px 38px",background:"#fff",borderRadius:28,boxShadow:"0 24px 70px #0000000d"}}>
      <VerloBrand />
      <h1 style={{fontSize:36,lineHeight:1.1,letterSpacing:"-1.4px",margin:"34px 0 18px"}}>Tus coincidencias están en Mi VERLO.</h1>
      {state === "sent" ? <>
        <h2 style={{fontSize:24}}>Revisá tu correo</h2>
        <p style={{fontSize:16,lineHeight:1.65,color:"#454045"}}>{message}</p>
        <p style={{fontSize:14,lineHeight:1.65,color:"#656065"}}>Abrí el enlace que te enviamos para entrar a Mi VERLO. Si no aparece, revisá Correo no deseado.</p>
      </> : <>
        <p style={{fontSize:16,lineHeight:1.65,color:"#454045"}}>
          Si todavía estás buscando un alquiler o querés revisar los candidatos a tu propiedad,
          podés recuperar tu acceso de manera segura.
        </p>
        <p style={{fontSize:15,lineHeight:1.65,color:"#454045"}}>
          Al continuar, te vamos a enviar un enlace de acceso al correo con el que te registraste.
          Nadie puede ver tus coincidencias sin confirmar ese correo.
        </p>
        {state === "error" && <p role="alert" style={{fontSize:14,color:"#8a2626"}}>{message}</p>}
        {!token ? <p role="alert">El enlace no es válido. Escribinos a hola@verlo.lat.</p> :
          <button type="button" disabled={state==="sending"} onClick={requestAccess}
            style={{background:"#050002",color:"#fff",padding:"17px 25px",border:0,borderRadius:28,fontSize:14,fontWeight:800,cursor:"pointer",marginTop:18}}>
            {state==="sending" ? "PREPARANDO ACCESO..." : "ENVIAR MI ENLACE DE ACCESO"}
          </button>
        }
      </>}
      <p style={{fontSize:12,marginTop:32,color:"#807b80"}}>VERLO · Consultas: <a href="mailto:hola@verlo.lat">hola@verlo.lat</a></p>
    </section>
  </main>
}

export default function Page() {
  return <Suspense fallback={<p>Cargando acceso...</p>}><AccessContent /></Suspense>
}
