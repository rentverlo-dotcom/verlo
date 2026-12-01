"use client"
import { useEffect } from "react"
import Link from "next/link"

export default function ErrorPage({ error, reset }: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // Browser SDK already loaded through VERLO's root layout.
    // Capture a handled render error that global autocapture would miss.
    try {
      const client = (window as Window & {
        posthog?: { captureException?: (error: Error, properties?: Record<string,string>) => void }
      }).posthog
      client?.captureException?.(error, { origin: "next_error_boundary", product: "verlo" })
    } catch { /* Telemetry must never break the fallback. */ }
  }, [error])
  return (
    <main style={{minHeight:"65vh",display:"grid",placeContent:"center",gap:16,
      padding:24,textAlign:"center",fontFamily:"Arial,sans-serif",color:"#050002"}}>
      <h1 style={{fontSize:30,margin:0}}>No pudimos cargar esta pantalla</h1>
      <p style={{maxWidth:480,margin:"0 auto"}}>Tu operación no se perdió por esta pantalla. No repitas pagos ni firmas sin revisar el estado en Mi VERLO.</p>
      <div style={{display:"flex",gap:10,justifyContent:"center",flexWrap:"wrap"}}>
        <button type="button" onClick={()=>reset()} style={{padding:"12px 20px",border:0,borderRadius:30,
          background:"#050002",color:"white",cursor:"pointer"}}>Volver a intentar</button>
        <Link href="/mi-verlo" style={{padding:"12px 20px",borderRadius:30,
          background:"#f2a8a9",color:"#050002",textDecoration:"none"}}>Ir a Mi VERLO</Link>
      </div>
      <p>Si el problema continúa, usá «¿Necesitás ayuda?» y contanos qué estabas haciendo.</p>
    </main>
  )
}
