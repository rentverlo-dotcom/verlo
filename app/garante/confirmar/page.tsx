"use client"

import { FormEvent, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase/client"
import VerloBrand from "@/components/VerloBrand"

const TOKEN_PATTERN = /^[0-9a-f]{40,128}$/i

/** Shared by legacy query-string and new path-based access links. */
export default function ConfirmGuarantorAccess() {
  const router = useRouter()
  const [tokenHash, setTokenHash] = useState("")
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [email, setEmail] = useState("")
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  const [recoveryRequested, setRecoveryRequested] = useState(false)

  useEffect(() => {
    const pathToken = window.location.pathname.match(
      /^\/garante\/confirmar\/([0-9a-f]{40,128})\/?$/i
    )?.[1] || ""
    const queryToken = new URLSearchParams(window.location.search).get("token_hash") || ""
    const hashToken = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token_hash") || ""
    // Older messages can still use query tokens; new invitations use a path
    // segment so link wrappers don't accidentally drop the query string.
    const token = pathToken || queryToken || hashToken
    setTokenHash(TOKEN_PATTERN.test(token) ? token : "")
    setReady(true)
    // Never verify an OTP on page load: scanners/preview bots can open email
    // links before their recipient. Only a deliberate button click consumes it.
  }, [])

  async function confirmAccess() {
    if (!TOKEN_PATTERN.test(tokenHash) || busy) return
    setBusy(true)
    setError("")
    try {
      const {error: authError} = await supabase.auth.verifyOtp({
        type:"magiclink", token_hash:tokenHash,
      })
      if (authError) throw authError
      window.history.replaceState({}, "", "/garante/confirmar")
      router.replace("/mi-verlo")
    } catch {
      setError("No pudimos verificar el enlace. Puede haber vencido o haber sido utilizado. Solicitá otro acceso sin repetir la invitación.")
      setTokenHash("")
      window.history.replaceState({}, "", "/garante/confirmar")
    } finally {
      setBusy(false)
    }
  }

  async function requestNewAccess(event:FormEvent) {
    event.preventDefault()
    if (recoveryBusy) return
    setRecoveryBusy(true)
    setError("")
    try {
      const response=await fetch("/api/guarantors/access-recovery",{
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({email:email.trim().toLowerCase()}),cache:"no-store",
      })
      if (!response.ok) throw new Error("Service unavailable")
      setRecoveryRequested(true)
    } catch {
      setError("No pudimos solicitar otro enlace ahora. Intentá nuevamente desde esta pantalla.")
    } finally {
      setRecoveryBusy(false)
    }
  }

  return <main style={{minHeight:"100vh",background:"#f2ebec",padding:"90px 18px",color:"#050002",display:"grid",alignItems:"center"}}>
    <section style={{width:"min(100%,540px)",margin:"auto",padding:"32px 26px",background:"white",borderRadius:26,fontFamily:"Inter,Arial,sans-serif"}}>
      <VerloBrand width={105}/>
      <h1 style={{fontSize:"clamp(28px,6vw,40px)",lineHeight:1.15,margin:"32px 0 16px"}}>Acceso seguro a Mi VERLO</h1>
      {!ready ? <p>Preparando tu acceso seguro...</p> : tokenHash ? <>
        <p>Para proteger tu cuenta, confirmá que querés ingresar a tu expediente de garante.</p>
        <button type="button" onClick={()=>{void confirmAccess()}} disabled={busy}
          style={{width:"100%",marginTop:22,padding:16,borderRadius:14,border:"2px solid #050002",boxShadow:"0 5px 0 #050002",background:"#f2a8a9",color:"#050002",fontWeight:800,fontSize:16}}>
          {busy?"VERIFICANDO...":"ENTRAR A MI VERLO"}
        </button>
      </> : <>
        <p>Tu enlace de acceso no está disponible o ya fue utilizado. Podés solicitar uno nuevo con el correo al que te invitaron. No necesitás otra invitación.</p>
        <form onSubmit={e=>{void requestNewAccess(e)}} style={{display:"grid",gap:14,marginTop:24}}>
          <label htmlFor="guarantor-access-email" style={{fontWeight:700}}>Email de la invitación</label>
          <input id="guarantor-access-email" type="email" autoComplete="email" required
            value={email} onChange={e=>setEmail(e.target.value)}
            placeholder="tu@email.com" style={{padding:15,borderRadius:12,border:"1px solid #ccc",width:"100%",boxSizing:"border-box",fontSize:16}}/>
          <button type="submit" disabled={recoveryBusy}
            style={{padding:16,borderRadius:14,border:"2px solid #050002",background:"#f2a8a9",color:"#050002",boxShadow:"0 5px 0 #050002",fontWeight:800,fontSize:15}}>
            {recoveryBusy?"SOLICITANDO...":"RECIBIR OTRO ENLACE"}
          </button>
          {recoveryRequested && <p role="status">Si ese correo tiene una invitación vigente en VERLO, recibirás otro enlace seguro. Revisá también Spam.</p>}
        </form>
      </>}
      {error && <p role="alert" style={{color:"#8c253d",fontWeight:700,marginTop:18}}>{error}</p>}
      <p style={{fontSize:12,color:"#6c6568",marginTop:30}}>Los enlaces son personales y se usan una sola vez. Nunca compartas tu acceso.</p>
    </section>
  </main>
}
