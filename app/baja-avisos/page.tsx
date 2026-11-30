"use client"

import { Suspense, useState } from "react"
import { useSearchParams } from "next/navigation"

function Content() {
  const params = useSearchParams()
  const token = params.get("token") || ""
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle")
  async function unsubscribe() {
    if (state === "sending" || state === "done") return
    setState("sending")
    try {
      const response = await fetch("/api/email/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        cache: "no-store",
      })
      setState(response.ok ? "done" : "error")
    } catch {
      setState("error")
    }
  }
  return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",background:"#f3eeee",color:"#050002",fontFamily:"Arial,sans-serif",padding:20}}>
    <section style={{background:"white",maxWidth:540,width:"100%",borderRadius:24,padding:36,boxShadow:"0 12px 50px #00000012"}}>
      <a href="/" style={{fontSize:30,fontWeight:800,color:"#050002",textDecoration:"none"}}>verlo.</a>
      <h1 style={{fontSize:32,marginTop:28}}>Avisos de coincidencias</h1>
      {state === "done" ? <>
        <h2>Tu baja está confirmada.</h2>
        <p>Ya no vas a recibir avisos de nuevas coincidencias ni recordatorios para retomar tu búsqueda.</p>
        <p>Podés seguir usando Mi VERLO. Los mensajes necesarios para gestionar contratos, firmas y pagos no se ven afectados.</p>
        <a href="/mi-verlo" style={{color:"#050002",fontWeight:700}}>Volver a Mi VERLO</a>
      </> : <>
        <p>Si ya encontraste un alquiler o alquilaste tu propiedad, podés dejar de recibir avisos de coincidencias.</p>
        <p>Los mensajes importantes de operaciones que ya iniciaste, como contratos, firmas y pagos, seguirán llegando.</p>
        {state === "error" && <p role="alert">No pudimos guardar tu preferencia. Volvé a intentarlo o escribinos a hola@verlo.lat.</p>}
        {!token ? <p role="alert">El enlace no es válido. Abrí el enlace completo desde el correo que recibiste.</p> :
          <button onClick={unsubscribe} disabled={state === "sending"} style={{marginTop:20,border:0,background:"#050002",color:"white",padding:"16px 24px",borderRadius:30,fontSize:16,cursor:"pointer"}}>
            {state === "sending" ? "Guardando..." : "Confirmar baja de avisos"}
          </button>}
      </>}
      <p style={{marginTop:32,fontSize:13,color:"#666"}}>VERLO · Consultas: hola@verlo.lat</p>
    </section>
  </main>
}

export default function Page() {
  return <Suspense fallback={<p>Cargando...</p>}><Content /></Suspense>
}
