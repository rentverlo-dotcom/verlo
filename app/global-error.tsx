"use client"
import { useEffect } from "react"

export default function GlobalError({ error, reset }: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    try {
      const client=(window as Window & {
        posthog?: { captureException?: (e:Error,p?:Record<string,string>)=>void }
      }).posthog
      client?.captureException?.(error,{origin:"next_global_error",product:"verlo"})
    } catch { /* Keep the fallback available. */ }
  },[error])
  return <html lang="es"><body style={{fontFamily:"Arial,sans-serif",color:"#050002",padding:28}}>
    <main style={{maxWidth:560,margin:"12vh auto",textAlign:"center"}}>
      <h1>VERLO encontró un problema</h1>
      <p>No repitas un pago ni una firma. Revisá primero su estado.</p>
      <button type="button" onClick={()=>reset()} style={{borderRadius:30,padding:"13px 22px",
        background:"#050002",color:"#fff",border:0,cursor:"pointer"}}>Reintentar</button>
      <p><a href="/mi-verlo">Volver a Mi VERLO</a> · <a href="mailto:hola@verlo.lat">Contactar soporte</a></p>
    </main>
  </body></html>
}
