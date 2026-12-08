/**
 * A published zone is not a street address. Check only the geographic facts
 * that are explicit in the owner's listing (province and, where unambiguous,
 * city). Never infer or invent a contractual street/number.
 */
const plain = (value: unknown) => String(value || "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-AR")
  .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ")

const provinceAliases: Array<[string, string[]]> = [
  ["Ciudad Autónoma de Buenos Aires", ["ciudad autonoma de buenos aires", "capital federal", "caba"]],
  ["Tierra del Fuego", ["tierra del fuego"]],
  ["Santiago del Estero", ["santiago del estero"]],
  ["Entre Ríos", ["entre rios"]],
  ["Santa Cruz", ["santa cruz"]],
  ["San Luis", ["san luis"]],
  ["San Juan", ["san juan"]],
  ["La Pampa", ["la pampa"]],
  ["La Rioja", ["la rioja"]],
  ["Río Negro", ["rio negro"]],
  ["Buenos Aires", ["provincia de buenos aires", "buenos aires"]],
  ...["Catamarca","Chaco","Chubut","Córdoba","Corrientes","Formosa",
    "Jujuy","Mendoza","Misiones","Neuquén","Salta","Santa Fe","Tucumán"]
    .map(name => [name, [plain(name)]] as [string, string[]]),
]

function provinceOf(value: string): string | null {
  const normalized = plain(value)
  for (const [name, aliases] of provinceAliases) {
    if (aliases.some(alias => normalized.includes(plain(alias)))) return name
  }
  return null
}

export function propertyZoneMismatch(
  publishedZone: string | null | undefined,
  actualCity: string | null | undefined,
  actualProvince: string | null | undefined,
): string | null {
  if (!publishedZone || !actualCity || !actualProvince) return null
  const listingProvince = provinceOf(publishedZone)
  const suppliedProvince = provinceOf(actualProvince)
  if (listingProvince && suppliedProvince && listingProvince !== suppliedProvince)
    return "La provincia del inmueble no coincide con la zona publicada. Revisá la dirección antes de continuar."
  const segments = publishedZone.split(",").map(x => plain(x)).filter(Boolean)
  // Only an explicitly repeated locality is treated as a city, not a
  // neighbourhood (e.g. Olivos within Vicente López).
  const locality = segments.length >= 3 && segments[0] === segments[1] ? segments[0] : null
  if (locality && plain(actualCity) !== locality)
    return "La localidad del inmueble no coincide con la zona publicada. Revisá la dirección antes de continuar."
  return null
}
