import VerloBrand from '@/components/VerloBrand'
import VerloPublicFooter from '@/components/VerloPublicFooter'
import SoloCaucionPanel from '@/components/solo-caucion/SoloCaucionPanel'
import styles from './CaucionLanding.module.css'

export const metadata = {
  title: 'Seguro de caución | VERLO + PowerMarket',
  description: 'Solicitá tu seguro de caución o precalificación con PowerMarket a través de VERLO, sin costo adicional de gestión y sin importar dónde alquiles.',
}

export default function CaucionPage() {
  return <>
    <main className={styles.page}>
      <header className={styles.header}>
        <nav className={styles.nav} aria-label="Navegación de caución">
          <VerloBrand width={48}/>
          <div className={styles.navLinks}>
            <a className={styles.navHow} href="#como-funciona">Cómo funciona</a>
            <a href="/mi-verlo">Mi VERLO</a>
          </div>
        </nav>
      </header>
      <div className={styles.hero}>
        <div className={styles.heroInner}>
          <div className={styles.heroText}>
            <p className={styles.partner}>VERLO <span>×</span> PowerMarket</p>
            <h1>¿Ya encontraste dónde alquilar?<br/><em>Resolvé tu garantía.</em></h1>
            <p className={styles.lead}>¿Ya encontraste dónde alquilar o estás por empezar a buscar? Gestioná tu seguro de caución con PowerMarket a través de VERLO.</p>
            <div className={styles.ctas}>
              <a className={styles.primary} href="#solicitud">Cotizá tu caución <span aria-hidden="true">→</span></a>
              <a className={styles.textLink} href="#como-funciona">Cómo funciona</a>
            </div>
            <p className={styles.noFee}>Sin costo adicional por gestionarla con VERLO.</p>
          </div>
          <aside className={styles.benefitCard} aria-label="Beneficios de contratar con VERLO">
            <h2>El mismo precio.<br/><em>Más beneficios.</em></h2>
            <p>Para la misma cobertura, pagás lo mismo que contratando directamente con PowerMarket.</p>
            <ul>
              <li><span aria-hidden="true">✓</span><div><strong>Certificado de precalificación sin costo</strong><small>Pedilo cuando PowerMarket te precalifique.</small></div></li>
              <li><span aria-hidden="true">✓</span><div><strong>Alquilá donde quieras</strong><small>Tu búsqueda no está limitada a VERLO.</small></div></li>
              <li><span aria-hidden="true">✓</span><div><strong>50% de descuento en el contrato VERLO</strong><small>Si contratás la caución con nosotros y cerrás tu alquiler en VERLO.</small></div></li>
            </ul>
          </aside>
        </div>
      </div>
      <section id="como-funciona" className={styles.how}>
        <h2>Tu garantía, en tres pasos.</h2>
        <div className={styles.steps}>
          <article><h3>Pedí una cotización</h3><p>Contanos cuánto pensás pagar de alquiler y el plazo. No necesitás registrarte ni presentar documentación.</p></article>
          <article><h3>Recibí el presupuesto</h3><p>El broker asociado te envía una cotización orientativa. Si te interesa, verificá tu correo y completá la solicitud.</p></article>
          <article><h3>Completá y contratá</h3><p>Si querés avanzar, presentá el precontrato y la documentación requerida. PowerMarket los revisa y coordina el pago y la emisión.</p></article>
        </div>
      </section>
      <section id="solicitud" className={styles.application}>
        <div className={styles.applicationIntro}>
          <h2>Cotizá tu caución.<br/><em>Sin compromiso.</em></h2>
          <p>Primero te cotizamos. Verificá tu correo únicamente cuando quieras avanzar y seguí la solicitud desde Mi VERLO.</p>
          <p className={styles.privacy}>Tus datos se comparten únicamente con el equipo autorizado para evaluar y gestionar tu caución.</p>
        </div>
        <div className={styles.formWrap}><SoloCaucionPanel view="tenant" publicPage/></div>
      </section>
      <section className={styles.search}>
        <div><h2>¿Todavía estás buscando propiedad?</h2><p>También podés registrar tu búsqueda en VERLO y recibir coincidencias con propietarios. Es opcional y no cambia tu solicitud de caución.</p></div>
        <a href="/permanentes#sumate" className={styles.secondary}>Buscar alquiler en VERLO <span aria-hidden="true">→</span></a>
      </section>
    </main>
    <VerloPublicFooter/>
  </>
}

