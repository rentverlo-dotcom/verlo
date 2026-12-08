"use client"

type Props = {
  counterpartName?: string | null
  monthlyRent?: number | null
  months?: number | null
  verloFee?: number | null
  compact?: boolean
}

const pesos = (value: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency", currency: "ARS", maximumFractionDigits: 0,
  }).format(value)

export default function VisitMomentSavings({
  counterpartName, monthlyRent, months, verloFee = 119000, compact = false,
}: Props) {
  const firstName = (counterpartName || "").trim().split(/\s+/)[0]
  const person = firstName && firstName.length < 45 ? firstName : "la otra parte"
  const rent = Number(monthlyRent)
  // An illustrative 24-month term is never represented as an agreed term.
  const actualMonths = Number.isInteger(months) && Number(months) > 0 ? Number(months) : null
  const illustratedMonths = actualMonths || 24
  const valid = Number.isFinite(rent) && rent > 0 && Number.isFinite(Number(verloFee)) && Number(verloFee) >= 0
  const comparison = valid ? rent * illustratedMonths * 0.05 : null
  const saving = comparison === null ? null : Math.max(0, comparison - Number(verloFee))

  return (
    <div role="note" style={{
      margin: compact ? "12px 0" : "18px 0", border: "1px solid #f3d1dd",
      borderRadius: 18, background: "#fff6f9", padding: compact ? 15 : 20,
      color: "#321b25",
    }}>
      <strong style={{display:"block",fontSize:compact?15:19,marginBottom:10}}>
        ¡Buenas noticias! Ya pueden coordinar la visita 🎉
      </strong>
      <p style={{margin:"0 0 10px",lineHeight:1.55,fontSize:14}}>
        A partir de ahora podés hablar directamente con <strong>{person}</strong> para coordinar la visita a la propiedad.
      </p>
      <p style={{margin:"0 0 10px",lineHeight:1.55,fontSize:14}}>
        Si después de conocerse ambos quieren avanzar con el alquiler, vuelvan a <strong>Mi VERLO</strong> y confirmen que están de acuerdo.
      </p>
      <p style={{margin:"0 0 12px",lineHeight:1.55,fontSize:14}}>
        <strong>Nosotros los guiamos con el contrato, la garantía y las firmas digitales.</strong>
      </p>
      {saving !== null && saving > 0 && (
        <div style={{background:"#fff",borderRadius:13,padding:12,border:"1px solid #efdce4"}}>
          <strong style={{display:"block",color:"#a31157",fontSize:compact?17:21}}>
            Ahorro potencial estimado: {pesos(saving)}
          </strong>
          <div style={{fontSize:13,marginTop:5,lineHeight:1.5}}>
            Comisión hipotética del 5 %: {pesos(comparison!)} · Tarifa VERLO: {pesos(Number(verloFee))}.
          </div>
          <small style={{display:"block",color:"#70636a",marginTop:7,lineHeight:1.4}}>
            Comparación ilustrativa para {illustratedMonths} meses{!actualMonths ? " (plazo supuesto, no acordado)" : ""} y alquiler mensual de {pesos(rent)}.
            No incluye garantía ni otros gastos. El 5 % no es una comisión universal: su aplicación y quién la paga dependen de la jurisdicción y del caso. No implica ahorro garantizado para cada parte.
          </small>
        </div>
      )}
      <p style={{margin:"12px 0 0",fontWeight:700,fontSize:13}}>¡Ya están un paso más cerca!</p>
    </div>
  )
}
