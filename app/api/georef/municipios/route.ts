import { sortGeorefApi } from "@/lib/georef/spanish-sort"
import nationalFallback from "@/lib/georef/national-fallback.json"
import { NextResponse } from "next/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const BASE = "https://apis.datos.gob.ar/georef/api/"

async function queryGeoref(endpoint: string, provinceId: string) {
  const params = new URLSearchParams({ provincia: provinceId, max: "5000" })
  const res = await fetch(BASE + endpoint + "?" + params, {
    signal: AbortSignal.timeout(4500),
    next: { revalidate: 3600 },
  })
  if (!res.ok) throw new Error("georef_" + endpoint + "_" + res.status)
  return res.json()
}

/**
 * Common source for permanent tenants, owners and the owner publishing wizard.
 * Provinces without municipio coverage must use official departamentos instead.
 * Resolve by INDEC province ID, not a long display name.
 */
export async function GET(req: Request) {
  const provided = new URL(req.url).searchParams.get("provincia") || ""
  const provinces: Record<string, string> = {
    "Buenos Aires":"06","Catamarca":"10","Córdoba":"14","Corrientes":"18",
    "Chaco":"22","Chubut":"26","Entre Ríos":"30","Formosa":"34","Jujuy":"38",
    "La Pampa":"42","La Rioja":"46","Mendoza":"50","Misiones":"54",
    "Neuquén":"58","Río Negro":"62","Salta":"66","San Juan":"70","San Luis":"74",
    "Santa Cruz":"78","Santa Fe":"82","Santiago del Estero":"86",
    "Tucumán":"90","Tierra del Fuego":"94",
    "Tierra del Fuego, Antártida e Islas del Atlántico Sur":"94",
  }
  const provinceId = /^\d{2}$/.test(provided) ? provided : provinces[provided]
  if (!provinceId) return NextResponse.json({ error: "Provincia inválida", municipios: [] }, {status:400})

  try {
    // In many provinces municipalities are present; in others the canonical
    // unit containing a locality is a department. Don't hardcode 2-3 provinces.
    const [towns, departments] = await Promise.allSettled([
      queryGeoref("municipios", provinceId),
      queryGeoref("departamentos", provinceId),
    ])
    const municipios = towns.status === "fulfilled" && Array.isArray(towns.value?.municipios)
      ? towns.value.municipios : []
    const departamentos = departments.status === "fulfilled" && Array.isArray(departments.value?.departamentos)
      ? departments.value.departamentos : []

    if (municipios.length) {
      return NextResponse.json({ municipios: sortGeorefApi(municipios), source: "municipios" })
    }
    if (departamentos.length) {
      return NextResponse.json({
        municipios: sortGeorefApi(departamentos.map((d: {id: string | number; nombre: string}) =>
          ({ id: "dept:" + String(d.id), nombre: d.nombre }))),
        source: "departamentos",
      })
    }

    // National census-based fallback: keep intake usable during Georef outages.
    const backup = nationalFallback.departments
      .filter(unit => unit.province === provinceId)
      .map(unit => ({ id: "dept:" + unit.id, nombre: unit.name }))
    if (backup.length) return NextResponse.json({ municipios: sortGeorefApi(backup), source: "national-fallback" })
    return NextResponse.json({ error: "Sin divisiones verificadas para la provincia", municipios: [] }, {status:503})
  } catch {
    const backup = nationalFallback.departments.filter(unit => unit.province === provinceId)
      .map(unit => ({ id: "dept:" + unit.id, nombre: unit.name }))
    if (backup.length) return NextResponse.json({ municipios: sortGeorefApi(backup), source: "national-fallback" })
    return NextResponse.json({ error: "Servicio de localidades no disponible", municipios: [] }, {status:503})
  }
}
