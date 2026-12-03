"use client"
import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase/client"
import { savePendingTemporaryDraft } from "@/lib/temporarios/pending-draft"
import { getTemporaryRequestKey, clearTemporaryRequestKey } from "@/lib/temporarios/request-key"
import { useRouter } from "next/navigation"
import ArgentinaLocationSelector from "@/components/ArgentinaLocationSelector"
import {trackPostHog} from "@/lib/posthog-client"
import { tenantDraftFromForm } from "@/lib/temporarios/form-mapping"
import { panel, field, fieldLabel, button } from "../brand"
import NotificationReminder from "../NotificationReminder"
export default function TemporaryTenantDraft() {
  const [seoZone,setSeoZone]=useState("")
  useEffect(()=>{const zona=new URLSearchParams(window.location.search).get("zona")||"";if(/^[a-z0-9-]{2,90}$/.test(zona))setSeoZone(zona)},[])
  const [result, setResult] = useState("")
  const [saving, setSaving] = useState(false)
  const [email,setEmail] = useState("")
  useEffect(() => { let active = true; void supabase.auth.getUser().then(({data}) => {if(active && data.user?.email)setEmail(data.user.email)}).catch(()=>{});return () => {active=false} }, [])
  const router = useRouter()
  async function save(form: HTMLFormElement) {
    if (saving) return
    trackPostHog("temporary_tenant_form_submitted",{product:"temporary",role:"tenant"})
    const payload = new FormData(form)
    if (String(payload.get("website") || "").trim()) return
    const parsed = tenantDraftFromForm(payload)
    if (!parsed.ok) { setResult("error" in parsed ? parsed.error : "Datos inválidos"); return }
    const fullName = String(payload.get("fullName") || "").trim()
    const phone = String(payload.get("phone") || "").trim()
    const submittedEmail = String(payload.get("email") || "").trim().toLowerCase()
    if (!fullName || !phone || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submittedEmail)) { setResult("Completá nombre, teléfono y correo electrónico válido."); return }
    const requestKey = getTemporaryRequestKey("tenant")
    setSaving(true)
    setResult("Comprobando acceso...")
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !session?.access_token) {
        savePendingTemporaryDraft("tenant", {...parsed.value, requestKey, fullName, phone, email: submittedEmail, website: String(payload.get("website") || "")})
        router.push("/temporarios/acceso?next=/temporarios/buscar")
        return
      }
      if (session.user.email?.trim().toLowerCase() !== submittedEmail) {setResult("El email debe coincidir con tu cuenta VERLO. Cambiá de cuenta para continuar.");return}
      const response = await fetch("/api/temporarios/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({ ...parsed.value, requestKey, fullName, phone, email: submittedEmail }),
      })
      const data: { ok?: boolean; id?: string; error?: string } = await response.json()
      if (!response.ok || !data.ok || !data.id) {
        setResult(data.error === "Temporary writes are disabled"
          ? "El guardado todavía está deshabilitado en este Preview. No se guardó la búsqueda."
          : data.error || "No se pudo guardar la búsqueda.")
        return
      }
      trackPostHog("temporary_tenant_registration_completed",{product:"temporary",role:"tenant"})
      clearTemporaryRequestKey("tenant")
      router.push("/temporarios/success/inquilino?registro=" + encodeURIComponent(data.id))
    } catch { setResult("Error de conexión. No se guardó la búsqueda.") }
    finally { setSaving(false) }
  }
  return <section style={{ ...panel, marginBottom: 70, maxWidth: 800 }}>
    <form onSubmit={event => { event.preventDefault(); void save(event.currentTarget) }} style={{ display: "grid", gap: 20 }}>
      <div aria-hidden="true" style={{position:"absolute",left:"-10000px",height:1,width:1,overflow:"hidden"}}><label>Dejá este campo vacío<input name="website" type="text" tabIndex={-1} autoComplete="off" /></label></div>
      <p style={{ fontSize: 14, margin: 0 }}>Elegí dónde querés alojarte y las fechas de tu viaje.</p>
      <fieldset style={{...fieldLabel,border:0,padding:0,margin:0}}>
        <legend style={{fontWeight:800,marginBottom:8}}>Tipo de propiedad (elegí uno o varios)</legend>
        <div style={{display:"flex",flexWrap:"wrap",gap:14}}>
          {[["casa","Casa"],["departamento","Departamento"],["ph","PH"],["cabana","Cabaña"],["habitacion","Habitación"]].map(([value,label])=>(
            <label key={value} style={{display:"inline-flex",alignItems:"center",gap:7}}>
              <input type="checkbox" name="propertyTypes" value={value} />{label}
            </label>
          ))}
        </div>
      </fieldset>
      <div style={fieldLabel}>Zonas donde buscás (Georef)
        <ArgentinaLocationSelector mode="multi" className="temporary-georef" labelName="temporary_locations_labels" keyName="temporary_locations_keys" dataName="temporary_locations_data" initialSeoSlug={seoZone} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 16 }}>
        <label style={fieldLabel}>Fecha de entrada<input type="date" name="checkIn" style={field} required /></label>
        <label style={fieldLabel}>Fecha de salida<input type="date" name="checkOut" style={field} required /></label>
      </div>
      <label style={fieldLabel}>Presupuesto total de la estadía (ARS)
        <input type="number" name="maxTotalBudgetArs" min="1" style={field} placeholder="Ej.: 1200000" required />
      </label>
      <label style={fieldLabel}>Nombre y apellido
        <input name="fullName" style={field} maxLength={120} required autoComplete="name" placeholder="Tu nombre completo" />
      </label>
      <label style={fieldLabel}>Correo electrónico<input name="email" type="email" style={field} value={email} onChange={event => setEmail(event.target.value)} required autoComplete="email" maxLength={254} placeholder="tu@email.com" /></label>
      <label style={fieldLabel}>Teléfono de contacto
        <input name="phone" type="tel" style={field} maxLength={30} required autoComplete="tel" placeholder="Ej.: +54 11 5555 5555" />
      </label>
      <p style={{ margin: 0, fontSize: 14 }}>El presupuesto es por toda la estadía, no por noche. La tarifa de VERLO es $49.999 al habilitar el cierre.</p>
      <NotificationReminder />
      <button type="submit" disabled={saving} style={{...button,opacity:saving?0.6:1}}>{saving ? "Procesando..." : "Registrar mi búsqueda"}</button>
      {result && <p role="status" style={{ fontWeight: 800 }}>{result}</p>}
    </form>
  </section>
}
