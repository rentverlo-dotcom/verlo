"use client"

import { DIRECT_CONTACT_ENABLED, CONTACT_CONSENT_COPY, PUSH_CONSENT_COPY } from "@/lib/direct-contact/flow"
import { useEffect, useRef, useState } from "react"
import VerloBrand from "@/components/VerloBrand"
import VerloPublicFooter from "@/components/VerloPublicFooter"
import PushNotificationCTA from "@/components/PushNotificationCTA"

// Isolated, illustrative owner journey. No account, database, permission request,
// uploads, email delivery, payment or signing API is involved.
const steps = [
  "Cargá tu propiedad",
  "Activá las notificaciones",
  "Recibí las novedades",
  "Así ven tu propiedad",
  "Revisá tus matches",
  DIRECT_CONTACT_ENABLED ? "Contactá por WhatsApp" : "Coordiná la visita",
  "Entrá al cierre",
  "Contrato y firmas",
] as const

type Step = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7

// Stock photographs already used in VERLO's illustrative mockups.
const photos = [
  "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1000&q=85",
  "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1000&q=85",
  "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1000&q=85",
]
const publishUrl = "/propietarios"
const matchTitle = "Verlo · Tus candidatos compatibles"
const matchBody = "En esta publicación tenés 2 candidatos compatibles. Pueden estar pendientes de validación."
const property = {
  zone: "Palermo, CABA",
  type: "Departamento",
  rooms: "2 ambientes",
  price: "$700.000",
  availability: "Ahora",
}

function Field({ label, value, wide = false }: {label: string; value: string; wide?: boolean}) {
  return <div className={"demo-field" + (wide ? " wide" : "")}><span>{label}</span><strong>{value}</strong></div>
}
function Fact({ label, value }: {label: string; value: string}) {
  return <div className="fact"><span>{label}</span><strong>{value}</strong></div>
}
function Row({ label, value, state }: {label: string; value: string; state?: "ok" | "pending"}) {
  return <div className="demo-row"><span>{label}</span><strong className={state ? "demo-" + state : undefined}>{value}</strong></div>
}
function Notice({ title, text, icon = "i" }: {title: string; text: string; icon?: string}) {
  return <div className="demo-callout"><span className="demo-icon" aria-hidden="true">{icon}</span><div><strong>{title}</strong><p>{text}</p></div></div>
}
function Verified() {
  return <span className="demo-verified"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m7 12 3 3 7-7" stroke="white" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>Identidad validada</span>
}
function Gallery() {
  const [index, setIndex] = useState(0)
  return <><div className="mv-media demo-root-photo"><img src={photos[index]} alt={"Foto ilustrativa " + (index + 1)} /><span className="demo-photo-counter">{index + 1} / {photos.length}</span></div>
    <div className="mv-thumbs">{photos.map((src, n) => <button type="button" key={src} className={"mv-thumb" + (index === n ? " active" : "")} aria-label={"Ver foto ilustrativa " + (n + 1)} aria-pressed={index === n} onClick={() => setIndex(n)}><img src={src} alt="" /></button>)}</div></>
}
function PublishLink({ className = "demo-public" }: {className?: string}) {
  const [href, setHref] = useState(publishUrl)
  useEffect(() => {
    const incoming = new URLSearchParams(window.location.search)
    const attribution = new URLSearchParams()
    for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) {
      const value = incoming.get(key)
      if (value) attribution.set(key, value)
    }
    setHref(attribution.size ? publishUrl + "?" + attribution.toString() : publishUrl)
  }, [])
  return <a href={href} className={className}>Publicar gratis ↗</a>
}
function PropertyPreview({ next }: {next: () => void}) {
  return <>
    <article className="mv-match-card">
      <Gallery />
      <div className="mv-match-top"><div className="mv-score">95<span>%</span></div><span className="mv-pill">NUEVO MATCH</span></div>
      <h3 className="mv-match-title">Departamento en Palermo</h3>
      <p className="mv-match-copy">Esta propiedad coincide con los datos de tu búsqueda.</p>
      <div className="mv-mini-grid">
        {[["Tipo",property.type],["Ambientes",property.rooms],["Precio",property.price],["Estado","Nuevo match"]].map(([label,value])=><div className="mv-mini" key={label}><span>{label}</span><strong>{value}</strong></div>)}
      </div>
      <button type="button" className="mv-action" onClick={next}>Ver mis candidatos compatibles</button>
    </article>
    <Notice title="Visibilidad privada, no un aviso público." text="VERLO les muestra tu propiedad a los inquilinos con búsquedas compatibles. No tienen acceso a tus datos de contacto hasta que corresponda avanzar." />
  </>
}
function Candidate({ ready, onAdvance }: {ready: boolean; onAdvance: () => void}) {
  return <article className="candidate-card">
    <div className="candidate-top"><div><span className="candidate-number">MATCH {ready ? "02" : "01"}</span><h3>{ready ? "Martina" : "Candidato compatible"}</h3><p className="candidate-date">Ejemplo de coincidencia</p></div><div className="score"><span>COMPATIBILIDAD</span><strong>{ready ? "95%" : "92%"}</strong></div></div>
    <div className={"match-status" + (ready ? " action" : "")}><span className="status-dot" />{ready ? (DIRECT_CONTACT_ENABLED ? "Contacto habilitado" : "Esperando tu decisión") : "Nuevo match"}</div>
    <div className="facts">
      <Fact label="Presupuesto" value="Hasta $900.000"/><Fact label="Mudanza" value="Ahora"/>
      <Fact label="Busca" value="Departamento"/><Fact label="Ambientes" value="2 ambientes"/>
      <Fact label="Zona" value="Palermo, CABA"/><Fact label="Ingresos declarados" value="$2.500.000"/><Fact label="Comprobante" value="Recibo de sueldo"/><Fact label="Garantía" value="Caución o garante personal"/>
    </div>
    <div className="divider"/>
    <div className="demo-section-label">GARANTÍA</div><div className="chips"><span className="chip">Seguro de caución</span><span className="chip">Garantía personal</span></div>
    {ready ? <>
      <div className="divider"/><Verified />
      <div className="status-list">{DIRECT_CONTACT_ENABLED ? <><div className="status-line active"><span>✓</span>Identidad del inquilino validada</div><div className="status-line active"><span>✓</span>Contacto autorizado por ambas partes</div></> : <><div className="status-line active"><span>✓</span>Quiere avanzar con tu propiedad</div><div className="status-line"><span>○</span>Falta tu OK</div></>}</div>
      <button type="button" className="accept-button" onClick={onAdvance}>{DIRECT_CONTACT_ENABLED ? "Contactar al inquilino" : "Quiero avanzar"}</button>
    </> : <div className="waiting-box"><strong>Nuevo match</strong><span>{DIRECT_CONTACT_ENABLED ? "Encontramos una persona compatible. Te avisaremos cuando solicite el contacto y valide su identidad." : "Encontramos una persona compatible. Te avisaremos cuando complete su validación y quiera avanzar."}</span></div>}
  </article>
}

