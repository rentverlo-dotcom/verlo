"use client"
import { useCallback, useEffect, useState } from "react"
import { supabase } from "@/lib/supabase/client"

export default function WhatsAppNotifications({ leadId }: { leadId: string }) {
  const [available, setAvailable] = useState(false)
  const [active, setActive] = useState(false)
  const [pending, setPending] = useState(false)
  const [consent, setConsent] = useState(false)
  const [url, setUrl] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const api = useCallback(async (body?: object) => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) throw Error("Ingresá nuevamente a Mi VERLO.")
    const response = await fetch("/api/whatsapp/preferences", {
      method: body ? "POST" : "GET", cache: "no-store",
      headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const result = await response.json()
    if (!response.ok) throw Error(result.error || "No pudimos actualizar WhatsApp.")
    return result
  }, [])
  const refresh = useCallback(async () => {
    const state = await api()
    setAvailable(!!state.available); setActive(!!state.active); setPending(!!state.pending)
    if (state.active) setUrl("")
  }, [api])
  useEffect(() => {
    refresh().catch(() => {})
    const onFocus = () => { refresh().catch(() => {}) }
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [refresh])
  async function change(action: "enable" | "disable") {
    setBusy(true); setError("")
    try {
      const result = await api({ action, leadId, consent })
      if (result.url) { setUrl(result.url); setPending(true) }
      else { setUrl(""); setConsent(false); await refresh() }
    } catch (e) { setError(e instanceof Error ? e.message : "No pudimos actualizar WhatsApp.") }
    finally { setBusy(false) }
  }
  if (!available) return null
  const button = { background: "#f2a8a9", color: "#050002", borderRadius: 999, padding: "10px 16px", border: "1px solid #c37986", fontWeight: 800, cursor: "pointer" }
  return <section aria-label="Notificaciones por WhatsApp" style={{ border: "1px solid #e1cdd1", background: "#fff", borderRadius: 20, padding: 20, marginBottom: 24 }}>
    <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>Notificaciones por WhatsApp</h2>
    {active ? <>
      <p>Activadas. Recibirás avisos de coincidencias y avances de tus operaciones.</p>
      <button type="button" style={button} disabled={busy} onClick={() => change("disable")}>Desactivar WhatsApp</button>
    </> : <>
      <p>Recibí novedades de VERLO por WhatsApp. Podés desactivarlas cuando quieras.</p>
      {pending && <p>Enviá el mensaje de activación desde tu WhatsApp y volvé a verificar el estado.</p>}
      {url ? <a href={url} target="_blank" rel="noreferrer" style={{ ...button, display: "inline-block", textDecoration: "none" }}>Abrir WhatsApp y enviar ALTA</a> : <>
        <label style={{ display: "flex", gap: 8, alignItems: "start", marginBottom: 12 }}>
          <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
          Acepto recibir avisos de VERLO por WhatsApp sobre coincidencias y avances de mis operaciones.
        </label>
        <button type="button" style={button} disabled={!consent || busy} onClick={() => change("enable")}>Activar WhatsApp</button>
      </>}
      {pending && <button type="button" style={{ ...button, marginLeft: 8 }} onClick={() => refresh().catch(() => setError("No pudimos consultar el estado."))}>Verificar activación</button>}
    </>}
    {error && <p role="alert">{error}</p>}
  </section>
}
