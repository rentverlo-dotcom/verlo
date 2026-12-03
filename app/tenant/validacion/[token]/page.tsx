"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import VerloBrand from "@/components/VerloBrand"

// All identity checks are performed through Signatura.
// This legacy URL is kept only to redirect existing bookmarks.
export default function TenantValidationLegacyRedirect() {
  const router = useRouter()
  useEffect(() => { router.replace("/mi-verlo") }, [router])
  return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",padding:24}}>
    <section style={{textAlign:"center"}}>
      <VerloBrand />
      <p>La validación de identidad se realiza con Signatura desde Mi VERLO.</p>
      <a href="/mi-verlo">Ir a Mi VERLO</a>
    </section>
  </main>
}
