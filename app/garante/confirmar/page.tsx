"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase/client"
import VerloBrand from "@/components/VerloBrand"

export default function ConfirmGuarantorAccess() {
  const router = useRouter()
  const started = useRef(false)
  const [error, setError] = useState("")
  useEffect(() => {
    if (started.current) return
    started.current = true
    const params = new URLSearchParams(window.location.search)
    const tokenHash = params.get("token_hash") || ""
    // Remove the one-time token from browser history immediately.
    window.history.replaceState({}, "", "/garante/confirmar")
    if (!/^[0-9a-f]{40,128}$/i.test(tokenHash)) {
      setError("El enlace de acceso es inválido. Solicitá uno nuevo desde tu invitación.")
      return
    }
    void (async () => {
      try {
        const { error: authError } = await supabase.auth.verifyOtp({
          type: "magiclink", token_hash: tokenHash,
        })
        if (authError) throw authError
        router.replace("/mi-verlo")
      } catch {
        setError("No pudimos verificar el enlace. Es posible que haya vencido o que ya se haya utilizado.")
      }
    })()
  }, [router])
  return <main style={{minHeight:"100vh",background:"#f2ebec",padding:"110px 20px",color:"#050002"}}>
    <section style={{maxWidth:540,margin:"auto",padding:32,background:"white",borderRadius:24}}>
      <VerloBrand width={105}/>
      <h1>Acceso seguro a Mi VERLO</h1>
      {error ? <p role="alert">{error}</p> : <p>Estamos verificando tu enlace de acceso como garante.</p>}
    </section>
  </main>
}
