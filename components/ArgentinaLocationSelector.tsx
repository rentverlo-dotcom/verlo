"use client"

import { sortGeorefNames } from "@/lib/georef/spanish-sort"
import { useEffect, useMemo, useState } from "react"

type Mode = "single" | "multi"

type LocationItem = {
  provinceId: string
  provinceName: string
  municipalityId: string
  municipalityName: string
  localityId: string
  localityName: string
  latitude: number | null
  longitude: number | null
  key: string
  label: string
}

type Props = {
  mode?: Mode
  labelName: string
  keyName: string
  dataName?: string
  className?: string
  initialSeoSlug?: string
}

const ARG_PROVINCES = [
  { id: "02", name: "Ciudad Autónoma de Buenos Aires" },
  { id: "06", name: "Buenos Aires" },
  { id: "10", name: "Catamarca" },
  { id: "22", name: "Chaco" },
  { id: "26", name: "Chubut" },
  { id: "14", name: "Córdoba" },
  { id: "18", name: "Corrientes" },
  { id: "30", name: "Entre Ríos" },
  { id: "34", name: "Formosa" },
  { id: "38", name: "Jujuy" },
  { id: "42", name: "La Pampa" },
  { id: "46", name: "La Rioja" },
  { id: "50", name: "Mendoza" },
  { id: "54", name: "Misiones" },
  { id: "58", name: "Neuquén" },
  { id: "62", name: "Río Negro" },
  { id: "66", name: "Salta" },
  { id: "70", name: "San Juan" },
  { id: "74", name: "San Luis" },
  { id: "78", name: "Santa Cruz" },
  { id: "82", name: "Santa Fe" },
  { id: "86", name: "Santiago del Estero" },
  { id: "90", name: "Tucumán" },
  { id: "94", name: "Tierra del Fuego, Antártida e Islas del Atlántico Sur" },
]

const CABA_MUNICIPALITY = {
  id: "caba",
  name: "Ciudad Autónoma de Buenos Aires",
}

const CABA_BARRIOS = [
  "Agronomía","Almagro","Balvanera","Barracas","Belgrano","Boedo","Caballito",
  "Chacarita","Coghlan","Colegiales","Constitución","Flores","Floresta","La Boca",
  "La Paternal","Liniers","Mataderos","Monte Castro","Monserrat","Nueva Pompeya",
  "Núñez","Palermo","Parque Avellaneda","Parque Chacabuco","Parque Chas",
  "Parque Patricios","Puerto Madero","Recoleta","Retiro","Saavedra","San Cristóbal",
  "San Nicolás","San Telmo","Vélez Sarsfield","Versalles","Villa Crespo",
  "Villa del Parque","Villa Devoto","Villa General Mitre","Villa Lugano","Villa Luro",
  "Villa Ortúzar","Villa Pueyrredón","Villa Real","Villa Riachuelo","Villa Santa Rita",
  "Villa Soldati","Villa Urquiza",
].map((name) => ({ id: name, name }))

function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

