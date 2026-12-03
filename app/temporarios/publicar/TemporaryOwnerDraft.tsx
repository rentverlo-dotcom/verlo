"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase/client"
import { savePendingTemporaryDraft } from "@/lib/temporarios/pending-draft"
import { getTemporaryRequestKey, clearTemporaryRequestKey } from "@/lib/temporarios/request-key"
import { useRouter } from "next/navigation"
import { ownerDraftFromForm } from "@/lib/temporarios/form-mapping"
import TemporaryMediaPicker from "./TemporaryMediaPicker"
import {trackPostHog} from "@/lib/posthog-client"
import {rememberOwnerFiles,uploadOwnerFiles} from "@/lib/temporarios/owner-media-upload"
import ArgentinaLocationSelector from "@/components/ArgentinaLocationSelector"
import { panel, field, fieldLabel, button } from "../brand"
import NotificationReminder from "../NotificationReminder"

export default function TemporaryOwnerDraft() {
  const [reference, setReference] = useState("")
  const [type, setType] = useState("casa")
  const [nightlyPrice, setNightlyPrice] = useState("")
  const [from, setFrom] = useState("")
  const [until, setUntil] = useState("")
  const [deposit, setDeposit] = useState("no")
  const [result, setResult] = useState("")
  const [saving, setSaving] = useState(false)
  const [files,setFiles] = useState<File[]>([])
  const [email,setEmail] = useState("")
  useEffect(() => { let active = true; void supabase.auth.getUser().then(({data}) => { if(active && data.user?.email)setEmail(data.user.email) }).catch(()=>{}); return () => {active=false} }, [])
  const router = useRouter()
  async function save(form: HTMLFormElement) {
    if (saving) return
    trackPostHog("temporary_owner_form_submitted",{product:"temporary",role:"owner"})
    const formData = new FormData(form)
    if (String(formData.get("website") || "").trim()) return
    const parsed = ownerDraftFromForm(formData)
    if (!parsed.ok) { setResult("error" in parsed ? parsed.error : "Datos inválidos"); return }
    const fullName = String(formData.get("fullName") || "").trim()
    const phone = String(formData.get("phone") || "").trim()
    const submittedEmail = String(formData.get("email") || "").trim().toLowerCase()
    const localityLabel = String(formData.get("temporary_location_label") || "").trim()
    if (!fullName || !phone || !localityLabel || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submittedEmail)) { setResult("Completá nombre, teléfono, correo electrónico válido y ubicación."); return }
    const requestKey = getTemporaryRequestKey("owner")
    setSaving(true)
    setResult("Comprobando acceso...")
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !session?.access_token) {
        if(files.length) await rememberOwnerFiles(files)
        savePendingTemporaryDraft("owner", {...parsed.value, requestKey, localityLabel, fullName, phone, email: submittedEmail, website: String(formData.get("website") || ""), publicLocationReference: reference, depositRequired: deposit === "si"})
        router.push("/temporarios/acceso?next=/temporarios/publicar")
        return
      }
      if (session.user.email?.trim().toLowerCase() !== submittedEmail) { setResult("El email debe coincidir con tu cuenta VERLO. Cambiá de cuenta para continuar."); return }
      const response = await fetch("/api/temporarios/properties", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({
          ...parsed.value, requestKey, localityLabel, fullName, phone, email: submittedEmail, website: String(formData.get("website") || ""),
          publicLocationReference: reference, depositRequired: deposit === "si",
        }),
      })
      const data: { ok?: boolean; id?: string; error?: string } = await response.json()
      if (!response.ok || !data.ok || !data.id) {
        setResult(data.error === "Temporary writes are disabled"
          ? "El guardado todavía está deshabilitado en este Preview. No se guardó la publicación."
          : data.error || "No se pudo guardar la publicación.")
        return
      }
      if(files.length){
        try{await uploadOwnerFiles(data.id,files,setResult)}catch(error){
          setResult((error instanceof Error?error.message:"No se pudieron subir las fotos")+". Tu propiedad quedó guardada. Podés agregar fotos desde Mis temporarios.")
          clearTemporaryRequestKey("owner")
          return
        }
      }
      trackPostHog("temporary_owner_registration_completed",{product:"temporary",role:"owner"})
      clearTemporaryRequestKey("owner")
      router.push("/temporarios/success/propietario?registro=" + encodeURIComponent(data.id))
    } catch { setResult("Error de conexión. No se guardó la publicación.") }
    finally { setSaving(false) }
  }
  const price = Number(nightlyPrice)
  const datesValid = Boolean(from && until && until > from)
  const valid = Boolean(reference.trim() && price > 0 && Number.isFinite(price) && datesValid)

  return <section style={{ ...panel, maxWidth: 800, marginBottom: 70 }}><form onSubmit={event => { event.preventDefault(); void save(event.currentTarget) }}>
      <div aria-hidden="true" style={{position:"absolute",left:"-10000px",height:1,width:1,overflow:"hidden"}}><label>Dejá este campo vacío<input name="website" type="text" tabIndex={-1} autoComplete="off" /></label></div>
    <div style={{ display: "grid", gap: 20 }}>
      <p style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#050002" }}>Publicá tu alojamiento y gestioná las fechas disponibles.</p>
      <div style={fieldLabel}>Ubicación (Georef)
        <ArgentinaLocationSelector mode="single" className="temporary-georef" labelName="temporary_location_label" keyName="temporary_location_key" dataName="temporary_location_data" />
      </div>
      <label style={fieldLabel}>Referencia pública de ubicación
        <input value={reference} onChange={event => setReference(event.target.value)} style={field} placeholder="Ej.: a 100 metros de la playa" />
      </label>
      <label style={fieldLabel}>Tipo de propiedad
        <select name="propertyType" value={type} onChange={event => setType(event.target.value)} style={field}>
          <option value="casa">Casa</option><option value="departamento">Departamento</option><option value="cabana">Cabaña</option><option value="habitacion">Habitación</option><option value="ph">PH</option>
        </select>
      </label>
      <label style={fieldLabel}>Precio por noche (ARS)
        <input name="nightlyPriceArs" type="number" min="1" value={nightlyPrice} onChange={event => setNightlyPrice(event.target.value)} style={field} placeholder="Ej.: 120000" />
      </label>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 16 }}>
        <label style={fieldLabel}>Disponible desde
          <input name="availabilityStart" type="date" value={from} onChange={event => setFrom(event.target.value)} style={field} />
        </label>
        <label style={fieldLabel}>Disponible hasta
          <input name="availabilityEnd" type="date" min={from || undefined} value={until} onChange={event => setUntil(event.target.value)} style={field} />
        </label>
      </div>
      <label style={fieldLabel}>¿Solicitás seña?
        <select value={deposit} onChange={event => setDeposit(event.target.value)} style={field}>
          <option value="no">No</option><option value="si">Sí, de acuerdo con el inquilino</option>
        </select>
      </label>
      <label style={fieldLabel}>Nombre y apellido
        <input name="fullName" style={field} maxLength={120} required autoComplete="name" placeholder="Tu nombre completo" />
      </label>
      <label style={fieldLabel}>Correo electrónico<input name="email" type="email" style={field} value={email} onChange={event => setEmail(event.target.value)} required autoComplete="email" maxLength={254} placeholder="tu@email.com" /></label>
      <label style={fieldLabel}>Teléfono de contacto
        <input name="phone" type="tel" style={field} maxLength={30} required autoComplete="tel" placeholder="Ej.: +54 11 5555 5555" />
      </label>
      <TemporaryMediaPicker onFiles={setFiles} />
      <div style={{ background: "rgba(242,168,169,.22)", padding: 18, borderRadius: 16, border: "1px solid rgba(5,0,2,.1)" }}>
        <strong>¿Cuándo se bloquean las fechas?</strong>
        <p style={{ margin: "9px 0 0" }}>Solo después de la reserva y la seña, si corresponde, cuando propietario e inquilino aceptan expresamente el bloqueo. Un match o un comprobante no bloquean la propiedad.</p>
      </div>
      <p style={{ margin: 0, fontSize: 14 }}>La dirección exacta y los datos bancarios serán privados. El propietario publica gratis.</p>
      <div style={{ padding: 18, background: "#fff", borderRadius: 16, border: "1px solid rgba(5,0,2,.12)" }}>
        <strong>Resumen de la publicación</strong>
        <p style={{ margin: "10px 0 4px" }}>Ubicación seleccionada arriba · {type}</p>
        <p style={{ margin: "4px 0" }}>{reference.trim() || "Referencia de ubicación pendiente"}</p>
        <p style={{ margin: "4px 0" }}>{price > 0 && Number.isFinite(price) ? price.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }) + " / noche" : "Precio pendiente"}</p>
        <p style={{ margin: "4px 0" }}>Disponibilidad: {datesValid ? from + " a " + until : "fechas pendientes"}</p>
        <p style={{ margin: "4px 0" }}>Seña: {deposit === "si" ? "opcional, a acordar" : "no solicitada"}</p>
      </div>
      <NotificationReminder />
      <button type="submit" disabled={saving} style={{...button,opacity:saving?0.6:1}}>{saving ? "Procesando..." : "Publicar mi propiedad"}</button>
      {result && <p role="status" style={{ fontWeight: 800 }}>{result}</p>}
    </div></form>
  </section>
}