export default function DemoPage() {
  const [step, setStep] = useState<Step>(0)
  const [activated, setActivated] = useState(false)
  const [demoContact, setDemoContact] = useState(false)
  const [guarantee, setGuarantee] = useState<"personal" | "caucion">("personal")
  const heading = useRef<HTMLHeadingElement>(null)

  function go(next: number) {
    const value = Math.max(0, Math.min(steps.length - 1, next)) as Step
    setStep(value)
    window.requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      heading.current?.scrollIntoView({ block: "start", behavior: "auto" })
    })
  }
  function restart() {
    setActivated(false)
    setGuarantee("personal")
    go(0)
  }

  return <>
  <main className="demo-root">
    <style>{styles}</style>
    <div className="demo-header">
      <div className="demo-header-inner"><VerloBrand width={42}/><PublishLink /></div>
    </div>
    <div className="demo-layout">
      <aside className="demo-side">
        <span className="demo-label">VERLO PARA PROPIETARIOS</span>
        <h1>Tu propiedad, los inquilinos indicados.</h1>
        <p className="demo-lead">Publicá una vez. VERLO encuentra candidatos compatibles y te avisa. Vos elegís con quién avanzar.</p>
        <ol className="demo-steps" aria-label="Etapas de la demo">{steps.map((label, n) => <li key={label}><button type="button" className="demo-step" aria-current={step === n ? "step" : undefined} onClick={() => go(n)}><span className="demo-step-num">{n < step ? "✓" : n + 1}</span>{label}</button></li>)}</ol>
        <p className="demo-commitment">Sin exclusividad, sin compromiso y gratis para propietarios.</p>
      </aside>
      <div className="demo-visual">
        <div className="demo-frame"><div className="demo-screen">
          <div className="demo-screen-head"><VerloBrand width={33}/><span className="demo-label">Mi VERLO · DEMO</span></div>
          <div className="demo-progress" aria-hidden="true">{steps.map((_,n)=><i key={n} className={n<=step ? "done" : ""}/>)}</div>
          <div className="demo-screen-body">
            <span className="demo-label">Paso {step + 1} de {steps.length}</span>
            <h2 className="demo-screen-title" ref={heading} tabIndex={-1} style={{scrollMarginTop:100}}>{steps[step]}</h2>
            <p className="demo-demo-note">Demostración interactiva · datos ficticios y fotos ilustrativas</p>

            {step === 0 && <>
              <p>Contanos qué ofrecés, cuáles son tus condiciones y agregá las fotos. Una sola carga es suficiente para empezar.</p>
              <div className="demo-panel">
                <h3>Datos de tu propiedad</h3>
                <div className="demo-fields">
                  <Field label="Ubicación" value={property.zone} wide/><Field label="Tipo de propiedad" value={property.type}/><Field label="Ambientes" value={property.rooms}/>
                  <Field label="Alquiler mensual" value={property.price}/><Field label="Disponibilidad" value={property.availability}/>
                  <Field label="Garantías que aceptás" value="Garantía personal o seguro de caución" wide/>
                </div>
                <div className="demo-photos">{photos.map((src,n)=><img key={src} src={src} alt={"Foto ilustrativa "+(n+1)}/>)}</div>
                <div className="demo-fields"><Field label="Correo electrónico" value="propietario@ejemplo.com" wide/></div>
                <button type="button" className="accept-button" onClick={()=>go(1)}>Ver mi publicación de ejemplo</button>
              </div>
              <Notice title="No tenés que buscar candidatos uno por uno." text="VERLO cruza las condiciones de tu propiedad con las búsquedas registradas." icon="✓"/>
            </>}
            {step === 1 && <>
              <p>{DIRECT_CONTACT_ENABLED ? "Al cargar tu propiedad, autorizás el contacto con inquilinos de identidad validada y elegís activar las notificaciones." : "Una vez que completes el formulario real, activá los avisos desde la confirmación o en Mi VERLO."}</p>{DIRECT_CONTACT_ENABLED && <div className="demo-panel"><p>☑ {CONTACT_CONSENT_COPY.owner}</p><p>☑ {PUSH_CONSENT_COPY}</p></div>}
              <article className="mv-intake-card">
                <div className="mv-intake-top"><h3 className="mv-intake-title">Propiedad activa</h3><span className="mv-pill black">ACTIVO</span></div>
                <div className="demo-photos">{photos.map((src,n)=><img key={src} src={src} alt={"Foto ilustrativa "+(n+1)}/>)}</div>
                <div className="mv-info-grid">{[["Zona",property.zone],["Tipo",property.type],["Ambientes",property.rooms],["Precio",property.price],["Disponibilidad",property.availability]].map(([label,value])=><div className="mv-info" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
              </article>
              <PushNotificationCTA status={activated ? "success" : "idle"} onActivate={() => setActivated(true)}/>
              {activated && <p role="status" className="demo-demo-note">Activación de ejemplo. En la demo no se solicitan permisos.</p>}
              <Notice title="Revisá también tu correo electrónico." text="VERLO te avisa por email. Revisá la bandeja de entrada y, si hace falta, Spam o correo no deseado. En iPhone, agregá VERLO a inicio para activar las notificaciones." icon="✉"/>
              <button type="button" className="mv-action" onClick={()=>go(2)}>Ver cómo llegan los avisos</button>
            </>}
            {step === 2 && <>
              <p>Cuando hay nuevas coincidencias, VERLO te envía un resumen. No hace falta que entres todos los días.</p>
              <div>
                <div className="demo-channel-label">Notificación en tu celular · ejemplo</div>
                <button type="button" className="demo-push" onClick={()=>go(4)}>
                  <div className="demo-push-top"><img src="/logo-verlo.png" alt=""/> VERLO · Ahora</div>
                  <strong>{matchTitle}</strong><p>{matchBody}</p>
                </button>
              </div>
              <div>
                <div className="demo-channel-label">Correo electrónico · ejemplo</div>
                <article className="demo-email">
                  <div className="demo-email-envelope"><img src="/logo-verlo.png" alt=""/><div><strong>VERLO</strong><br/>notificaciones@verlo.lat</div></div>
                  <div className="demo-email-body">
                    <VerloBrand width={36}/>
                    <h3>{matchTitle}</h3><p>{matchBody}</p>
                    <button type="button" onClick={()=>go(4)}>Ver novedad en VERLO</button>
                    <p className="demo-email-footer">Este correo es una notificación de VERLO. Si no la esperabas, podés ignorarla.</p>
                  </div>
                </article>
              </div>
              <Notice title="Activá las notificaciones y revisá tu email." text="Así sabés cuándo tenés nuevos matches o una decisión pendiente." icon="✓"/>
              <button type="button" className="mv-action" onClick={()=>go(3)}>Ver cómo aparece mi propiedad</button>
            </>}
            {step === 3 && <>
              <p>Esta es la ficha que puede ver una persona cuya búsqueda coincide con tu publicación.</p>
              <PropertyPreview next={()=>go(4)}/>
            </>}
            {step === 4 && <>
              <p>{DIRECT_CONTACT_ENABLED ? "Un match es una compatibilidad. El inquilino valida su identidad una sola vez, cuando solicita contactar a un propietario. Después pueden conversar directamente por WhatsApp." : "Un match es una compatibilidad. Cuando el inquilino manifiesta su interés y valida su identidad, vos decidís si avanzás."}</p>
              <Candidate ready={false} onAdvance={()=>go(5)}/>
              <Candidate ready onAdvance={()=>go(5)}/>
            </>}
            {step === 5 && DIRECT_CONTACT_ENABLED && <>
              <p>Martina validó su identidad. Ambos autorizaron compartir sus números.</p>
              <div className="demo-panel"><Verified/><div className="ready-box"><strong>Contacto habilitado</strong><span>Conversen y coordinen la visita por WhatsApp.</span></div><button type="button" className="accept-button" onClick={()=>setDemoContact(true)}>Contactar por WhatsApp</button>{demoContact && <p role="status">En el VERLO real se abre WhatsApp. Esta demo no comparte números ni envía mensajes.</p>}<button type="button" className="mv-action" onClick={()=>go(6)}>Ya conversamos · Formalizar alquiler</button></div>
              <Notice title="Sin doble OK comercial" text="Cuando acuerden el alquiler, cualquiera de las partes puede iniciar la formalización. Ambos deberán aceptar y firmar el contrato."/>
            </>}
            {step === 5 && !DIRECT_CONTACT_ENABLED && <>
              <p>Martina quiere avanzar y vos diste OK. Ahora pueden ponerse en contacto y coordinar la visita.</p>
              <div className="demo-panel">
                <Verified />
                <div className="ready-box"><strong>Doble OK</strong><span>Los dos quieren avanzar. Esta operación ya está en el tramo de visita y cierre.</span></div>
                <div className="demo-rows"><Row label="Interés del inquilino" value="Confirmado ✓" state="ok"/><Row label="Tu interés" value="Confirmado ✓" state="ok"/><Row label="Contacto" value="Habilitado"/></div>
                <Notice title="Coordinan directamente." text="VERLO habilita el contacto para que puedan acordar la visita directamente."/>
              </div>
              <div className="demo-panel">
                <h3>Después de la visita</h3><p>Ambas partes deben confirmar si quieren continuar.</p>
                <div className="demo-rows"><Row label="Martina" value="Quiere continuar ✓" state="ok"/><Row label="Tu decisión" value="Pendiente" state="pending"/></div>
                <button className="accept-button" type="button" onClick={()=>go(6)}>Sí, quiero continuar</button>
              </div>
            </>}
            {step === 6 && <>
              <p>{DIRECT_CONTACT_ENABLED ? "Ya acordaron alquilar. Completá las condiciones definitivas y revisá la garantía acordada." : "Los dos confirmaron después de la visita. Completá las condiciones definitivas y revisá la garantía que presenta el inquilino."}</p>
              <div className="demo-panel">
                <h3>Condiciones del alquiler</h3>
                <div className="demo-fields"><Field label="Alquiler mensual" value={property.price}/><Field label="Depósito" value="$700.000"/><Field label="Duración" value="24 meses"/><Field label="Ajuste" value="Trimestral por IPC"/></div>
                <div className="divider"/><h3>Garantía</h3>
                <div className="demo-options" role="group" aria-label="Ver ejemplos de garantía">
                  <button className="demo-option" type="button" aria-pressed={guarantee==="personal"} onClick={()=>setGuarantee("personal")}>Garantía personal</button>
                  <button className="demo-option" type="button" aria-pressed={guarantee==="caucion"} onClick={()=>setGuarantee("caucion")}>Seguro de caución</button>
                </div>
                {guarantee === "personal" ? <div className="demo-rows"><Row label="Documentación del garante" value="Para revisión"/><Row label="Tu aprobación" value="Requerida" state="pending"/></div> :
                <div className="demo-rows"><Row label="Caución VERLO" value="Evaluación de la solicitud"/><Row label="Aprobación y pago" value="Pendientes" state="pending"/></div>}
              </div>
              <Notice title="Los requisitos deben estar resueltos." text="El ejemplo muestra las dos modalidades posibles. VERLO no emite una garantía ni habilita la firma antes de los controles correspondientes."/>
              <button type="button" className="mv-action" onClick={()=>go(7)}>Ver cómo se completa el cierre</button>
            </>}
            {step === 7 && <>
              <p>Una vez resueltos los requisitos, VERLO genera el contrato para que lo revisen y acepten las partes. Luego se completan las firmas electrónicas.</p>
              <div className="demo-closing-progress">
                <div className="demo-state-card"><div><strong>Garantía</strong><small>Revisada y aceptada en este ejemplo</small></div><span className="mv-pill blue">RESUELTA</span></div>
                <div className="demo-state-card"><div><strong>Contrato</strong><small>Leído y aceptado por ambas partes</small></div><span className="mv-pill blue">ACEPTADO</span></div>
                <div className="demo-state-card"><div><strong>Firmas</strong><small>Firma electrónica con identidad validada</small></div><span className="mv-pill blue">COMPLETAS</span></div>
              </div>
              <div className="demo-panel">
                <h3>Alquiler confirmado</h3>
                <div className="demo-rows"><Row label="Propietario" value="Firmado ✓" state="ok"/><Row label="Inquilino" value="Firmado ✓" state="ok"/>{guarantee==="personal"&&<Row label="Garante" value="Firmado ✓" state="ok"/>}</div>
                <p>El contrato firmado y sus evidencias quedan disponibles en Mi VERLO.</p>
              </div>
              <div className="demo-end">
                <VerloBrand width={36}/><h2>Ahora es el turno de tu propiedad.</h2>
                <p>Sin exclusividad, sin compromiso y gratis para propietarios.</p>
                <p style={{fontWeight:800,marginTop:10}}>Cargá el formulario, activá las notificaciones y revisá tu email.</p>
                <PublishLink/><button type="button" className="demo-restart" onClick={restart}>Volver a recorrer la demo</button>
              </div>
            </>}
          </div>
          <div className="demo-controls"><button type="button" className="demo-control" disabled={step===0} onClick={()=>go(step-1)}>‹ Anterior</button><button type="button" className="demo-control next" onClick={()=>step===7?restart():go(step+1)}>{step===7?"Volver al inicio":"Siguiente ›"}</button></div>
        </div></div>
      </div>
    </div>
  </main>
  <VerloPublicFooter />
  </>
}

const styles = `
.demo-root .mv-intake-card{
    padding:
      28px;

    border-radius:
      34px;

    background:
      rgba(
        255,
        255,
        255,
        0.78
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.08
      );

    box-shadow:
      0 24px 70px
      rgba(
        5,
        0,
        2,
        0.06
      );
  }
.demo-root .mv-owner-gallery{
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
    gap: 12px;
    margin-top: 24px;
  }
.demo-root .mv-owner-gallery-item{
    margin: 0;
    min-width: 0;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: 20px;
    background: rgba(5, 0, 2, 0.06);
  }
.demo-root .mv-owner-gallery-item img,.demo-root .mv-owner-gallery-item video{
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
  }
.demo-root .mv-intake-top{
    display:
      flex;

    align-items:
      center;

    justify-content:
      space-between;

    gap:
      16px;
  }
.demo-root .mv-intake-title{
    margin:
      0;

    font-size:
      27px;

    line-height:
      1;

    letter-spacing:
      -0.04em;
  }
.demo-root .mv-pill{
    display:
      inline-flex;

    align-items:
      center;

    width:
      fit-content;

    min-height:
      30px;

    padding:
      0 11px;

    border-radius:
      999px;

    font-size:
      11px;

    line-height:
      1;

    font-weight:
      950;

    letter-spacing:
      0.06em;

    text-transform:
      uppercase;

    background:
      rgba(
        242,
        168,
        169,
        0.22
      );

    color:
      #7b3846;
  }
.demo-root .mv-pill.blue{
    background:
      rgba(
        116,
        190,
        220,
        0.18
      );

    color:
      #255a6d;
  }
.demo-root .mv-pill.yellow{
    background:
      rgba(
        231,
        199,
        118,
        0.25
      );

    color:
      #725c1f;
  }
.demo-root .mv-pill.black{
    background:
      var(--black);

    color:
      white;
  }
.demo-root .mv-info-grid{
    display:
      grid;

    grid-template-columns:
      repeat(
        4,
        minmax(
          0,
          1fr
        )
      );

    gap:
      12px;

    margin-top:
      24px;
  }
.demo-root .mv-info{
    padding:
      17px;

    border-radius:
      21px;

    background:
      rgba(
        242,
        235,
        236,
        0.65
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.05
      );
  }
.demo-root .mv-info span{
    display:
      block;

    font-size:
      11px;

    font-weight:
      900;

    letter-spacing:
      0.06em;

    text-transform:
      uppercase;

    color:
      rgba(
        5,
        0,
        2,
        0.42
      );
  }
.demo-root .mv-info strong{
    display:
      block;

    margin-top:
      7px;

    font-size:
      15px;

    line-height:
      1.35;
  }
.demo-root .mv-match-card{
    padding:
      24px;

    border-radius:
      30px;

    background:
      rgba(
        255,
        255,
        255,
        0.8
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.08
      );

    box-shadow:
      0 18px 50px
      rgba(
        5,
        0,
        2,
        0.05
      );
  }
.demo-root .mv-media{
    width:
      100%;

    aspect-ratio:
      4 / 3;

    border-radius:
      22px;

    overflow:
      hidden;

    background:
      rgba(
        5,
        0,
        2,
        0.06
      );

    margin-bottom:
      12px;
  }
.demo-root .mv-media img,.demo-root .mv-media video{
    width:
      100%;

    height:
      100%;

    object-fit:
      cover;

    display:
      block;
  }
.demo-root .mv-match-card{
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
  }
.demo-root .mv-match-card > .mv-action,.demo-root .mv-match-card > .mv-action.disabled{
    margin-top: auto;
  }
.demo-root .mv-media-empty{
    width:
      100%;

    height:
      100%;

    display:
      grid;

    place-items:
      center;

    font-size:
      13px;

    font-weight:
      850;

    color:
      rgba(
        5,
        0,
        2,
        0.42
      );
  }
.demo-root .mv-thumbs{
    display:
      flex;

    gap:
      8px;

    overflow-x:
      auto;

    margin:
      0 0 18px;
  }
.demo-root .mv-thumb{
    width:
      64px;

    height:
      48px;

    flex:
      0 0 auto;

    padding:
      0;

    border:
      2px solid
      transparent;

    border-radius:
      10px;

    overflow:
      hidden;

    background:
      rgba(
        5,
        0,
        2,
        0.06
      );

    cursor:
      pointer;
  }
.demo-root .mv-thumb.active{
    border-color:
      var(--black);
  }
.demo-root .mv-thumb img,.demo-root .mv-thumb video{
    width:
      100%;

    height:
      100%;

    object-fit:
      cover;

    display:
      block;
  }
.demo-root .mv-match-top{
    display:
      flex;

    align-items:
      flex-start;

    justify-content:
      space-between;

    gap:
      12px;
  }
.demo-root .mv-score{
    font-size:
      34px;

    font-weight:
      950;

    letter-spacing:
      -0.06em;

    line-height:
      1;
  }
.demo-root .mv-score span{
    font-size:
      15px;

    letter-spacing:
      -0.02em;
  }
.demo-root .mv-match-title{
    margin:
      24px 0 0;

    font-size:
      27px;

    line-height:
      1;

    letter-spacing:
      -0.045em;
  }
.demo-root .mv-match-copy{
    margin:
      10px 0 0;

    color:
      rgba(
        5,
        0,
        2,
        0.56
      );

    line-height:
      1.5;

    font-size:
      14px;

    font-weight:
      650;
  }
.demo-root .mv-mini-grid{
    display:
      grid;

    grid-template-columns:
      repeat(
        2,
        1fr
      );

    gap:
      8px;

    margin-top:
      20px;
  }
.demo-root .mv-mini{
    padding:
      12px;

    border-radius:
      16px;

    background:
      rgba(
        242,
        235,
        236,
        0.65
      );
  }
.demo-root .mv-mini span{
    display:
      block;

    font-size:
      10px;

    font-weight:
      900;

    text-transform:
      uppercase;

    letter-spacing:
      0.05em;

    color:
      rgba(
        5,
        0,
        2,
        0.4
      );
  }
.demo-root .mv-mini strong{
    display:
      block;

    margin-top:
      4px;

    font-size:
      13px;
  }
.demo-root .mv-action{
    width:
      100%;

    min-height:
      54px;

    margin-top:
      20px;

    padding:
      0 20px;

    border:
      2px solid #050002;

    border-radius:
      18px;

    background:
      #F2A8A9;

    color:
      #050002;

    box-shadow:
      0 6px 0 #050002, 0 12px 20px rgba(5,0,2,.14);

    font-family:
      inherit;

    font-size:
      13px;

    font-weight:
      900;

    letter-spacing:
      .03em;

    cursor:
      pointer;

    display:
      inline-flex;

    align-items:
      center;

    justify-content:
      center;

    text-decoration:
      none;
  }
.demo-root .mv-action:active:not(.disabled){
    transform: translateY(4px);
    box-shadow: 0 2px 0 #050002;
  }
.demo-root .mv-action:focus-visible{
    outline: 3px solid #050002;
    outline-offset: 4px;
  }
.demo-root .mv-action.disabled{
    opacity:
      0.38;

    pointer-events:
      none;
  }
.demo-root .candidate-card{
        padding: 28px;
        border-radius: 32px;
        background: white;
        box-shadow:
          0 20px 70px
          rgba(
            5,
            0,
            2,
            0.06
          );
      }
.demo-root .stage-ready{
        box-shadow:
          0 0 0 2px
          #e7c776,
          0 20px 70px
          rgba(
            5,
            0,
            2,
            0.06
          );
      }
.demo-root .candidate-top{
        display: flex;
        align-items: flex-start;
        justify-content:
          space-between;
        gap: 18px;
      }
.demo-root .candidate-number{
        display: block;
        margin-bottom: 8px;
        font-size: 11px;
        font-weight: 950;
        letter-spacing: 0.13em;
      }
.demo-root .candidate-top h3{
        margin: 0;
        font-size: 32px;
        letter-spacing: -0.05em;
      }
.demo-root .candidate-date{
        margin: 6px 0 0;
        font-size: 12px;
        line-height: 1.35;
        font-weight: 750;
        opacity: 0.55;
      }
.demo-root .score{
        text-align: right;
      }
.demo-root .score span{
        display: block;
        font-size: 9px;
        font-weight: 950;
        letter-spacing: 0.11em;
      }
.demo-root .score strong{
        display: block;
        margin-top: 4px;
        font-size: 28px;
        line-height: 1;
      }
.demo-root .match-status{
        display: inline-flex;
        align-items: center;
        gap: 8px;
        margin-top: 18px;
        padding: 9px 13px;
        border-radius: 999px;
        background: #f2ebec;
        font-size: 13px;
        font-weight: 850;
      }
.demo-root .match-status.action{
        background: #e7c776;
      }
.demo-root .status-dot{
        width: 8px;
        height: 8px;
        flex: 0 0 auto;
        border-radius: 50%;
        background: #c37986;
      }
.demo-root .facts{
        display: grid;
        grid-template-columns:
          repeat(
            2,
            minmax(
              0,
              1fr
            )
          );
        gap: 10px;
        margin-top: 22px;
      }
.demo-root .fact{
        min-width: 0;
        padding: 14px;
        border-radius: 18px;
        background: #f2ebec;
      }
.demo-root .fact span{
        display: block;
        margin-bottom: 5px;
        font-size: 11px;
        opacity: 0.65;
      }
.demo-root .fact strong{
        display: block;
        font-size: 14px;
        line-height: 1.3;
        overflow-wrap: anywhere;
      }
.demo-root .divider{
        height: 1px;
        margin: 24px 0;
        background:
          rgba(
            5,
            0,
            2,
            0.08
          );
      }
.demo-root .status-list{
        display: grid;
        gap: 10px;
        margin-top: 14px;
      }
.demo-root .status-line{
        display: flex;
        gap: 10px;
        align-items: center;
        opacity: 0.55;
      }
.demo-root .status-line.active{
        opacity: 1;
        font-weight: 800;
      }
.demo-root .status-line span{
        width: 22px;
        height: 22px;
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: #f2ebec;
      }
.demo-root .document-list{
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        margin-top: 14px;
      }
.demo-root .document-state{
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 15px;
        background: #f2ebec;
      }
.demo-root .document-state > span{
        font-weight: 950;
      }
.demo-root .document-state strong,.demo-root .document-state small{
        display: block;
      }
.demo-root .document-state strong{
        font-size: 12px;
      }
.demo-root .document-state small{
        margin-top: 2px;
        font-size: 10px;
        opacity: 0.6;
      }
.demo-root .chips{
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 14px;
      }
.demo-root .chip{
        padding: 8px 11px;
        border-radius: 999px;
        background: #f2ebec;
        font-size: 12px;
        font-weight: 800;
      }
.demo-root .accept-button,.demo-root .operation-button{
        width: 100%;
        min-height: 58px;
        border: 2px solid #050002;
        border-radius: 18px;
        padding: 15px 20px;
        background: #f2a8a9;
        color: #050002;
        font-weight: 950;
        font-family: inherit;
        cursor: pointer;
        box-shadow: 0 5px 0 #050002, 0 12px 22px rgba(5,0,2,.15);
        transition: transform .16s ease, box-shadow .16s ease, background-color .16s ease;
      }
.demo-root .accept-button{ margin-top: 26px; }
.demo-root .operation-button{ margin-top: 12px; }
.demo-root .accept-button:hover:not(:disabled),.demo-root .operation-button:hover:not(:disabled){
        background: #c37986;
        transform: translateY(-2px);
        box-shadow: 0 7px 0 #050002, 0 16px 25px rgba(5,0,2,.18);
      }
.demo-root .accept-button:active:not(:disabled),.demo-root .operation-button:active:not(:disabled){
        transform: translateY(3px);
        box-shadow: 0 2px 0 #050002;
      }
.demo-root .accept-button:focus-visible,.demo-root .operation-button:focus-visible{
        outline: 3px solid #050002;
        outline-offset: 4px;
      }
.demo-root .accept-button:disabled,.demo-root .operation-button:disabled{ opacity: .6; cursor: default; }
.demo-root .waiting-box,.demo-root .ready-box{
        margin-top: 26px;
        padding: 17px;
        border-radius: 20px;
      }
.demo-root .waiting-box{
        background: #f2ebec;
      }
.demo-root .ready-box{
        background: #e7c776;
      }
.demo-root .waiting-box strong,.demo-root .waiting-box span,.demo-root .ready-box strong,.demo-root .ready-box span{
        display: block;
      }
.demo-root .waiting-box span,.demo-root .ready-box span{
        margin-top: 5px;
        font-size: 13px;
        line-height: 1.45;
      }

  .demo-root {
    --pink:#f2a8a9; --pink-dark:#c37986; --black:#050002; --soft:#f2ebec;
    --cream:#efefea; --blue:#74bedc; --yellow:#e7c776; --white:#fff;
    min-height:100dvh; color:var(--black);
    font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
    background:radial-gradient(circle at 8% 4%,rgba(242,168,169,.48),transparent 28%),
      radial-gradient(circle at 92% 32%,rgba(231,199,118,.22),transparent 24%),
      radial-gradient(circle at 84% 90%,rgba(116,190,220,.18),transparent 28%),var(--soft);
  }
  .demo-root * { box-sizing:border-box; }
  .demo-root button,.demo-root a { -webkit-tap-highlight-color:transparent; }
  .demo-root button { font:inherit; cursor:pointer; }
  .demo-root button:focus-visible,.demo-root a:focus-visible {outline:3px solid #050002;outline-offset:3px;}
  .demo-root h1,.demo-root h2,.demo-root h3,.demo-root p {margin:0;}
  .demo-root p {color:rgba(5,0,2,.68);line-height:1.5;}
  .demo-root .demo-header {
    position:sticky;top:0;z-index:40;background:rgba(242,235,236,.94);
    backdrop-filter:blur(20px);border-bottom:1px solid rgba(5,0,2,.08);
  }
  .demo-root .demo-header-inner {
    max-width:1180px;margin:auto;min-height:76px;padding:12px 24px;
    display:flex;align-items:center;justify-content:space-between;gap:16px;
  }
  .demo-root .demo-public {
    background:var(--pink);color:var(--black);border:2px solid var(--black);border-radius:18px;
    padding:12px 22px;font-weight:900;box-shadow:0 4px 0 var(--black);
    display:inline-flex;align-items:center;justify-content:center;text-align:center;text-decoration:none;
    font-size:14px;line-height:1.2;min-height:45px;
  }
  .demo-root .demo-public:active {transform:translateY(3px);box-shadow:0 1px 0 var(--black);}
  .demo-root .demo-layout {
    max-width:1168px;margin:0 auto;padding:42px 24px 58px;
    display:grid;grid-template-columns:minmax(270px, .85fr) minmax(410px,1.15fr);gap:58px;align-items:start;
  }
  .demo-root .demo-side { position:sticky;top:104px; }
  .demo-root .demo-label {font-size:11px;font-weight:950;letter-spacing:.12em;text-transform:uppercase;color:#7b3846;}
  .demo-root .demo-side h1 {font-size:clamp(36px,4.5vw,58px);line-height:.99;letter-spacing:-.055em;margin:14px 0 16px;font-weight:850;}
  .demo-root .demo-side .demo-lead {font-size:17px;max-width:380px;}
  .demo-root .demo-steps {list-style:none;display:grid;gap:3px;padding:0;margin:24px 0 18px;}
  .demo-root .demo-step {display:flex;gap:12px;align-items:center;width:100%;padding:8px 12px;border:1px solid transparent;background:transparent;border-radius:14px;text-align:left;color:rgba(5,0,2,.70);font-size:13px;font-weight:750;}
  .demo-root .demo-step[aria-current="step"] {background:rgba(255,255,255,.7);border-color:rgba(5,0,2,.11);color:#050002;font-weight:900;}
  .demo-root .demo-step-num {width:27px;height:27px;flex:0 0 27px;border-radius:50%;display:grid;place-items:center;background:rgba(5,0,2,.07);font-size:11px;font-weight:900;}
  .demo-root .demo-step[aria-current="step"] .demo-step-num {background:var(--pink);color:var(--black);}
  .demo-root .demo-commitment {font-size:13px;font-weight:850;max-width:355px;border-top:1px solid rgba(5,0,2,.12);padding-top:16px;}
  .demo-root .demo-visual {min-width:0;}
  .demo-root .demo-frame {background:var(--black);border-radius:42px;padding:9px;box-shadow:0 24px 75px rgba(5,0,2,.18);max-width:525px;margin:0 auto;}
  .demo-root .demo-screen {background:#fbf7f6;border-radius:34px;overflow:hidden;display:flex;flex-direction:column;min-height:690px;}
  .demo-root .demo-screen-head {display:flex;justify-content:space-between;align-items:center;gap:12px;padding:18px 20px 12px;border-bottom:1px solid rgba(5,0,2,.08);background:#f2ebec;}
  .demo-root .demo-screen-head .demo-label {color:rgba(5,0,2,.55);font-size:10px;}
  .demo-root .demo-screen-body {padding:22px 20px 24px;display:flex;flex-direction:column;gap:16px;min-width:0;flex:1;}
  .demo-root .demo-screen-title {font-size:clamp(26px,5.4vw,34px);font-weight:850;letter-spacing:-.045em;line-height:1.05;}
  .demo-root .demo-screen-title + p {font-size:14px;}
  .demo-root .demo-demo-note {font-size:11px!important;color:rgba(5,0,2,.68)!important;text-align:center;font-weight:650;}
  .demo-root .demo-progress {height:5px;display:grid;grid-template-columns:repeat(8,1fr);gap:4px;background:#f2ebec;padding:0 20px;}
  .demo-root .demo-progress i {border-radius:4px;background:#d9cfd1;}
  .demo-root .demo-progress i.done {background:#c37986;}
  .demo-root .demo-controls {display:flex;align-items:center;gap:10px;justify-content:space-between;border-top:1px solid rgba(5,0,2,.075);background:#fbf7f6;padding:14px 20px 19px;}
  .demo-root .demo-control {min-height:44px;border:1px solid rgba(5,0,2,.15);border-radius:14px;background:white;color:#050002;font-weight:800;padding:8px 14px;font-size:13px;}
  .demo-root .demo-control:disabled {opacity:.35;cursor:default;}
  .demo-root .demo-control.next {background:#050002;color:white;flex:1;text-align:center;}
  .demo-root .demo-panel {border-radius:26px;background:white;border:1px solid rgba(5,0,2,.08);padding:20px;box-shadow:0 14px 42px rgba(5,0,2,.055);}
  .demo-root .demo-panel h3 {font-size:20px;line-height:1.15;letter-spacing:-.035em;margin-bottom:12px;}
  .demo-root .demo-fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}
  .demo-root .demo-field {border:1px solid rgba(5,0,2,.13);padding:12px;border-radius:13px;min-width:0;background:#fff;}
  .demo-root .demo-field span {display:block;font-size:11px;color:rgba(5,0,2,.58);font-weight:750;margin-bottom:5px;}
  .demo-root .demo-field strong {display:block;font-size:13px;overflow-wrap:anywhere;}
  .demo-root .demo-field.wide {grid-column:1/-1;}
  .demo-root .demo-photos {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:12px 0;}
  .demo-root .demo-photos img {width:100%;height:80px;object-fit:cover;border-radius:12px;background:#efefea;display:block;}
  .demo-root .demo-callout {display:flex;align-items:flex-start;gap:12px;background:rgba(116,190,220,.17);border-radius:18px;padding:15px;color:#050002;}
  .demo-root .demo-callout strong {font-size:14px;display:block;}
  .demo-root .demo-callout p {font-size:13px;}
  .demo-root .demo-callout .demo-icon {flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:white;font-size:15px;font-weight:900;}
  .demo-root .demo-channel-label {font-size:12px;font-weight:850;letter-spacing:.02em;color:rgba(5,0,2,.68);margin-bottom:8px;}
  .demo-root .demo-push {display:block;width:100%;padding:15px;border:1px solid rgba(5,0,2,.1);border-radius:20px;background:#ece9e8;box-shadow:0 9px 24px rgba(5,0,2,.07);text-align:left;color:#050002;}
  .demo-root .demo-push-top {display:flex;align-items:center;gap:7px;margin-bottom:8px;font-size:11px;color:#555;font-weight:700;}
  .demo-root .demo-push-top img {width:23px;height:23px;object-fit:contain;background:white;border-radius:7px;}
  .demo-root .demo-push strong {display:block;font-size:14px;}
  .demo-root .demo-push p {font-size:13px;margin-top:5px;color:#2c2829;}
  .demo-root .demo-email {padding:12px;background:#f6f5f4;border:1px solid rgba(5,0,2,.08);border-radius:20px;font-family:Arial,Helvetica,sans-serif;}
  .demo-root .demo-email-envelope {display:flex;gap:9px;align-items:center;color:#050002;padding:5px 4px 12px;font-size:11px;line-height:1.4;overflow-wrap:anywhere;}
  .demo-root .demo-email-envelope img {width:28px;height:28px;background:white;border-radius:50%;object-fit:contain;flex:none;}
  .demo-root .demo-email-body {padding:20px 18px;background:white;border-radius:18px;}
  .demo-root .demo-email-body h3 {font:700 20px/1.3 Arial,Helvetica,sans-serif;margin:18px 0 12px;letter-spacing:0;}
  .demo-root .demo-email-body p {font:400 14px/1.65 Arial,Helvetica,sans-serif;color:#050002;}
  .demo-root .demo-email-body button {display:inline-block;border:0;border-radius:28px;padding:12px 16px;background:#050002;color:white;font:bold 13px Arial,Helvetica,sans-serif;margin:18px 0;}
  .demo-root .demo-email-body .demo-email-footer {font-size:11px;color:#777;}
  .demo-root .demo-root-photo {position:relative;}
  .demo-root .demo-photo-counter {position:absolute;bottom:12px;right:12px;border-radius:999px;padding:5px 9px;background:rgba(5,0,2,.65);color:white;font-size:11px;font-weight:750;pointer-events:none;}
  .demo-root .demo-screen .mv-info-grid {grid-template-columns:repeat(2,minmax(0,1fr));margin-top:15px;gap:8px;}
  .demo-root .demo-screen .mv-intake-card,.demo-root .demo-screen .mv-match-card {padding:17px;border-radius:26px;height:auto;}
  .demo-root .demo-screen .mv-intake-title {font-size:23px;}
  .demo-root .demo-screen .mv-info {padding:12px;border-radius:16px;}
  .demo-root .demo-screen .mv-match-title {font-size:24px;margin-top:16px;}
  .demo-root .demo-screen .mv-media {aspect-ratio:4/3;border-radius:20px;}
  .demo-root .demo-screen .mv-mini-grid {margin-bottom:12px;}
  .demo-root .demo-screen .mv-action {margin-top:12px;}
  .demo-root .demo-screen .mv-thumb {width:72px;height:48px;}
  .demo-root .demo-screen .candidate-card {padding:18px;border-radius:26px;}
  .demo-root .demo-screen .candidate-top {gap:10px;}
  .demo-root .demo-screen .candidate-top h3 {font-size:24px;}
  .demo-root .demo-screen .candidate-date {font-size:11px;}
  .demo-root .demo-screen .score span {font-size:9px;letter-spacing:.02em;}
  .demo-root .demo-screen .score strong {font-size:27px;}
  .demo-root .demo-screen .facts {gap:8px;margin-top:14px;}
  .demo-root .demo-screen .fact {padding:12px;border-radius:15px;}
  .demo-root .demo-screen .divider {margin:16px 0;}
  .demo-root .demo-section-label {font-size:11px;font-weight:950;letter-spacing:.08em;}
  .demo-root .demo-verified {font-size:12px;font-weight:850;color:#255a6d;background:rgba(116,190,220,.2);border-radius:999px;padding:7px 10px;display:inline-flex;align-items:center;gap:5px;}
  .demo-root .demo-verified svg {display:block;width:17px;height:17px;color:#1876d1;}
  .demo-root .demo-rows {display:grid;gap:8px;margin:14px 0;}
  .demo-root .demo-row {display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-radius:14px;background:#f2ebec;font-size:13px;font-weight:750;}
  .demo-root .demo-row strong {font-size:12px;text-align:right;}
  .demo-root .demo-ok {color:#25745a;}
  .demo-root .demo-pending {color:#725c1f;}
  .demo-root .demo-options {display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;}
  .demo-root .demo-option {min-height:57px;padding:10px;border:1px solid rgba(5,0,2,.16);border-radius:14px;background:white;font-size:13px;font-weight:800;color:#050002;}
  .demo-root .demo-option[aria-pressed=true] {background:#f2ebec;border:2px solid #050002;}
  .demo-root .demo-closing-progress {display:grid;gap:8px;margin:12px 0;}
  .demo-root .demo-state-card {display:flex;justify-content:space-between;align-items:center;gap:12px;padding:15px;background:#fff;border:1px solid rgba(5,0,2,.08);border-radius:18px;font-size:13px;}
  .demo-root .demo-state-card strong {font-size:15px;}
  .demo-root .demo-state-card small {font-size:11px;display:block;margin-top:4px;color:rgba(5,0,2,.60);}
  .demo-root .demo-state-card .mv-pill {flex:none;font-size:9px;}
  .demo-root .demo-end {text-align:center;background:linear-gradient(155deg,#fff,#f2ebec);border-radius:26px;padding:24px 18px;}
  .demo-root .demo-end h2 {font-size:28px;letter-spacing:-.045em;line-height:1.1;margin:15px 0;}
  .demo-root .demo-end .demo-public {display:flex;margin-top:18px;width:100%;}
  .demo-root .demo-restart {background:transparent;border:0;text-decoration:underline;color:#050002;font-size:13px;font-weight:750;margin-top:15px;}
  @media(max-width:850px) {
    .demo-root .demo-layout {grid-template-columns:minmax(0,1fr);max-width:560px;padding:22px 16px 40px;gap:18px;}
    .demo-root .demo-side {position:static;}
    .demo-root .demo-side h1 {font-size:34px;margin:8px 0;max-width:420px;}
    .demo-root .demo-side .demo-lead {font-size:14px;}
    .demo-root .demo-steps {display:none;}
    .demo-root .demo-commitment {display:none;}
    .demo-root .demo-header-inner {min-height:66px;padding:10px 16px;}
    .demo-root .demo-header .demo-public {font-size:12px;padding:9px 13px;min-height:40px;}
    .demo-root .demo-frame {padding:6px;border-radius:30px;}
    .demo-root .demo-screen {border-radius:24px;min-height:0;}
    .demo-root .demo-screen-body {padding:18px 12px;}
    .demo-root .demo-screen-head {padding:14px 12px 12px;}
  }
  @media(max-width:370px) {
    .demo-root .demo-layout {padding:16px 8px 28px;}
    .demo-root .demo-panel {padding:14px;}
    .demo-root .demo-screen-body {padding:16px 10px;}
    .demo-root .demo-screen .candidate-card,.demo-root .demo-screen .mv-match-card {padding:13px;}
  }
  @media(prefers-reduced-motion:reduce){.demo-root *{scroll-behavior:auto!important;transition:none!important;}}

`