export default function ArgentinaLocationSelector({
  mode = "single",
  labelName,
  keyName,
  dataName,
  className = "",
  initialSeoSlug,
}: Props) {
  const [seoLocation, setSeoLocation] = useState<LocationItem | null>(null)
  const [provinceId, setProvinceId] = useState("")
  const [municipalityId, setMunicipalityId] = useState("")
  const [localityId, setLocalityId] = useState("")
  const [municipalities, setMunicipalities] = useState<any[]>([])
  const [localities, setLocalities] = useState<any[]>([])
  const [selected, setSelected] = useState<LocationItem[]>([])
  const [loadingMunicipalities, setLoadingMunicipalities] = useState(false)
  const [loadingLocalities, setLoadingLocalities] = useState(false)
  const [locationError, setLocationError] = useState("")

  const province = useMemo(
    () => ARG_PROVINCES.find((item) => item.id === provinceId) || null,
    [provinceId]
  )

  const municipality = useMemo(
    () => municipalities.find((item) => String(item.id) === String(municipalityId)) || null,
    [municipalities, municipalityId]
  )

  const locality = useMemo(
    () => localities.find((item) => String(item.id) === String(localityId)) || null,
    [localities, localityId]
  )

  // Resolve SEO location to the same canonical Georef key that is written to lead_neighborhoods.
  // No lead is submitted before the visitor confirms the existing form.
  useEffect(() => {
    if (!initialSeoSlug) return
    let cancelled = false
    fetch(`/api/georef/seo-location?zona=${encodeURIComponent(initialSeoSlug)}`)
      .then(async response => response.ok ? response.json() : null)
      .then(data => {
        if (cancelled || !data?.ok || !data.location) return
        const item = data.location as LocationItem
        if (!item.provinceId || !item.municipalityId || !item.localityId || !item.key) return
        setSeoLocation(item)
        // Keep the canonical location in hidden fields while the existing
        // province/municipality/locality controls load asynchronously.
        setSelected([item])
        setProvinceId(item.provinceId)
      })
      .catch(() => {
        // If Georef cannot resolve it unambiguously, require manual selection.
      })
    return () => { cancelled = true }
  }, [initialSeoSlug])

  useEffect(() => {
    if (!seoLocation || provinceId !== seoLocation.provinceId) return
    if (municipalities.some(item => String(item.id) === seoLocation.municipalityId)) {
      setMunicipalityId(seoLocation.municipalityId)
    }
  }, [seoLocation, provinceId, municipalities])

  useEffect(() => {
    if (!seoLocation || municipalityId !== seoLocation.municipalityId) return
    if (localities.some(item => String(item.id) === seoLocation.localityId)) {
      setLocalityId(seoLocation.localityId)
      setSeoLocation(null)
    }
  }, [seoLocation, municipalityId, localities])

  useEffect(() => {
    let cancelled = false
    setMunicipalityId("")
    setLocalityId("")
    setMunicipalities([])
    setLocalities([])
    setLocationError("")
    if (!provinceId || !province) return

    if (provinceId === "02") {
      setMunicipalities([CABA_MUNICIPALITY])
      setMunicipalityId(CABA_MUNICIPALITY.id)
      setLocalities(sortGeorefNames(CABA_BARRIOS))
      return
    }

    setLoadingMunicipalities(true)
    const controller = new AbortController()
    fetch(`/api/georef/municipios?provincia=${encodeURIComponent(province.id)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok || !Array.isArray(data.municipios) || data.municipios.length === 0)
          throw new Error("No pudimos cargar los municipios y departamentos. Volvé a elegir la provincia.")
        return data
      })
      .then(data => {
        if (cancelled) return
        setMunicipalities(sortGeorefNames(data.municipios.map((item: {id: string | number; nombre: string}) => ({
          id: String(item.id),
          name: item.nombre,
        }))))
      })
      .catch(error => {
        if (cancelled || error?.name === "AbortError") return
        setMunicipalities([])
        setLocationError(error instanceof Error ? error.message : "No pudimos cargar las localidades.")
      })
      .finally(() => { if (!cancelled) setLoadingMunicipalities(false) })
    return () => { cancelled = true; controller.abort() }
  }, [provinceId])

  useEffect(() => {
    let cancelled = false
    setLocalityId("")
    setLocalities([])
    setLocationError("")
    if (!municipalityId) return

    if (provinceId === "02" && municipalityId === CABA_MUNICIPALITY.id) {
      setLocalities(sortGeorefNames(CABA_BARRIOS))
      return
    }

    setLoadingLocalities(true)
    const controller = new AbortController()
    fetch(`/api/georef/localidades?municipio=${encodeURIComponent(municipalityId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok || !Array.isArray(data.localidades) || data.localidades.length === 0)
          throw new Error("No pudimos cargar las localidades. Volvé a elegir el municipio o departamento.")
        return data
      })
      .then(data => {
        if (cancelled) return
        setLocalities(sortGeorefNames(data.localidades.map((item: any) => ({
          id: String(item.id),
          name: item.nombre,
          latitude: typeof item?.centroide?.lat === "number" ? item.centroide.lat : null,
          longitude: typeof item?.centroide?.lon === "number" ? item.centroide.lon : null,
        }))))
      })
      .catch(error => {
        if (cancelled || error?.name === "AbortError") return
        setLocalities([])
        setLocationError(error instanceof Error ? error.message : "No pudimos cargar las localidades.")
      })
      .finally(() => { if (!cancelled) setLoadingLocalities(false) })
    return () => { cancelled = true; controller.abort() }
  }, [municipalityId, provinceId])

  function buildCurrentLocation(): LocationItem | null {
    if (!province || !municipality || !locality) return null

    const key =
      provinceId === "02"
        ? `ar:02:caba:${normalizeText(locality.name)}`
        : `ar:${provinceId}:${municipality.id}:${locality.id}`

    return {
      provinceId,
      provinceName: province.name,
      municipalityId: String(municipality.id),
      municipalityName: municipality.name,
      localityId: String(locality.id),
      localityName: locality.name,
      latitude:
        typeof locality.latitude === "number"
          ? locality.latitude
          : null,
      longitude:
        typeof locality.longitude === "number"
          ? locality.longitude
          : null,
      key,
      label:
        provinceId === "02"
          ? `${locality.name}, CABA`
          : `${locality.name}, ${municipality.name}, ${province.name}`,
    }
  }

  function commitCurrent() {
    const item = buildCurrentLocation()
    if (!item) return

    setSelected((current) => {
      if (mode === "single") return [item]
      if (current.some((existing) => existing.key === item.key)) return current
      return [...current, item]
    })
  }

  // Selecting a locality commits it immediately in both single and multi mode.
  // Multi mode retains every confirmed zone as a chip. The additional-zone
  // button is optional and never determines whether a zone is saved.
  useEffect(() => {
    if (seoLocation) return
    const item = buildCurrentLocation()
    if (!item) {
      if (mode === "single") setSelected([])
      return
    }
    setSelected(current => {
      if (mode === "single") {
        return current.length === 1 && current[0].key === item.key ? current : [item]
      }
      if (current.some(existing => existing.key === item.key)) return current
      return [...current, item]
    })
  }, [mode, seoLocation, provinceId, municipalityId, localityId, province, municipality, locality])

  return (
    <div className={className}>
      <div className="row">
        <select
          className="select"
          value={provinceId}
          onChange={(event) => { setSeoLocation(null); if (mode === "single") setSelected([]); setProvinceId(event.target.value) }}
          required={mode === "single" || selected.length === 0}
        >
          <option value="">Provincia</option>
          {sortGeorefNames(ARG_PROVINCES).map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>

        {provinceId !== "02" && (
        <select
          className="select"
          value={municipalityId}
          onChange={(event) => { setSeoLocation(null); if (mode === "single") setSelected([]); setMunicipalityId(event.target.value) }}
          disabled={!provinceId || loadingMunicipalities}
          required={mode === "single" || selected.length === 0}
        >
          <option value="">
            {loadingMunicipalities ? "Cargando..." : "Municipio / partido"}
          </option>
          {municipalities.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        )}
      </div>

      <div className="row">
        <select
          className="select"
          value={localityId}
          onChange={(event) => { setSeoLocation(null); if (mode === "single") setSelected([]); setLocalityId(event.target.value) }}
          disabled={!municipalityId || loadingLocalities}
          required={mode === "single" || selected.length === 0}
        >
          <option value="">
            {loadingLocalities ? "Cargando..." : provinceId === "02" ? "Barrio" : "Localidad / barrio"}
          </option>
          {localities.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>

        {mode === "multi" ? (
          <button
            type="button"
            className="select"
            onClick={() => {
              // Keep all saved chips; reset only the controls for an optional
              // additional location.
              setSeoLocation(null)
              setProvinceId("")
              setMunicipalityId("")
              setLocalityId("")
            }}
            disabled={selected.length === 0}
            style={{ cursor: selected.length ? "pointer" : "not-allowed", fontWeight: 900 }}
          >
            Sumar otra zona
          </button>
        ) : (
          <div />
        )}
      </div>

      {mode === "multi" && (
        <p style={{ fontSize: 13, marginTop: 8, fontWeight: 650 }}>
          {selected.length > 0
            ? `${selected.length} zona${selected.length === 1 ? "" : "s"} seleccionada${selected.length === 1 ? "" : "s"} y guardada${selected.length === 1 ? "" : "s"}. Podés sumar otras si querés.`
            : "Elegí una localidad o barrio: se guardará automáticamente."}
        </p>
      )}

      {locationError && (
        <p role="alert" style={{ color: "#b91c1c", fontSize: 13, fontWeight: 700, marginTop: 8 }}>
          {locationError}
        </p>
      )}

      {selected.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {selected.map((item) => (
            <span
              key={item.key}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                borderRadius: 999,
                padding: "8px 12px",
                background: "rgba(242,168,169,.24)",
                fontSize: 13,
                fontWeight: 850,
              }}
            >
              {item.label}
              {mode === "multi" && (
                <button
                  type="button"
                  onClick={() =>
                    setSelected((current) =>
                      current.filter((selectedItem) => selectedItem.key !== item.key)
                    )
                  }
                  style={{ border: 0, background: "transparent", cursor: "pointer", fontWeight: 950 }}
                  aria-label={`Quitar ${item.label}`}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {selected.map((item) => (
        <span key={`hidden-${item.key}`}>
          <input type="hidden" name={labelName} value={item.label} />
          <input type="hidden" name={keyName} value={item.key} />
        </span>
      ))}

      {dataName && (
        <input type="hidden" name={dataName} value={JSON.stringify(selected)} />
      )}
    </div>
  )
}
