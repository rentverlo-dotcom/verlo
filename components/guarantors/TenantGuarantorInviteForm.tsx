"use client"
import { FormEvent, useCallback, useEffect, useState } from "react"

type Status = {
  id: string; fullName: string; email: string; status: string;
  reviewStatus: string; approved: boolean
}
type Kind = "property" | "salary"

export default function TenantGuarantorInviteForm({
  token,
  onInvitationStatus,
}: {
  token: string
  onInvitationStatus?: (hasGuarantor: boolean) => void
}) {
  const [existing, setExisting] = useState<Status | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [fullName, setFullName] = useState("")
  const [dni, setDni] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [legalAddress, setLegalAddress] = useState("")
  const [guaranteeKind, setGuaranteeKind] = useState<Kind>("salary")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/closing-guarantor-invite?token=" + encodeURIComponent(token), {cache:"no-store"})
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok) {
        setExisting(data.guarantor || null)
        setLoaded(true)
        onInvitationStatus?.(Boolean(data.guarantor))
      }
    } catch { setError("No pudimos consultar las invitaciones. Actualizá la página.") }
  }, [token, onInvitationStatus])
  useEffect(() => { void load() }, [load])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(""); setMessage("")
    try {
      const res = await fetch("/api/closing-guarantor-invite", {
        method:"POST", headers: {"Content-Type":"application/json"},
        body:JSON.stringify({token,fullName,dni,email,phone,legalAddress,guaranteeKind}),
      })
      const result = await res.json().catch(() => ({}))
      if (!res.ok || !result.ok) throw new Error(result.error || "No se pudo registrar al garante.")
      setMessage(result.invitationEmail === "queued"
        ? "Garante registrado. El correo quedó en cola de envío; comprobá la recepción en su bandeja."
        : "Garante registrado, pero la invitación por correo está pendiente. No se confirmó el envío.")
      await load()
    } catch(e) {
      setError(e instanceof Error ? e.message : "No pudimos registrar al garante.")
    } finally { setBusy(false) }
  }

  if (!token) return null
  return <article className="verlo-card no-print verlo-guarantor-card">
    <span className="card-kicker">GARANTE</span>
    <h2>Invitá a tu garante</h2>
    <p>Elegí cómo va a respaldar tu alquiler. La persona recibirá una invitación para acceder a Mi VERLO, presentar su documentación y participar en el contrato cuando corresponda.</p>

    {existing ? <div className="guarantor-existing">
      <strong>{existing.fullName}</strong>
      <span>{existing.email}</span>
      <span>Invitación: {existing.status === "accepted" ? "Aceptada" : "Pendiente de aceptación"}</span>
      <span>Documentación: {existing.reviewStatus === "approved" && existing.approved
        ? "Aprobada por el propietario" : existing.reviewStatus || "Pendiente"}</span>
      <p>El garante presenta sus documentos desde su propia cuenta. El propietario los revisa antes de habilitar la firma.</p>
    </div> : loaded && !expanded ? (
      <button type="button" className="guarantor-invite-button guarantor-open-button"
        onClick={() => setExpanded(true)}>INVITAR AL GARANTE</button>
    ) : loaded ? <form onSubmit={e => void submit(e)} className="guarantor-invite-form">
      <fieldset>
        <legend>Tipo de garantía</legend>
        <label className="kind-choice">
          <input type="radio" name="kind" checked={guaranteeKind === "salary"} onChange={() => setGuaranteeKind("salary")}/>
          <span><strong>Garante con recibo de sueldo</strong><small>Presentará comprobantes de ingresos y documentación laboral.</small></span>
        </label>
        <label className="kind-choice">
          <input type="radio" name="kind" checked={guaranteeKind === "property"} onChange={() => setGuaranteeKind("property")}/>
          <span><strong>Garantía propietaria</strong><small>Presentará la documentación del inmueble ofrecido en garantía.</small></span>
        </label>
      </fieldset>
      <div className="guarantor-fields">
        <label>Nombre y apellido<input autoComplete="name" required minLength={3} value={fullName} onChange={e => setFullName(e.target.value)}/></label>
        <label>DNI<input required inputMode="numeric" pattern="[0-9.]{6,12}" value={dni} onChange={e => setDni(e.target.value)}/></label>
        <label>Correo electrónico<input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}/></label>
        <label>Teléfono celular<input required type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)}/></label>
        <label>Domicilio del garante<input autoComplete="street-address" value={legalAddress} onChange={e => setLegalAddress(e.target.value)}/></label>
      </div>
      <button type="submit" className="guarantor-invite-button" disabled={busy}>
        {busy ? "ENVIANDO..." : "ENVIAR INVITACIÓN"}
      </button>
    </form> : <p>Consultando si ya hay un garante registrado...</p>}
    {error && <p role="alert" className="guarantor-error">{error}</p>}
    {message && <p role="status" className="guarantor-message">{message}</p>}
    <style jsx>{`
      .verlo-guarantor-card {overflow:hidden}
      .guarantor-invite-form {display:flex;flex-direction:column;gap:18px;margin-top:20px;width:100%}
      fieldset {border:0;padding:0;margin:0;min-width:0;display:grid;gap:10px}
      legend {font-size:14px;font-weight:800;margin-bottom:10px}
      .kind-choice {display:flex;gap:12px;align-items:flex-start;border:1px solid #e1d9db;border-radius:14px;padding:14px;cursor:pointer}
      .kind-choice:has(input:checked) {border-color:#1c1719;background:#faf6f7}
      .kind-choice input {width:18px;height:18px;margin:2px 0 0;accent-color:#F2A8A9;flex-shrink:0}
      .kind-choice span {display:grid;gap:5px;min-width:0}
      .kind-choice strong {font-size:14px;line-height:1.4}
      .kind-choice small {font-size:12px;color:#6f6669;line-height:1.5}
      .guarantor-fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;width:100%}
      .guarantor-fields label {display:flex;flex-direction:column;gap:7px;font-size:13px;font-weight:700;min-width:0}
      .guarantor-fields input {display:block;width:100%;min-width:0;box-sizing:border-box;min-height:46px;padding:11px 12px;border:1px solid #ddd5d7;border-radius:12px;background:white;color:#1d171a;font-size:16px}
      .guarantor-fields input:focus-visible {outline:2px solid #3f393a;outline-offset:1px}
      .guarantor-invite-button {width:100%;min-height:52px;border:2px solid #050002;border-radius:18px;background:#F2A8A9;color:#050002;font-size:13px;font-weight:900;letter-spacing:.045em;padding:14px 20px;cursor:pointer;box-shadow:0 6px 0 #050002,0 12px 20px rgba(5,0,2,.15);transition:transform .15s ease,box-shadow .15s ease}
      .guarantor-invite-button:active:not(:disabled) {transform:translateY(4px);box-shadow:0 2px 0 #050002}
      .guarantor-open-button {margin-top:20px}
      .guarantor-invite-button:disabled {opacity:.55;cursor:wait}
      .guarantor-existing {display:flex;flex-direction:column;gap:8px;padding:16px;background:#faf7f8;border-radius:14px}
      .guarantor-existing span {overflow-wrap:anywhere;font-size:14px}
      .guarantor-existing p {margin:6px 0 0;font-size:13px}
      .guarantor-error {color:#9a1a24;font-size:13px}
      .guarantor-message {font-size:13px}
      @media(max-width:640px) {.guarantor-fields {grid-template-columns:minmax(0,1fr)}}
    `}</style>
  </article>
}
