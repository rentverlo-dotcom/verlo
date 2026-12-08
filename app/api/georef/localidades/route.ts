import { sortGeorefApi } from "@/lib/georef/spanish-sort"
import fallback from "@/lib/georef/national-fallback.json"
import { NextResponse } from "next/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  const municipio = new URL(req.url).searchParams.get("municipio") || ""
  const isDepartment = /^dept:\d+$/.test(municipio)
  const validMunicipality = /^\d+$/.test(municipio)
  if (!isDepartment && !validMunicipality)
    return NextResponse.json({ error: "Municipio o departamento inválido", localidades: [] }, {status:400})

  const backup = isDepartment ? fallback.localities.filter(x => x.department === municipio.slice(5)).map(x => ({id:x.id,nombre:x.name,centroide:{lat:x.lat,lon:x.lon}})) : []
  if (backup.length) return NextResponse.json({localidades:sortGeorefApi(backup),source:"national-fallback"})
  const query = new URLSearchParams({
    [isDepartment ? "departamento" : "municipio"]: isDepartment ? municipio.slice(5) : municipio,
    max: "5000",
  })
  try {
    const response = await fetch("https://apis.datos.gob.ar/georef/api/localidades?" + query, {
      signal: AbortSignal.timeout(12000),
      next: { revalidate: 3600 },
    })
    if (!response.ok) throw new Error("Georef " + response.status)
    const data = await response.json()
    if (!Array.isArray(data.localidades) || data.localidades.length === 0)
      return NextResponse.json({ error: "Sin localidades para esta división", localidades: [] }, {status:503})
    return NextResponse.json({ localidades: sortGeorefApi(data.localidades) })
  } catch {
    return NextResponse.json({ error: "No se pudieron cargar las localidades", localidades: [] }, {status:503})
  }
}
