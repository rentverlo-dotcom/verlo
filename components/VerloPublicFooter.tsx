import VerloBrand from "@/components/VerloBrand"
import styles from "./VerloPublicFooter.module.css"

const CONTACT_HREF = "https://mail.zoho.com/zm/#compose?to=hola@verlo.lat&subject=Consulta%20Verlo"

export default function VerloPublicFooter() {
  return (
    <div className={styles.backdrop}>
      <footer className={styles.footer}>
        <div className={`${styles.container} ${styles["footer-inner"]}`}>
          <div className={styles["footer-brand"]}>
            <VerloBrand
              width={86}
            />

            <p>
              Alquiler directo, seguro y sin comisión.
            </p>
          </div>

          <nav className={styles["footer-links"]}>
            <a href="/alquileres">
              Alquileres por ciudad
            </a>

            <a href="/terminos">
              Términos y condiciones
            </a>

            <a href="/privacidad">
              Política de privacidad
            </a>

            <a
              href={
                CONTACT_HREF
              }
              target="_blank"
              rel="noopener noreferrer"
            >
              Contacto
            </a>
          </nav>
        </div>
      </footer>
    </div>
  )
}
