"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase/client"
import VerloBrand from "@/components/VerloBrand"

type Mode = "production" | "e2e" | "all"

type Data = {
  ok: true
  generated_at: string
  summary: {
    leads: number
    matches: number
    notifications: number
    push_sent: number
    push_failed: number
    push_active: number
    contracts: number
    rentals: number
  }
  funnel: {
    matches: number
    tenant_interest: number
    tenant_verified: number
    owner_interest: number
    ready: number
    post_visit_double_ok: number
  }
  leads: any[]
  matches: any[]
  notifications: any[]
  business?: {
    environment: "qa" | "production" | "other"
    mode: Mode
    metrics: Record<string, { value: number | null; source: string; note?: string }>
    unavailable: string[]
    notes: string[]
  }
  powermarket_settlement?: {
    month: string
    confirmed_month_count: number | null
    confirmed_total_count: number | null
    recent: Array<{
      policy_id: string
      application_id: string
      contract_id: string | null
      tenant_name: string
      confirmation_at: string
      status: string
    }>
    truncated: boolean
    unavailable: string | null
    note: string
  }
  meta?: {
    connected: boolean
    spend_30d_ars: number | null
    impressions_30d: number | null
    clicks_30d: number | null
    source: string
    period: string
    error?: string
  }
  zeptomail?: {
    qa_isolated: boolean
    sender: string
    reply_to: string
    sender_valid: boolean
    api_key_configured: boolean
    queue_capture_approved: boolean
    dispatch_approved: boolean
    can_dispatch: boolean
    provider_delivery_verified: boolean
    note: string
  }
}

function dt(v?: string | null) {
  if (!v) return "—"
  return new Date(v).toLocaleString("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
  })
}

