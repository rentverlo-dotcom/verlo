import VerloBrand from '@/components/VerloBrand'
import VerloPublicFooter from '@/components/VerloPublicFooter'
import SoloCaucionPanel from '@/components/solo-caucion/SoloCaucionPanel'
import styles from '@/components/solo-caucion/SoloCaucion.module.css'
export const metadata={title:'Solo caución | VERLO',description:'¿Ya encontraste tu alquiler? Solicitá tu caución con PowerMarket sin contratar el contrato de VERLO.'}
export default function CaucionPage(){
  return <><main className={styles.page}><div className={styles.container}><nav><a href="/permanentes"><VerloBrand/></a><a href="/mi-verlo">Mi VERLO</a></nav><section className={styles.panel}><span className={styles.badge}>Seguro de caución</span><h1 style={{marginTop:14}}>¿Ya encontraste dónde alquilar?</h1><p>Solicitá tu seguro de caución con PowerMarket aunque hayas conseguido la propiedad por fuera de VERLO.</p><p>Sin generar una búsqueda, un match ni un contrato VERLO. PowerMarket analiza la solicitud y te informa la cotización.</p></section><SoloCaucionPanel view="tenant" publicPage/></div></main><VerloPublicFooter/></>
}
