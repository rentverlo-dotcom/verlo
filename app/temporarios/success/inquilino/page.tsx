import type { Metadata } from "next"
import { Suspense } from "react"
import TemporarySuccess from "../TemporarySuccess"

export const metadata: Metadata = { title: "VERLO Temporarios | inquilino", robots: { index: false, follow: false } }

export default function Page() {
  return <Suspense fallback={<main aria-busy="true">Cargando confirmación de VERLO…</main>}><TemporarySuccess role="tenant" /></Suspense>
}