export default function AdminVerloPage() {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>("production")
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [mailTestPending, setMailTestPending] = useState(false)
  const [campaignExportPending, setCampaignExportPending] = useState(false)
  const [campaignExportError, setCampaignExportError] = useState("")
  const [mailTestResult, setMailTestResult] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    setError("")

    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const session = sessionData.session

      if (!session) {
        router.replace("/login?next=%2Fadmin%2Fverlo")
        return
      }

      const res = await fetch(`/api/admin/dashboard?mode=${mode}`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: "no-store",
      })

      const json = await res.json()

      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "No pudimos cargar el dashboard")
      }

      setData(json)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error")
    } finally {
      setLoading(false)
    }
  }, [mode, router])

  const exportHistoricalCampaign = async () => {
    if (!window.confirm("Preparar un archivo privado con un destinatario por correo, nombre y enlace de baja. NO se enviarán correos. ¿Continuar?")) return
    setCampaignExportPending(true)
    setCampaignExportError("")
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      if (!sessionData.session?.access_token) throw new Error("Iniciá sesión como administrador")
      const response = await fetch("/api/admin/reactivation-export", {
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
        cache: "no-store",
      })
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}))
        throw new Error(detail.error || "No se pudo preparar la exportación")
      }
      const csv = await response.blob()
      const url = URL.createObjectURL(csv)
      const link = document.createElement("a")
      link.href = url
      link.download = "verlo-reactivacion-destinatarios.csv"
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (error) {
      setCampaignExportError(error instanceof Error ? error.message : "Falló la exportación")
    } finally {
      setCampaignExportPending(false)
    }
  }

  const sendMailTest = async (kind: "api" | "reactivation" = "api") => {
    if (!window.confirm(kind === "reactivation" ? "Enviar una sola plantilla real de reactivación a hola@verlo.lat, con enlace de baja personalizado. No se enviará a clientes. ¿Continuar?" : "Enviar un único correo de prueba a hola@verlo.lat desde la API de VERLO. No se enviará a clientes. ¿Continuar?")) return
    setMailTestPending(true)
    setMailTestResult("")
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      if (!token) throw new Error("Volvé a iniciar sesión")
      const res = await fetch("/api/admin/email-dispatch", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "x-verlo-admin-test": kind === "reactivation" ? "one-shot-reactivation-optout-20261130" : "one-shot-zeptomail-20261130",
        },
        cache: "no-store",
      })
      const result = await res.json()
      if (!res.ok || !result.ok) throw new Error(result.error || result.reason || "No se confirmó el envío")
      setMailTestResult(kind === "reactivation" ? "ZeptoMail aceptó la plantilla. Revisá hola@verlo.lat y probá el enlace de baja." : "ZeptoMail aceptó el correo. Revisá hola@verlo.lat para confirmar recepción.")
      await load()
    } catch (e) {
      setMailTestResult(e instanceof Error ? e.message : "No se completó la prueba")
    } finally {
      setMailTestPending(false)
    }
  }

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="root">
      <style>{`
        *{box-sizing:border-box}
        body{margin:0;background:#f3eeee;color:#050002;font-family:Inter,system-ui,sans-serif}
        .root{min-height:100vh;background:radial-gradient(circle at 8% 0%,rgba(242,168,169,.32),transparent 28%),#f3eeee}
        .wrap{width:min(1400px,calc(100% - 32px));margin:auto}
        header{position:sticky;top:0;z-index:20;background:rgba(243,238,238,.9);backdrop-filter:blur(18px);border-bottom:1px solid rgba(5,0,2,.08)}
        .nav{min-height:72px;display:flex;align-items:center;justify-content:space-between;gap:14px}
        .actions{display:flex;gap:8px;flex-wrap:wrap}
        button{min-height:38px;padding:0 14px;border-radius:999px;border:1px solid rgba(5,0,2,.12);background:white;font-weight:900;cursor:pointer}
        button.active{background:#050002;color:white}
        main{padding:44px 0 90px}
        h1{margin:0;font-size:clamp(46px,7vw,88px);line-height:.9;letter-spacing:-.075em}
        h1 em{font-family:Georgia,serif;font-weight:400}
        .sub{margin:16px 0 0;color:rgba(5,0,2,.58);font-weight:650}
        .cards{margin-top:30px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
        .metric,.panel{background:rgba(255,255,255,.78);border:1px solid rgba(5,0,2,.08);box-shadow:0 18px 50px rgba(5,0,2,.05)}
        .metric{padding:22px;border-radius:24px;min-width:0}
        .metric strong{display:block;font-size:38px;letter-spacing:-.06em}
        .metric span{display:block;margin-top:8px;font-size:11px;font-weight:950;letter-spacing:.08em;text-transform:uppercase;color:rgba(5,0,2,.48)}
        .panel{margin-top:28px;padding:24px;border-radius:28px}
        .panel h2{margin:0 0 18px;font-size:28px;letter-spacing:-.04em}
        .funnel{display:grid;gap:10px}
        .frow{display:grid;grid-template-columns:190px 1fr 60px;gap:12px;align-items:center}
        .track{height:14px;border-radius:999px;background:rgba(5,0,2,.08);overflow:hidden}
        .fill{height:100%;background:#050002;border-radius:inherit}
        .table{overflow-x:auto}
        table{width:100%;border-collapse:collapse;min-width:900px}
        th,td{padding:12px 10px;border-bottom:1px solid rgba(5,0,2,.08);text-align:left;font-size:13px;vertical-align:top}
        th{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:rgba(5,0,2,.48)}
        .pill{display:inline-flex;padding:5px 9px;border-radius:999px;background:rgba(5,0,2,.08);font-size:10px;font-weight:950;text-transform:uppercase}
        .pill.sent{background:rgba(40,150,80,.14)}
        .pill.failed{background:rgba(190,50,50,.14)}
        .muted{color:rgba(5,0,2,.46);font-size:12px}
        .err{margin-top:20px;padding:16px;border-radius:18px;background:rgba(190,50,50,.1)}
        @media(max-width:900px){.cards{grid-template-columns:repeat(2,minmax(0,1fr))}.frow{grid-template-columns:130px 1fr 50px}}
      `}</style>

      <header>
        <div className="wrap nav">
          <VerloBrand />
          <div className="actions">
            {(["production","e2e","all"] as Mode[]).map(v => (
              <button key={v} className={mode===v?"active":""} onClick={()=>setMode(v)}>
                {v==="production"?"PRODUCCIÓN":v==="e2e"?"E2E":"TODO"}
              </button>
            ))}
            <button onClick={load}>ACTUALIZAR</button>
          </div>
        </div>
      </header>

      <main>
        <div className="wrap">
          <h1>Control<br/><em>Verlo.</em></h1>
          <p className="sub">Estado operativo del MVP.</p>

          {loading && <div className="panel">Cargando métricas...</div>}
          {error && <div className="err">{error}</div>}

          {data && (
            <>
              <section className="cards">
                <Metric n={data.summary.leads} label="Usuarios / formularios" />
                <Metric n={data.summary.matches} label="Matches" />
                <Metric n={data.summary.push_sent} label="Push entregadas" />
                <Metric n={data.summary.push_failed} label="Push fallidas" />
                <Metric n={data.summary.push_active} label="Push activas" />
                <Metric n={data.summary.contracts} label="Contratos" />
                <Metric n={data.summary.rentals} label="Alquileres" />
                <Metric n={data.summary.notifications} label="Eventos" />
              </section>

              <section className="panel" aria-label="Tablero de gestión comercial">
                <h2>Negocio · visión CEO</h2>
                <p className="muted" style={{lineHeight:1.7}}>
                  Fuente: Supabase ({data.business?.environment==="qa"?"QA / pruebas":data.business?.environment==="production"?"Producción":"entorno no identificado"}).
                  {data.business?.environment==="qa"?" Son registros de pruebas, no ventas reales.":""}
                  Los indicadores operativos no equivalen a ingresos bancarios conciliados.
                </p>
                <div className="cards">
                  <Metric n={data.meta?.connected ? data.meta.spend_30d_ars ?? null : null} label="Gasto Meta · últimos 30 días (moneda de la cuenta)" />
                  <Metric n={data.meta?.connected ? data.meta.clicks_30d ?? null : null} label="Clics Meta · 30 días" />
                  <Metric n={data.meta?.connected ? data.meta.impressions_30d ?? null : null} label="Impresiones Meta · 30 días" />
                  <Metric n={data.business?.metrics.temporary_payments_approved?.value ?? null} label="Pagos temporarios aprobados (registros)" />
                  <Metric n={data.business?.metrics.traditional_payment_records_approved?.value ?? null} label="Pagos tradicionales aprobados (registros)" />
                  <Metric n={data.business?.metrics.caucion_applications?.value ?? null} label="Solicitudes de caución" />
                  <Metric n={data.business?.metrics.caucion_policies?.value ?? null} label="Pólizas de caución registradas" />
                  <Metric n={data.business?.metrics.identik_documents_archived?.value ?? null} label="Contratos con PDF archivado" />
                </div>
                <p className="muted" style={{marginTop:16}}>
                  {data.meta?.connected ? "Meta Ads conectado (consulta directa al proveedor)." :
                    "Meta Ads: sin conexión verificada o sin datos en el período."}
                  {data.business?.unavailable?.length ? " · Indicadores sin datos: "+data.business.unavailable.length : ""}
                </p>
              </section>

              <section className="panel" aria-label="Liquidación mensual de cauciones PowerMarket">
                <h2>PowerMarket · control de ventas y liquidación</h2>
                <p className="muted" style={{lineHeight:1.7}}>
                  Mes contable: {data.powermarket_settlement?.month || "—"} (Buenos Aires).
                  Se contabiliza una venta únicamente cuando PowerMarket confirma el cobro.
                  {data.business?.environment==="qa" ? " Entorno QA: valores de prueba, no ventas reales." : ""}
                </p>
                <div className="cards">
                  <Metric n={data.powermarket_settlement?.confirmed_month_count ?? null}
                    label="Cauciones cobradas confirmadas · mes" />
                  <Metric n={data.powermarket_settlement?.confirmed_total_count ?? null}
                    label="Cauciones cobradas confirmadas · total" />
                </div>
                {data.powermarket_settlement?.unavailable && (
                  <p role="alert" className="muted">
                    No se puede calcular la liquidación: {data.powermarket_settlement.unavailable}
                  </p>
                )}
                <p className="muted" style={{marginTop:14,lineHeight:1.7}}>
                  Esta es la base para conciliar las ventas con PowerMarket. El importe de tu comisión
                  y su condición de pagada se registrarán únicamente cuando haya una liquidación real;
                  no se presume ni se inventa un porcentaje.
                </p>
                <div className="table"><table>
                  <thead><tr><th>Solicitante</th><th>Fecha de cobro confirmada</th><th>Estado</th><th>Solicitud</th><th>Operación</th></tr></thead>
                  <tbody>
                    {(data.powermarket_settlement?.recent || []).map(row => (
                      <tr key={row.policy_id}>
                        <td>{row.tenant_name}</td>
                        <td>{dt(row.confirmation_at)}</td>
                        <td>{row.status==="issued"?"Póliza emitida":"Cobro confirmado"}</td>
                        <td>{row.application_id}</td>
                        <td>{row.policy_id}</td>
                      </tr>
                    ))}
                    {!data.powermarket_settlement?.recent?.length && (
                      <tr><td colSpan={5} className="muted">No hay cauciones con cobro confirmado en el filtro seleccionado.</td></tr>
                    )}
                  </tbody>
                </table></div>
                {data.powermarket_settlement?.truncated && <p className="muted">Se muestran las últimas 100 operaciones confirmadas.</p>}
              </section>

              <section className="panel" aria-label="Funil de temporarios">
                <h2>Temporarios · operación completa</h2>
                <div className="cards">
                  <Metric n={data.business?.metrics.temporary_listings_published?.value ?? null} label="Alojamientos publicados" />
                  <Metric n={data.business?.metrics.temporary_demands?.value ?? null} label="Búsquedas registradas" />
                  <Metric n={data.business?.metrics.temporary_matches?.value ?? null} label="Coincidencias" />
                  <Metric n={data.business?.metrics.temporary_matches_accepted?.value ?? null} label="Coincidencias aceptadas" />
                  <Metric n={data.business?.metrics.temporary_reservations?.value ?? null} label="Reservas iniciadas" />
                  <Metric n={data.business?.metrics.temporary_payments_approved?.value ?? null} label="Pagos VERLO aprobados" />
                  <Metric n={data.business?.metrics.temporary_reservations_confirmed?.value ?? null} label="Reservas confirmadas" />
                  <Metric n={data.business?.metrics.temporary_contracts?.value ?? null} label="Contratos temporarios" />
                </div>
              </section>

              <section className="panel" aria-label="Estado de preparación de correo ZeptoMail">
                <h2>ZeptoMail · preparado para operar</h2>
                <div style={{ marginTop:16, padding:16, border:"1px solid #ddd", borderRadius:14 }}>
                  <h3>Reactivación histórica · destinatarios únicos</h3>
                  <p className="muted">Descargá los datos personalizados para un servicio de campañas: nombre, acceso a Mi VERLO y enlace individual de baja. No envía ningún correo.</p>
                  <button disabled={campaignExportPending} onClick={exportHistoricalCampaign}>
                    {campaignExportPending ? "PREPARANDO ARCHIVO..." : "DESCARGAR CONTACTOS Y ENLACES PERSONALIZADOS"}
                  </button>
                  {campaignExportError && <p role="alert" className="muted">{campaignExportError}</p>}
                </div>

                <div style={{marginTop:12,display:"flex",flexWrap:"wrap",alignItems:"center",gap:12}}>
                  <button disabled={mailTestPending} onClick={() => sendMailTest("api")}>
                    {mailTestPending ? "ENVIANDO PRUEBA..." : "PROBAR CORREO POR API (UNA VEZ)"}
                  </button>
                  <button disabled={mailTestPending} onClick={() => sendMailTest("reactivation")}>PROBAR PLANTILLA + BAJA (UNA VEZ)</button>
                  <span className="muted">Solo hola@verlo.lat; no activa envíos a clientes.</span>
                </div>
                {mailTestResult && <p role="status" className="muted" style={{marginTop:12}}>{mailTestResult}</p>}

                <p className="muted" style={{lineHeight:1.7}}>
                  Remitente: {data.zeptomail?.sender || "Sin información"} ·
                  Respuestas: {data.zeptomail?.reply_to || "Sin información"}
                </p>
                <div className="cards">
                  <Metric n={data.zeptomail?.sender_valid ? 1 : 0} label="Remitente con formato válido" />
                  <Metric n={data.zeptomail?.api_key_configured ? 1 : 0} label="Credencial configurada (sí=1)" />
                  <Metric n={data.zeptomail?.queue_capture_approved ? 1 : 0} label="Captura habilitada (sí=1)" />
                  <Metric n={data.zeptomail?.can_dispatch ? 1 : 0} label="Envío habilitado (sí=1)" />
                </div>
                <p className="muted" style={{marginTop:16,lineHeight:1.7}}>
                  {data.zeptomail?.qa_isolated
                    ? "QA aislado: envíos reales bloqueados."
                    : "El estado de configuración no certifica que un destinatario haya recibido el correo."}
                  {" "}{data.zeptomail?.note || "Todavía no se verificó el proveedor."}
                </p>
              </section>

              <section className="panel" aria-label="Salud de comunicaciones">
                <h2>Comunicaciones y operación</h2>
                <div className="cards">
                  <Metric n={data.business?.metrics.email_outbox_pending?.value ?? null} label="Emails pendientes" />
                  <Metric n={data.business?.metrics.email_outbox_sent?.value ?? null} label="Emails aceptados para envío" />
                  <Metric n={data.business?.metrics.email_outbox_failed?.value ?? null} label="Emails fallidos" />
                  <Metric n={data.business?.metrics.identik_documents_completed?.value ?? null} label="Documentos Identik completados" />
                </div>
                <p className="muted" style={{marginTop:16}}>
                  “Aceptado para envío” no garantiza recepción. “Pago aprobado” no significa dinero conciliado.
                  Los datos personales y archivos contractuales no se incluyen en este resumen.
                </p>
              </section>

              <section className="panel">
                <h2>Funnel MVP</h2>
                <div className="funnel">
                  <F label="Matches" n={data.funnel.matches} max={data.funnel.matches} />
                  <F label="Interés inquilino" n={data.funnel.tenant_interest} max={data.funnel.matches} />
                  <F label="Inquilino validado" n={data.funnel.tenant_verified} max={data.funnel.matches} />
                  <F label="Interés propietario" n={data.funnel.owner_interest} max={data.funnel.matches} />
                  <F label="Doble OK" n={data.funnel.ready} max={data.funnel.matches} />
                  <F label="Doble OK post-visita" n={data.funnel.post_visit_double_ok} max={data.funnel.matches} />
                </div>
              </section>

              <section className="panel">
                <h2>Matches recientes</h2>
                <div className="table"><table>
                  <thead><tr><th>Inquilino</th><th>Propietario</th><th>Score</th><th>Estado</th><th>Interés I</th><th>Validado</th><th>Interés P</th><th>Doble OK</th><th>Fecha</th></tr></thead>
                  <tbody>{data.matches.map(m => <tr key={m.id}>
                    <td>{m.tenant?.full_name||"—"}<div className="muted">{m.tenant?.email||""}</div></td>
                    <td>{m.owner?.full_name||"—"}<div className="muted">{m.owner?.email||""}</div></td>
                    <td>{m.score}%</td>
                    <td><span className="pill">{m.status}</span></td>
                    <td>{m.tenant_interest_at?"✓":"—"}</td>
                    <td>{m.tenant_verified_at?"✓":"—"}</td>
                    <td>{m.owner_interest_at?"✓":"—"}</td>
                    <td>{m.ready_to_connect_at?"✓":"—"}</td>
                    <td>{dt(m.created_at)}</td>
                  </tr>)}</tbody>
                </table></div>
              </section>

              <section className="panel">
                <h2>Notificaciones recientes</h2>
                <div className="table"><table>
                  <thead><tr><th>Usuario</th><th>Evento</th><th>Push</th><th>URL</th><th>Error</th><th>Hora</th></tr></thead>
                  <tbody>{data.notifications.map(n => <tr key={n.id}>
                    <td>{n.lead?.full_name||"—"}<div className="muted">{n.lead?.email||""}</div></td>
                    <td>{n.event_type}</td>
                    <td><span className={`pill ${n.status}`}>{n.status}</span></td>
                    <td>{n.url||"—"}</td>
                    <td>{n.last_error||"—"}</td>
                    <td>{dt(n.sent_at||n.updated_at)}</td>
                  </tr>)}</tbody>
                </table></div>
              </section>

              <section className="panel">
                <h2>Últimos usuarios</h2>
                <div className="table"><table>
                  <thead><tr><th>Nombre</th><th>Email</th><th>Rol</th><th>Intención</th><th>Zona</th><th>Tipo</th><th>Alta</th></tr></thead>
                  <tbody>{data.leads.map(l => <tr key={l.id}>
                    <td>{l.full_name}</td><td>{l.email}</td><td>{l.role}</td><td>{l.intent}</td><td>{l.neighborhood_slug||l.zone||"—"}</td><td>{l.property_type||l.desired_property_type||"—"}</td><td>{dt(l.created_at)}</td>
                  </tr>)}</tbody>
                </table></div>
              </section>

              <p className="sub">Actualizado: {dt(data.generated_at)}</p>
            </>
          )}
        </div>
      </main>
    </div>
  )
}

function Metric({n,label}:{n:number|null,label:string}) {
  return <div className="metric"><strong>{n===null?"Sin datos":Number.isFinite(n)?new Intl.NumberFormat("es-AR",{maximumFractionDigits:2}).format(n):"Sin datos"}</strong><span>{label}</span></div>
}

function F({label,n,max}:{label:string,n:number,max:number}) {
  const width = max ? Math.max(n>0?3:0, Math.round((n/max)*100)) : 0
  return <div className="frow"><strong>{label}</strong><div className="track"><div className="fill" style={{width:`${width}%`}} /></div><b>{n}</b></div>
}
