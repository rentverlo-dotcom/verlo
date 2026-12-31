import { notifyDirectReady } from "@/lib/direct-contact/notify-ready"
import { DIRECT_CONTACT_ENABLED, CONTACT_CONSENT_VERSION } from "@/lib/direct-contact/flow"
import { signCaucionLead } from "@/lib/powermarket/lead-token"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { sendMetaCapiLead } from "@/lib/meta/capi"
import { isDeferredOwnerConversion, ownerConversionEventId } from "@/lib/meta/owner-conversion"
import { takeLeadIntakeRateSlot } from "@/lib/security/lead-intake-rate-limit"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type OwnerLeadRow = {
  id: string
  email: string | null
  phone_normalized: string | null
  neighborhood_slug: string | null
  property_type: string | null
  property_rooms: string | null
  approx_price_number: number | null
  availability_status: string | null
  accepted_income_proof_types: string[] | null
  min_income_ratio: number | null
  accepted_guarantee_types: string[] | null
  lead_quality: string | null
}

type TenantLeadRow = {
  id: string
  email: string | null
  phone_normalized: string | null
  neighborhood_slugs: string[] | null
  desired_property_type: string | null
  desired_property_types: string[] | null
  desired_rooms: string | null
  budget_max: number | null
  move_timing: string | null
  income_proof_type: string | null
  income_range: string | null
  income_max: number | null
  guarantee_types: string[] | null
  lead_quality: string | null
}

type MatchRow = {
  tenant_lead_id: string
  owner_lead_id: string
  status: string
  score: number
  income_proof_ok: boolean | null
  income_amount_ok: boolean | null
  guarantee_ok: boolean | null
  prequalified: boolean
  reasons: Record<string, unknown>
}

type SupabaseAdminClient = {
  from: (table: string) => any
}

type NeighborhoodLocation = {
  neighborhood_label: string
  neighborhood_slug: string
  province_id: string | null
  province_name: string | null
  municipality_id: string | null
  municipality_name: string | null
  locality_id: string | null
  locality_name: string | null
  latitude: number | null
  longitude: number | null
  geo_key: string | null
}

type MatchableLead = {
  id: string
  email: string
  role: string
  intent: string
  phone_normalized: string

  neighborhood_slugs: string[]
  neighborhood_slug: string | null

  desired_property_type: string | null
  desired_property_types: string[] | null
  property_type: string | null

  desired_rooms: string | null
  property_rooms: string | null

  budget_max: number | null
  approx_price_number: number | null

  move_timing: string | null
  availability_status: string | null

  income_proof_type: string | null
  income_range: string | null
  income_max: number | null
  guarantee_types: string[]

  accepted_income_proof_types: string[]
  min_income_ratio: number | null
  accepted_guarantee_types: string[]
}

function clean(value: unknown) {
  return String(value || "").trim()
}

function isAutomatedTestEmail(
  value: unknown
) {
  return clean(value)
    .toLowerCase()
    .endsWith("@example.com")
}

async function postInternal(
  request: NextRequest,
  path: string,
  body: Record<
    string,
    unknown
  >
) {
  const response =
    await fetch(
      new URL(
        path,
        request.url
      ),
      {
        method:
          "POST",

        headers: {
          "Content-Type":
            "application/json",
        },

        body:
          JSON.stringify(
            body
          ),

        cache:
          "no-store",
      }
    )

  const data =
    await response
      .json()
      .catch(
        () => null
      )

  return {
    ok:
      response.ok &&
      data?.ok !==
        false,

    status:
      response.status,

    data,
  }
}


function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "")

  if (!digits) return ""

  if (digits.startsWith("549")) return digits

  if (digits.startsWith("54")) {
    const withoutCountry = digits.slice(2)

    if (withoutCountry.startsWith("9")) return digits

    return `549${withoutCountry}`
  }

  if (digits.startsWith("0")) {
    const withoutZero = digits.replace(/^0+/, "")
    return `549${withoutZero}`
  }

  if (digits.startsWith("11")) return `549${digits}`

  return digits
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function isValidPhone(phone: string) {
  const digits = phone.replace(/\D/g, "")
  return digits.length >= 8 && digits.length <= 15
}

function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

type TimingBucket = "0_3_months" | "6_plus_months"

function normalizeTimingBucket(
  value: string | null
): TimingBucket | null {
  if (!value) return null

  const normalized =
    normalizeText(value)

  const shortWindow =
    new Set([
      normalizeText("Ahora"),
      normalizeText(
        "En 1 a 3 meses"
      ),
      normalizeText(
        "Estoy buscando ahora"
      ),
      normalizeText(
        "Me quiero mudar en 1-3 meses"
      ),
      normalizeText(
        "Disponible ahora"
      ),
      normalizeText(
        "Disponible pronto"
      ),
    ])

  const longWindow =
    new Set([
      normalizeText(
        "En 6 meses o más"
      ),
      normalizeText(
        "Me quiero mudar más adelante"
      ),
    ])

  if (
    shortWindow.has(
      normalized
    )
  ) {
    return "0_3_months"
  }

  if (
    longWindow.has(
      normalized
    )
  ) {
    return "6_plus_months"
  }

  return null
}

function isTimingCompatible(
  tenantTiming: string | null,
  ownerTiming: string | null
) {
  const tenantBucket =
    normalizeTimingBucket(
      tenantTiming
    )

  const ownerBucket =
    normalizeTimingBucket(
      ownerTiming
    )

  if (
    !tenantBucket ||
    !ownerBucket
  ) {
    return false
  }

  return (
    tenantBucket ===
    ownerBucket
  )
}

function parseMoney(
  value: string
) {
  const cleanValue =
    value
      .toLowerCase()
      .replace(/\s/g, "")
      .replace(/\$/g, "")
      .replace(/ars/g, "")
      .replace(/pesos/g, "")
      .replace(/\./g, "")
      .replace(/,/g, ".")

  if (!cleanValue) {
    return null
  }

  const match =
    cleanValue.match(
      /\d+(\.\d+)?/
    )

  if (!match) {
    return null
  }

  const number =
    Number(match[0])

  if (
    !Number.isFinite(
      number
    )
  ) {
    return null
  }

  if (
    cleanValue.includes(
      "k"
    )
  ) {
    return number * 1000
  }

  return number
}

function budgetRangeToMax(
  value: string | null
): number | null {
  switch (value) {
    case "hasta-500000":
      return 500000

    case "500001-700000":
      return 700000

    case "700001-900000":
      return 900000

    case "900001-1200000":
      return 1200000

    case "1200001-1500000":
      return 1500000

    case "1500001-2000000":
      return 2000000

    case "2000000-plus":
      return 999999999

    default:
      return null
  }
}

function incomeRangeToMax(
  value: string | null
): number | null {
  switch (value) {
    case "0-500000":
      return 500000

    case "500001-1000000":
      return 1000000

    case "1000001-1500000":
      return 1500000

    case "1500001-2000000":
      return 2000000

    case "2000001-3000000":
      return 3000000

    case "3000001-plus":
      return 999999999

    default:
      return null
  }
}

function parseLocationItems(
  value: unknown
) {
  const raw =
    typeof value === "string"
      ? (() => {
          try {
            return JSON.parse(
              value
            )
          } catch {
            return []
          }
        })()
      : value

  if (
    !Array.isArray(
      raw
    )
  ) {
    return []
  }

  return raw
    .map(
      (
        item: any
      ) => ({
        provinceId:
          clean(
            item?.provinceId
          ),
        provinceName:
          clean(
            item?.provinceName
          ),
        municipalityId:
          clean(
            item?.municipalityId
          ),
        municipalityName:
          clean(
            item?.municipalityName
          ),
        localityId:
          clean(
            item?.localityId
          ),
        localityName:
          clean(
            item?.localityName
          ),
        latitude:
          Number.isFinite(
            Number(
              item?.latitude
            )
          )
            ? Number(
                item.latitude
              )
            : null,
        longitude:
          Number.isFinite(
            Number(
              item?.longitude
            )
          )
            ? Number(
                item.longitude
              )
            : null,
        key:
          clean(
            item?.key
          ),
        label:
          clean(
            item?.label
          ),
      })
    )
    .filter(
      (
        item
      ) =>
        item.key &&
        item.label
    )
}

async function enrichLocationItems(
  items:
    ReturnType<
      typeof parseLocationItems
    >
) {
  return Promise.all(
    items.map(
      async (
        item
      ) => {
        if (
          item.latitude !=
            null &&
          item.longitude !=
            null
        ) {
          return item
        }

        if (
          !item.localityId ||
          item.provinceId ===
            "02"
        ) {
          return item
        }

        try {
          const response =
            await fetch(
              `https://apis.datos.gob.ar/georef/api/localidades?id=${encodeURIComponent(
                item.localityId
              )}&campos=id,nombre,centroide&max=1`,
              {
                cache:
                  "no-store",
              }
            )

          if (
            !response.ok
          ) {
            return item
          }

          const data =
            await response
              .json()
              .catch(
                () => null
              )

          const locality =
            data
              ?.localidades
              ?.[0]

          const latitude =
            Number(
              locality
                ?.centroide
                ?.lat
            )

          const longitude =
            Number(
              locality
                ?.centroide
                ?.lon
            )

          if (
            !Number.isFinite(
              latitude
            ) ||
            !Number.isFinite(
              longitude
            )
          ) {
            return item
          }

          return {
            ...item,

            latitude,

            longitude,
          }
        } catch (
          error
        ) {
          console.error(
            "georef locality enrichment error:",
            {
              localityId:
                item.localityId,
              error,
            }
          )

          return item
        }
      }
    )
  )
}

function toStringArray(
  value: unknown
) {
  if (
    Array.isArray(value)
  ) {
    return value
      .map(
        (item) =>
          clean(item)
      )
      .filter(Boolean)
  }

  const text =
    clean(value)

  if (!text) {
    return []
  }

  return text
    .split(",")
    .map(
      (item) =>
        item.trim()
    )
    .filter(Boolean)
}

function getLeadTags(
  data: {
    role: string
    intent: string
    availability_status?:
      string | null
    move_timing?:
      string | null
    renewal_role?:
      string | null
    source?:
      string | null
  }
) {
  const tags =
    new Set<string>()

  tags.add(
    "verlo_lead"
  )

  if (
    data.source ===
    "verlo_home"
  ) {
    tags.add(
      "verlo_home"
    )
  }

  if (
    data.source ===
    "verlo_propietarios"
  ) {
    tags.add(
      "verlo_propietarios"
    )
  }

  if (
    data.source ===
    "pagedeprueba"
  ) {
    tags.add(
      "verlo_pagedeprueba"
    )
  }

  if (
    data.role ===
    "owner"
  ) {
    tags.add(
      "verlo_owner"
    )
  }

  if (
    data.role ===
    "tenant"
  ) {
    tags.add(
      "verlo_tenant"
    )
  }

  if (
    data.role ===
    "both"
  ) {
    tags.add(
      "verlo_owner"
    )

    tags.add(
      "verlo_tenant"
    )
  }

  if (
    data.intent ===
    "owner_new_listing"
  ) {
    tags.add(
      "verlo_owner_new_listing"
    )
  }

  if (
    data.intent ===
    "tenant_search"
  ) {
    tags.add(
      "verlo_tenant_search"
    )
  }

  if (
    data.intent ===
    "contract_renewal"
  ) {
    tags.add(
      "verlo_contract_renewal"
    )
  }

  if (
    data.intent ===
      "contract_renewal" &&
    data.renewal_role ===
      "owner"
  ) {
    tags.add(
      "renewal_owner"
    )
  }

  if (
    data.intent ===
      "contract_renewal" &&
    data.renewal_role ===
      "tenant"
  ) {
    tags.add(
      "renewal_tenant"
    )
  }

  return Array.from(tags)
}

function isPropertyTypeCompatible(
  tenantType: string | null,
  ownerType: string | null,
  tenantTypes?: string[] | null
) {
  if (tenantTypes?.length) return Boolean(ownerType && tenantTypes.some(type=>normalizeText(type)===normalizeText(ownerType)))
  if (
    !tenantType ||
    !ownerType
  ) {
    return true
  }

  return (
    normalizeText(
      tenantType
    ) ===
    normalizeText(
      ownerType
    )
  )
}

function isRoomsCompatible(
  tenantRooms: string | null,
  ownerRooms: string | null
) {
  if (
    !tenantRooms ||
    !ownerRooms
  ) {
    return true
  }

  return (
    normalizeText(
      tenantRooms
    ) ===
    normalizeText(
      ownerRooms
    )
  )
}

function isPriceCompatible(
  budgetMax: number | null,
  ownerPrice: number | null
) {
  if (
    !budgetMax ||
    !ownerPrice
  ) {
    return true
  }

  return (
    ownerPrice <=
    budgetMax
  )
}

function isIncomeProofCompatible(
  tenantProof: string | null,
  acceptedProofs:
    string[] | null
): boolean | null {
  if (
    !tenantProof ||
    !acceptedProofs ||
    acceptedProofs.length ===
      0
  ) {
    return null
  }

  if (
    tenantProof ===
    "none"
  ) {
    return false
  }

  if (
    acceptedProofs.includes(
      "any"
    )
  ) {
    return true
  }

  return acceptedProofs.includes(
    tenantProof
  )
}

function isIncomeAmountCompatible(
  tenantIncomeMax:
    number | null,
  ownerPrice:
    number | null,
  minIncomeRatio:
    number | null
): boolean | null {
  if (
    !tenantIncomeMax ||
    !ownerPrice ||
    !minIncomeRatio
  ) {
    return null
  }

  return (
    tenantIncomeMax >=
    ownerPrice *
      minIncomeRatio
  )
}

function isGuaranteeCompatible(
  tenantGuarantees:
    string[] | null,
  acceptedGuarantees:
    string[] | null
): boolean | null {
  if (
    !tenantGuarantees ||
    tenantGuarantees.length ===
      0 ||
    !acceptedGuarantees ||
    acceptedGuarantees.length ===
      0
  ) {
    return null
  }

  const realTenantGuarantees =
    tenantGuarantees.filter(
      (value) =>
        value !==
        "none"
    )

  if (
    realTenantGuarantees.length ===
    0
  ) {
    return false
  }

  if (
    acceptedGuarantees.includes(
      "any"
    )
  ) {
    return true
  }

  return realTenantGuarantees.some(
    (guarantee) =>
      acceptedGuarantees.includes(
        guarantee
      )
  )
}

function calculateMatchScore(
  data: {
    neighborhoodOk:
      boolean
    typeOk:
      boolean
    roomsOk:
      boolean
    priceOk:
      boolean
    incomeProofOk:
      boolean | null
    incomeAmountOk:
      boolean | null
    guaranteeOk:
      boolean | null
  }
) {
  let score = 0

  if (
    data.neighborhoodOk
  ) {
    score += 40
  }

  if (
    data.typeOk
  ) {
    score += 15
  }

  if (
    data.roomsOk
  ) {
    score += 15
  }

  if (
    data.priceOk
  ) {
    score += 10
  }

  if (
    data.incomeProofOk ===
    true
  ) {
    score += 5
  }

  if (
    data.incomeAmountOk ===
    true
  ) {
    score += 10
  }

  if (
    data.guaranteeOk ===
    true
  ) {
    score += 5
  }

  return score
}

async function upsertLeadMatches({
  supabaseAdmin,
  matches,
}: {
  supabaseAdmin:
    SupabaseAdminClient
  matches:
    MatchRow[]
}) {
  if (
    matches.length ===
    0
  ) {
    return {
      ok: true,
      created: 0,
      match_ids:
        [] as string[],
    }
  }

  const {
    data:
      insertedMatches,
    error,
  } =
    await supabaseAdmin
      .from(
        "lead_matches"
      )
      .upsert(
        matches,
        {
          onConflict:
            "tenant_lead_id,owner_lead_id",

          ignoreDuplicates:
            true,
        }
      )
      .select(
        "id"
      )

  if (
    error
  ) {
    console.error(
      "lead match insert error:",
      error
    )

    return {
      ok: false,
      created: 0,

      match_ids:
        [] as string[],

      error:
        error.message,
    }
  }

  const matchIds =
    (
      insertedMatches ||
      []
    )
      .map(
        (
          row: {
            id?: unknown
          }
        ) =>
          clean(
            row.id
          )
      )
      .filter(
        Boolean
      )

  return {
    ok: true,

    created:
      matchIds.length,

    match_ids:
      matchIds,
  }
}

function buildLeadNeighborhoodRows({
  leadId,
  intent,
  neighborhoodLabels,
  neighborhoodSlugs,
  neighborhoodSlug,
  zone,
  locationItems,
}: {
  leadId:
    string
  intent:
    string
  neighborhoodLabels:
    string[]
  neighborhoodSlugs:
    string[]
  neighborhoodSlug:
    string | null
  zone:
    string | null
  locationItems:
    ReturnType<
      typeof parseLocationItems
    >
}) {
  const locationByKey =
    new Map(
      locationItems.map(
        (
          item
        ) => [
          item.key,
          item,
        ]
      )
    )

  function buildRow(
    slug: string,
    label: string,
    context:
      | "tenant_search"
      | "owner_property",
    position: number
  ) {
    const location =
      locationByKey.get(
        slug
      ) ||
      null

    return {
      lead_id:
        leadId,

      context,

      neighborhood_label:
        label ||
        slug,

      neighborhood_slug:
        slug,

      position,

      province_id:
        location
          ?.provinceId ||
        null,

      province_name:
        location
          ?.provinceName ||
        null,

      municipality_id:
        location
          ?.municipalityId ||
        null,

      municipality_name:
        location
          ?.municipalityName ||
        null,

      locality_id:
        location
          ?.localityId ||
        null,

      locality_name:
        location
          ?.localityName ||
        null,

      latitude:
        location
          ?.latitude ??
        null,

      longitude:
        location
          ?.longitude ??
        null,

      geo_key:
        location
          ?.key ||
        null,
    }
  }

  const rows =
    intent ===
    "tenant_search"
      ? neighborhoodSlugs.map(
          (
            slug,
            index
          ) =>
            buildRow(
              slug,
              neighborhoodLabels[
                index
              ] ||
                slug,
              "tenant_search",
              index
            )
        )
      : intent ===
          "owner_new_listing" &&
        neighborhoodSlug
        ? [
            buildRow(
              neighborhoodSlug,
              neighborhoodLabels[
                0
              ] ||
                zone ||
                neighborhoodSlug,
              "owner_property",
              0
            ),
          ]
        : []


  return rows
}

async function insertLeadNeighborhoods({
  supabaseAdmin,
  leadId,
  intent,
  neighborhoodLabels,
  neighborhoodSlugs,
  neighborhoodSlug,
  zone,
  locationItems,
}: {
  supabaseAdmin: SupabaseAdminClient
  leadId: string
  intent: string
  neighborhoodLabels: string[]
  neighborhoodSlugs: string[]
  neighborhoodSlug: string | null
  zone: string | null
  locationItems: ReturnType<typeof parseLocationItems>
}) {
  const rows = buildLeadNeighborhoodRows({
    leadId, intent, neighborhoodLabels, neighborhoodSlugs,
    neighborhoodSlug, zone, locationItems,
  })
  if (
    rows.length ===
    0
  ) {
    return {
      ok: true,
      created: 0,
    }
  }

  const {
    error,
  } =
    await supabaseAdmin
      .from(
        "lead_neighborhoods"
      )
      .upsert(
        rows,
        {
          onConflict:
            "lead_id,context,neighborhood_slug",

          ignoreDuplicates:
            true,
        }
      )

  if (error) {
    console.error(
      "lead neighborhoods insert error:",
      error
    )

    return {
      ok: false,
      created: 0,
      error:
        error.message,
    }
  }

  return {
    ok: true,
    created:
      rows.length,
  }
}

async function getLeadNeighborhoodLocations({
  supabaseAdmin,
  leadIds,
  context,
}: {
  supabaseAdmin:
    SupabaseAdminClient
  leadIds:
    string[]
  context:
    | "tenant_search"
    | "owner_property"
}) {
  if (
    leadIds.length ===
    0
  ) {
    return new Map<
      string,
      NeighborhoodLocation[]
    >()
  }

  const {
    data,
    error,
  } =
    await supabaseAdmin
      .from(
        "lead_neighborhoods"
      )
      .select(
        "lead_id, neighborhood_label, neighborhood_slug, province_id, province_name, municipality_id, municipality_name, locality_id, locality_name, latitude, longitude, geo_key"
      )
      .in(
        "lead_id",
        leadIds
      )
      .eq(
        "context",
        context
      )

  if (
    error
  ) {
    console.error(
      "lead neighborhood location fetch error:",
      error
    )

    return new Map<
      string,
      NeighborhoodLocation[]
    >()
  }

  const map =
    new Map<
      string,
      NeighborhoodLocation[]
    >()

  for (
    const row
    of data ||
    []
  ) {
    const leadId =
      clean(
        row.lead_id
      )

    if (
      !leadId
    ) {
      continue
    }

    const location:
      NeighborhoodLocation = {
        neighborhood_label:
          clean(
            row.neighborhood_label
          ),

        neighborhood_slug:
          clean(
            row.neighborhood_slug
          ),

        province_id:
          clean(
            row.province_id
          ) ||
          null,

        province_name:
          clean(
            row.province_name
          ) ||
          null,

        municipality_id:
          clean(
            row.municipality_id
          ) ||
          null,

        municipality_name:
          clean(
            row.municipality_name
          ) ||
          null,

        locality_id:
          clean(
            row.locality_id
          ) ||
          null,

        locality_name:
          clean(
            row.locality_name
          ) ||
          null,

        latitude:
          row.latitude ==
          null
            ? null
            : Number(
                row.latitude
              ),

        longitude:
          row.longitude ==
          null
            ? null
            : Number(
                row.longitude
              ),

        geo_key:
          clean(
            row.geo_key
          ) ||
          null,
      }

    if (
      !map.has(
        leadId
      )
    ) {
      map.set(
        leadId,
        []
      )
    }

    map
      .get(
        leadId
      )
      ?.push(
        location
      )
  }

  return map
}

function fallbackLocation(
  slug: string | null
): NeighborhoodLocation | null {
  if (
    !slug
  ) {
    return null
  }

  return {
    neighborhood_label:
      slug,

    neighborhood_slug:
      slug,

    province_id:
      null,

    province_name:
      null,

    municipality_id:
      null,

    municipality_name:
      null,

    locality_id:
      null,

    locality_name:
      null,

    latitude:
      null,

    longitude:
      null,

    geo_key:
      null,
  }
}

function haversineKm(
  a: NeighborhoodLocation,
  b: NeighborhoodLocation
) {
  if (
    a.latitude ==
      null ||
    a.longitude ==
      null ||
    b.latitude ==
      null ||
    b.longitude ==
      null
  ) {
    return null
  }

  // (0, 0) is a missing-coordinate sentinel in historical CABA
  // georef records, NOT a valid point near Argentina. Reject invalid
  // coordinates rather than matching unrelated locations at 0 km.
  const valid = (loc: NeighborhoodLocation) =>
    loc.latitude !== null && loc.longitude !== null &&
    Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude) &&
    Math.abs(loc.latitude) <= 90 && Math.abs(loc.longitude) <= 180 &&
    !(loc.latitude === 0 && loc.longitude === 0)
  if (!valid(a) || !valid(b)) return null

  const toRad = (
    value: number
  ) =>
    value *
    Math.PI /
    180

  const earthRadiusKm =
    6371

  const dLat =
    toRad(
      b.latitude -
        a.latitude
    )

  const dLon =
    toRad(
      b.longitude -
        a.longitude
    )

  const lat1 =
    toRad(
      a.latitude
    )

  const lat2 =
    toRad(
      b.latitude
    )

  const h =
    Math.sin(
      dLat /
        2
    ) ** 2 +
    Math.cos(
      lat1
    ) *
      Math.cos(
        lat2
      ) *
      Math.sin(
        dLon /
          2
      ) ** 2

  return (
    earthRadiusKm *
    2 *
    Math.atan2(
      Math.sqrt(
        h
      ),
      Math.sqrt(
        1 -
          h
      )
    )
  )
}

async function getNeighborhoodCompatibilityMap({
  supabaseAdmin,
}: {
  supabaseAdmin:
    SupabaseAdminClient
}) {
  const {
    data,
    error,
  } =
    await supabaseAdmin
      .from(
        "neighborhood_compatibility"
      )
      .select(`
        neighborhood_slug,
        compatible_neighborhood_slug,
        compatibility_level
      `)
      .eq(
        "active",
        true
      )

  if (error) {
    console.error(
      "neighborhood compatibility fetch error:",
      error
    )

    return new Map<
      string,
      Map<
        string,
        string
      >
    >()
  }

  const map =
    new Map<
      string,
      Map<
        string,
        string
      >
    >()

  for (
    const row
    of data || []
  ) {
    const origin =
      String(
        row.neighborhood_slug
      )

    const compatible =
      String(
        row.compatible_neighborhood_slug
      )

    const level =
      String(
        row.compatibility_level ||
          "nearby"
      )

    if (
      !map.has(
        origin
      )
    ) {
      map.set(
        origin,
        new Map()
      )
    }

    map
      .get(
        origin
      )
      ?.set(
        compatible,
        level
      )
  }

  return map
}

function getNeighborhoodCompatibility({
  tenantLocations,
  ownerLocation,
  compatibilityMap,
}: {
  tenantLocations:
    NeighborhoodLocation[]
  ownerLocation:
    NeighborhoodLocation | null
  compatibilityMap:
    Map<
      string,
      Map<
        string,
        string
      >
    >
}) {
  if (
    !ownerLocation
  ) {
    return {
      ok: false,
      type:
        null as
          | string
          | null,
      matchedTenantNeighborhood:
        null as
          | string
          | null,
      distanceKm:
        null as
          | number
          | null,
    }
  }

  for (
    const tenantLocation
    of tenantLocations
  ) {
    if (
      tenantLocation
        .geo_key &&
      ownerLocation
        .geo_key &&
      tenantLocation
        .geo_key ===
        ownerLocation
          .geo_key
    ) {
      return {
        ok:
          true,
        type:
          "exact",
        matchedTenantNeighborhood:
          tenantLocation
            .neighborhood_slug,
        distanceKm:
          0,
      }
    }

    if (
      tenantLocation
        .neighborhood_slug ===
      ownerLocation
        .neighborhood_slug
    ) {
      return {
        ok:
          true,
        type:
          "exact",
        matchedTenantNeighborhood:
          tenantLocation
            .neighborhood_slug,
        distanceKm:
          0,
      }
    }
  }


  let nearest:
    {
      location:
        NeighborhoodLocation
      distanceKm:
        number
    } |
    null =
    null

  for (
    const tenantLocation
    of tenantLocations
  ) {
    const distanceKm =
      haversineKm(
        tenantLocation,
        ownerLocation
      )

    if (
      distanceKm !=
        null &&
      distanceKm <=
        8 &&
      (
        !nearest ||
        distanceKm <
          nearest
            .distanceKm
      )
    ) {
      nearest = {
        location:
          tenantLocation,
        distanceKm,
      }
    }
  }

  if (
    nearest
  ) {
    return {
      ok:
        true,
      type:
        "nearby",
      matchedTenantNeighborhood:
        nearest
          .location
          .neighborhood_slug,
      distanceKm:
        nearest
          .distanceKm,
    }
  }

  for (
    const tenantLocation
    of tenantLocations
  ) {
    // Adjacency configuration uses historic neighborhood names (e.g.
    // "flores" / "caballito"), whereas new intake stores canonical Georef
    // keys (e.g. "ar:02:caba:flores"). Preserve both representations.
    const compatibilitySlug = (loc: NeighborhoodLocation) =>
      loc.neighborhood_slug.startsWith("ar:") && loc.locality_name
        ? normalizeText(loc.locality_name)
        : loc.neighborhood_slug
    const relationship =
      compatibilityMap
        .get(compatibilitySlug(tenantLocation))
        ?.get(compatibilitySlug(ownerLocation))

    if (
      relationship
    ) {
      return {
        ok:
          true,
        type:
          relationship,
        matchedTenantNeighborhood:
          tenantLocation
            .neighborhood_slug,
        distanceKm:
          null,
      }
    }
  }

  return {
    ok:
      false,
    type:
      null,
    matchedTenantNeighborhood:
      null,
    distanceKm:
      null,
  }
}

async function getLeadMatchSummary({
  supabaseAdmin,
  leadId,
  role,
}: {
  supabaseAdmin:
    SupabaseAdminClient
  leadId:
    string
  role:
    string
}) {
  const matchColumn =
    role ===
    "owner"
      ? "owner_lead_id"
      : "tenant_lead_id"

  const {
    data,
    error,
  } =
    await supabaseAdmin
      .from(
        "lead_matches"
      )
      .select(`
        id,
        score,
        income_proof_ok,
        income_amount_ok,
        guarantee_ok,
        prequalified,
        reasons,
        tenant_lead_id,
        owner_lead_id
      `)
      .eq(
        matchColumn,
        leadId
      )
      .order(
        "score",
        {
          ascending:
            false,
        }
      )

  if (error) {
    console.error(
      "lead match summary error:",
      error
    )

    return {
      verlo_match_count:
        0,

      verlo_match_100_count:
        0,

      verlo_match_80_count:
        0,

      verlo_best_match_score:
        null,

      verlo_best_zone:
        null,

      verlo_best_timing:
        null,

      verlo_best_property_type:
        null,

      verlo_best_rooms:
        null,

      verlo_best_price:
        null,

      verlo_best_matches_on:
        null,

      verlo_match_summary:
        null,

      verlo_match_role:
        role,

      verlo_match_updated_at:
        new Date()
          .toISOString(),
    }
  }

  const matches =
    data || []

  const match100Count =
    matches.filter(
      (match: any) =>
        Number(
          match.score
        ) ===
        100
    ).length

  const match80Count =
    matches.filter(
      (match: any) =>
        Number(
          match.score
        ) ===
        80
    ).length

  const bestMatch =
    matches[0] ||
    null

  const reasons =
    bestMatch?.reasons &&
    typeof bestMatch.reasons ===
      "object"
      ? bestMatch.reasons
      : {}

  const bestZone =
    role ===
    "owner"
      ? reasons
          ?.matched_tenant_neighborhood ||
        reasons
          ?.owner_neighborhood_slug ||
        null
      : reasons
          ?.owner_neighborhood_slug ||
        reasons
          ?.matched_tenant_neighborhood ||
        null

  const bestTiming =
    role ===
    "owner"
      ? reasons
          ?.tenant_move_timing ||
        null
      : reasons
          ?.owner_availability_status ||
        null

  const bestPropertyType =
    role ===
    "owner"
      ? reasons
          ?.tenant_type ||
        null
      : reasons
          ?.owner_type ||
        null

  const bestRooms =
    role ===
    "owner"
      ? reasons
          ?.tenant_rooms ||
        null
      : reasons
          ?.owner_rooms ||
        null

  const bestPrice =
    role ===
    "owner"
      ? reasons
          ?.tenant_budget_max ||
        null
      : reasons
          ?.owner_price ||
        null

  const matchesOn:
    string[] = []

  if (
    reasons
      ?.neighborhood_ok
  ) {
    matchesOn.push(
      "zona"
    )
  }

  if (
    reasons
      ?.type_ok
  ) {
    matchesOn.push(
      "tipo de propiedad"
    )
  }

  if (
    reasons
      ?.rooms_ok
  ) {
    matchesOn.push(
      "ambientes"
    )
  }

  if (
    reasons
      ?.price_ok
  ) {
    matchesOn.push(
      "presupuesto"
    )
  }

  if (
    reasons
      ?.time_ok
  ) {
    matchesOn.push(
      "momento de mudanza"
    )
  }

  if (
    reasons
      ?.income_proof_ok
  ) {
    matchesOn.push(
      "demostración de ingresos"
    )
  }

  if (
    reasons
      ?.income_amount_ok
  ) {
    matchesOn.push(
      "nivel de ingresos"
    )
  }

  if (
    reasons
      ?.guarantee_ok
  ) {
    matchesOn.push(
      "garantía"
    )
  }

  const summary =
    matches.length >
    0
      ? `${matches.length} matches: ${match100Count} al 100% y ${match80Count} al 80%`
      : "Todavía no encontramos matches activos"

  return {
    verlo_match_count:
      matches.length,

    verlo_match_100_count:
      match100Count,

    verlo_match_80_count:
      match80Count,

    verlo_best_match_score:
      bestMatch
        ? Number(
            bestMatch.score
          )
        : null,

    verlo_best_zone:
      bestZone,

    verlo_best_timing:
      bestTiming,

    verlo_best_property_type:
      bestPropertyType,

    verlo_best_rooms:
      bestRooms,

    verlo_best_price:
      bestPrice,

    verlo_best_matches_on:
      matchesOn.length >
      0
        ? matchesOn.join(
            ", "
          )
        : null,

    verlo_match_summary:
      summary,

    verlo_match_role:
      role,

    verlo_match_updated_at:
      new Date()
        .toISOString(),
  }
}

async function createLeadMatches({
  supabaseAdmin,
  lead,
}: {
  supabaseAdmin:
    SupabaseAdminClient
  lead:
    MatchableLead
}) {
  if (isAutomatedTestEmail(lead.email) && process.env.VERCEL_GIT_COMMIT_REF !== 'qa/verlo-e2e') {
    return {
      ok: true,
      created: 0,
      match_ids:
        [] as string[],
      skipped: true,
    }
  }
  const isTenant =
    lead.role ===
      "tenant" &&
    lead.intent ===
      "tenant_search"

  const isOwner =
    lead.role ===
      "owner" &&
    lead.intent ===
      "owner_new_listing"

  if (
    !isTenant &&
    !isOwner
  ) {
    return {
      ok: true,
      created: 0,
      skipped: true,
    }
  }

  const neighborhoodCompatibilityMap =
    await getNeighborhoodCompatibilityMap({
      supabaseAdmin,
    })

  if (isTenant) {
    if (
      !lead.move_timing
    ) {
      return {
        ok: true,
        created: 0,
        skipped: true,
      }
    }

    let ownerQuery =
      supabaseAdmin
        .from(
          "lead_intake"
        )
        .select(`
          id,
          email,
          phone_normalized,
          neighborhood_slug,
          property_type,
          property_rooms,
          approx_price_number,
          availability_status,
          accepted_income_proof_types,
          min_income_ratio,
          accepted_guarantee_types,
          lead_quality
        `)
        .eq(
          "role",
          "owner"
        )
        .eq(
          "intent",
          "owner_new_listing"
        )
        .neq(
          "id",
          lead.id
        )
        .order(
          "created_at",
          {
            ascending:
              false,
          }
        )

    ownerQuery =
      ownerQuery.limit(
        500
      )

    const {
      data:
        ownerLeadsRaw,
      error,
    } =
      await ownerQuery

    if (error) {
      console.error(
        "lead match owner search error:",
        error
      )

      return {
        ok: false,
        created: 0,
        skipped: false,
        error:
          error.message,
      }
    }

    const ownerLeads =
      (
        (
          ownerLeadsRaw ||
          []
        ) as unknown as OwnerLeadRow[]
      ).filter(
        (ownerLead) => {
          return (
            (process.env.VERCEL_GIT_COMMIT_REF === 'qa/verlo-e2e' ? isAutomatedTestEmail(ownerLead.email) : !isAutomatedTestEmail(ownerLead.email)) &&
            ownerLead
              .lead_quality !==
              "duplicate" &&
            ownerLead
              .lead_quality !==
              "needs_reclassification"
          )
        }
      )

    const ownerNeighborhoodMap =
      await getLeadNeighborhoodLocations({
        supabaseAdmin,

        leadIds:
          ownerLeads.map(
            (ownerLead) =>
              ownerLead.id
          ),

        context:
          "owner_property",
      })

    // The new lead is a TENANT. It must be loaded from tenant_search;
    // querying owner_property loses Georef metadata and coordinates,
    // which silently prevents cross-neighborhood matches.
    const tenantNeighborhoodMap =
      await getLeadNeighborhoodLocations({
        supabaseAdmin,
        leadIds: [lead.id],
        context: "tenant_search",
      })

    const matches:
      MatchRow[] =
      ownerLeads
        .map(
          (
            ownerLead
          ) => {
            const ownerLocation =
              ownerNeighborhoodMap
                .get(
                  ownerLead.id
                )?.[0] ||
              fallbackLocation(
                ownerLead
                  .neighborhood_slug
              )

            const tenantLocations =
              tenantNeighborhoodMap
                .get(
                  lead.id
                ) ||
              lead
                .neighborhood_slugs
                .map(
                  (
                    slug
                  ) =>
                    fallbackLocation(
                      slug
                    )
                )
                .filter(
                  (
                    location
                  ):
                    location is
                      NeighborhoodLocation =>
                    Boolean(
                      location
                    )
                )

            const timeOk =
              isTimingCompatible(
                lead.move_timing,
                ownerLead
                  .availability_status
              )

            if (
              !timeOk
            ) {
              return null
            }

            const neighborhoodMatch =
              getNeighborhoodCompatibility({
                tenantLocations,

                ownerLocation,

                compatibilityMap:
                  neighborhoodCompatibilityMap,
              })

            if (
              !neighborhoodMatch.ok
            ) {
              return null
            }

            const neighborhoodOk =
              true

            const typeOk =
              isPropertyTypeCompatible(
                lead.desired_property_type,
                ownerLead.property_type,
                lead.desired_property_types
              )

            if (lead.desired_property_types?.length && !typeOk) return null

            const roomsOk =
              isRoomsCompatible(
                lead.desired_rooms,
                ownerLead.property_rooms
              )

            const priceOk =
              isPriceCompatible(
                lead.budget_max,
                ownerLead.approx_price_number
              )

            const incomeProofOk =
              isIncomeProofCompatible(
                lead.income_proof_type,
                ownerLead.accepted_income_proof_types
              )

            const incomeAmountOk =
              isIncomeAmountCompatible(
                lead.income_max,
                ownerLead.approx_price_number,
                ownerLead.min_income_ratio
              )

            const guaranteeOk =
              isGuaranteeCompatible(
                lead.guarantee_types,
                ownerLead.accepted_guarantee_types
              )

            const prequalified =
              incomeProofOk ===
                true &&
              incomeAmountOk ===
                true &&
              guaranteeOk ===
                true

            const score =
              calculateMatchScore({
                neighborhoodOk,
                typeOk,
                roomsOk,
                priceOk,
                incomeProofOk,
                incomeAmountOk,
                guaranteeOk,
              })

            return {
              tenant_lead_id:
                lead.id,

              owner_lead_id:
                ownerLead.id,

              status:
                "new",

              score,

              income_proof_ok:
                incomeProofOk,

              income_amount_ok:
                incomeAmountOk,

              guarantee_ok:
                guaranteeOk,

              prequalified,

              reasons: {
                time_ok:
                  true,

                neighborhood_ok:
                  neighborhoodOk,

                type_ok:
                  typeOk,

                rooms_ok:
                  roomsOk,

                price_ok:
                  priceOk,

                income_proof_ok:
                  incomeProofOk,

                income_amount_ok:
                  incomeAmountOk,

                guarantee_ok:
                  guaranteeOk,

                prequalified,

                neighborhood_match_type:
                  neighborhoodMatch.type,

                matched_tenant_neighborhood:
                  neighborhoodMatch.matchedTenantNeighborhood,

                tenant_move_timing:
                  lead.move_timing,

                owner_availability_status:
                  ownerLead.availability_status,

                tenant_neighborhood_slugs:
                  lead.neighborhood_slugs,

                owner_neighborhood_slug:
                  ownerLocation
                    ?.neighborhood_slug ||
                  null,

                neighborhood_distance_km:
                  neighborhoodMatch
                    .distanceKm,

                tenant_type:
                  lead.desired_property_type,

                owner_type:
                  ownerLead.property_type,

                tenant_rooms:
                  lead.desired_rooms,

                owner_rooms:
                  ownerLead.property_rooms,

                tenant_budget_max:
                  lead.budget_max,

                owner_price:
                  ownerLead.approx_price_number,

                tenant_income_proof_type:
                  lead.income_proof_type,

                tenant_income_range:
                  lead.income_range,

                tenant_income_max:
                  lead.income_max,

                tenant_guarantee_types:
                  lead.guarantee_types,

                owner_accepted_income_proof_types:
                  ownerLead.accepted_income_proof_types,

                owner_min_income_ratio:
                  ownerLead.min_income_ratio,

                owner_accepted_guarantee_types:
                  ownerLead.accepted_guarantee_types,
              },
            } satisfies MatchRow
          }
        )
        .filter(
          (
            match
          ) =>
            match !==
            null
        )
        .map(
          (
            match
          ) =>
            match as MatchRow
        )
        .filter(
          (
            match
          ) =>
            match.score >=
            80
        )

    const result =
      await upsertLeadMatches({
        supabaseAdmin,
        matches,
      })

 return {
  ok:
    result.ok,

  created:
    result.created,

  match_ids:
    result.match_ids,

  skipped:
    false,

  error:
    "error" in
    result
      ? result.error
      : undefined,
}
  }

  if (isOwner) {
    if (
      !lead.availability_status
    ) {
      return {
        ok: true,
        created: 0,
        skipped: true,
      }
    }

    let tenantQuery =
      supabaseAdmin
        .from(
          "lead_intake"
        )
        .select(`
          id,
          email,
          phone_normalized,
          neighborhood_slugs,
          desired_property_type,
          desired_property_types,
          desired_rooms,
          budget_max,
          move_timing,
          income_proof_type,
          income_range,
          income_max,
          guarantee_types,
          lead_quality
        `)
        .eq(
          "role",
          "tenant"
        )
        .eq(
          "intent",
          "tenant_search"
        )
        .neq(
          "id",
          lead.id
        )
        .order(
          "created_at",
          {
            ascending:
              false,
          }
        )

    tenantQuery =
      tenantQuery.limit(
        500
      )

    const {
      data:
        tenantLeadsRaw,
      error,
    } =
      await tenantQuery

    if (error) {
      console.error(
        "lead match tenant search error:",
        error
      )

      return {
        ok: false,
        created: 0,
        skipped: false,
        error:
          error.message,
      }
    }

    const tenantLeads =
      (
        (
          tenantLeadsRaw ||
          []
        ) as unknown as TenantLeadRow[]
      ).filter(
        (
          tenantLead
        ) => {
          return (
            (process.env.VERCEL_GIT_COMMIT_REF === 'qa/verlo-e2e' ? isAutomatedTestEmail(tenantLead.email) : !isAutomatedTestEmail(tenantLead.email)) &&
            tenantLead
              .lead_quality !==
              "duplicate" &&
            tenantLead
              .lead_quality !==
              "needs_reclassification"
          )
        }
      )

    const tenantNeighborhoodMap =
      await getLeadNeighborhoodLocations({
        supabaseAdmin,

        leadIds:
          tenantLeads.map(
            (
              tenantLead
            ) =>
              tenantLead.id
          ),

        context:
          "tenant_search",
      })

    const currentOwnerNeighborhoodMap =
      await getLeadNeighborhoodLocations({
        supabaseAdmin,

        leadIds:
          [
            lead.id,
          ],

        context:
          "owner_property",
      })

    const ownerLocation =
      currentOwnerNeighborhoodMap
        .get(
          lead.id
        )?.[0] ||
      fallbackLocation(
        lead
          .neighborhood_slug
      )

    const matches:
      MatchRow[] =
      tenantLeads
        .map(
          (
            tenantLead
          ) => {
            const tenantLocations =
              tenantNeighborhoodMap
                .get(
                  tenantLead.id
                ) ||
              toStringArray(
                tenantLead
                  .neighborhood_slugs
              )
                .map(
                  (
                    slug
                  ) =>
                    fallbackLocation(
                      slug
                    )
                )
                .filter(
                  (
                    location
                  ):
                    location is
                      NeighborhoodLocation =>
                    Boolean(
                      location
                    )
                )

            const timeOk =
              isTimingCompatible(
                tenantLead.move_timing,
                lead.availability_status
              )

            if (
              !timeOk
            ) {
              return null
            }

            const neighborhoodMatch =
              getNeighborhoodCompatibility({
                tenantLocations,

                ownerLocation,

                compatibilityMap:
                  neighborhoodCompatibilityMap,
              })

            if (
              !neighborhoodMatch.ok
            ) {
              return null
            }

            const neighborhoodOk =
              true

            const typeOk =
              isPropertyTypeCompatible(
                tenantLead.desired_property_type,
                lead.property_type,
                tenantLead.desired_property_types
              )

            if (tenantLead.desired_property_types?.length && !typeOk) return null

            const roomsOk =
              isRoomsCompatible(
                tenantLead.desired_rooms,
                lead.property_rooms
              )

            const priceOk =
              isPriceCompatible(
                tenantLead.budget_max,
                lead.approx_price_number
              )

            const incomeProofOk =
              isIncomeProofCompatible(
                tenantLead.income_proof_type,
                lead.accepted_income_proof_types
              )

            const incomeAmountOk =
              isIncomeAmountCompatible(
                tenantLead.income_max,
                lead.approx_price_number,
                lead.min_income_ratio
              )

            const guaranteeOk =
              isGuaranteeCompatible(
                tenantLead.guarantee_types,
                lead.accepted_guarantee_types
              )

            const prequalified =
              incomeProofOk ===
                true &&
              incomeAmountOk ===
                true &&
              guaranteeOk ===
                true

            const score =
              calculateMatchScore({
                neighborhoodOk,
                typeOk,
                roomsOk,
                priceOk,
                incomeProofOk,
                incomeAmountOk,
                guaranteeOk,
              })

            return {
              tenant_lead_id:
                tenantLead.id,

              owner_lead_id:
                lead.id,

              status:
                "new",

              score,

              income_proof_ok:
                incomeProofOk,

              income_amount_ok:
                incomeAmountOk,

              guarantee_ok:
                guaranteeOk,

              prequalified,

              reasons: {
                time_ok:
                  true,

                neighborhood_ok:
                  neighborhoodOk,

                type_ok:
                  typeOk,

                rooms_ok:
                  roomsOk,

                price_ok:
                  priceOk,

                income_proof_ok:
                  incomeProofOk,

                income_amount_ok:
                  incomeAmountOk,

                guarantee_ok:
                  guaranteeOk,

                prequalified,

                neighborhood_match_type:
                  neighborhoodMatch.type,

                matched_tenant_neighborhood:
                  neighborhoodMatch.matchedTenantNeighborhood,

                tenant_move_timing:
                  tenantLead.move_timing,

                owner_availability_status:
                  lead.availability_status,

                tenant_neighborhood_slugs:
                  tenantLocations.map(
                    (
                      location
                    ) =>
                      location
                        .neighborhood_slug
                  ),

                owner_neighborhood_slug:
                  ownerLocation
                    ?.neighborhood_slug ||
                  null,

                neighborhood_distance_km:
                  neighborhoodMatch
                    .distanceKm,

                tenant_type:
                  tenantLead.desired_property_type,

                owner_type:
                  lead.property_type,

                tenant_rooms:
                  tenantLead.desired_rooms,

                owner_rooms:
                  lead.property_rooms,

                tenant_budget_max:
                  tenantLead.budget_max,

                owner_price:
                  lead.approx_price_number,

                tenant_income_proof_type:
                  tenantLead.income_proof_type,

                tenant_income_range:
                  tenantLead.income_range,

                tenant_income_max:
                  tenantLead.income_max,

                tenant_guarantee_types:
                  tenantLead.guarantee_types,

                owner_accepted_income_proof_types:
                  lead.accepted_income_proof_types,

                owner_min_income_ratio:
                  lead.min_income_ratio,

                owner_accepted_guarantee_types:
                  lead.accepted_guarantee_types,
              },
            } satisfies MatchRow
          }
        )
        .filter(
          (
            match
          ) =>
            match !==
            null
        )
        .map(
          (
            match
          ) =>
            match as MatchRow
        )
        .filter(
          (
            match
          ) =>
            match.score >=
            80
        )

    const result =
      await upsertLeadMatches({
        supabaseAdmin,
        matches,
      })

return {
  ok:
    result.ok,

  created:
    result.created,

  match_ids:
    result.match_ids,

  skipped:
    false,

  error:
    "error" in
    result
      ? result.error
      : undefined,
}
  }

  return {
    ok: true,
    created: 0,
    skipped: true,
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint:
      "lead-intake-core",
  })
}

export async function POST(
  req: NextRequest
) {
  try {
    const supabaseUrl =
      process.env
        .NEXT_PUBLIC_SUPABASE_URL

    const serviceRoleKey =
      process.env
        .SUPABASE_SERVICE_ROLE_KEY

    if (
      !supabaseUrl ||
      !serviceRoleKey
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Faltan variables de Supabase",
        },
        {
          status: 500,
        }
      )
    }

    const body =
      await req.json()

    const metadata =
      body.metadata ||
      {}

    const honeypot =
      clean(
        body.website
      )

    if (
      honeypot
    ) {
      return NextResponse.json({
        ok: true,
        bot_filtered:
          true,
      })
    }

    // Distributed atomic anti-spam protection for tenant, owner and renewal.
    // Enable only after installing the additive Supabase migration.
    const intakeLimit = await takeLeadIntakeRateSlot(req)
    if (intakeLimit.ok === false) {
      return NextResponse.json({
        ok: false,
        error: intakeLimit.status === 429
          ? "Demasiadas solicitudes desde tu conexión. Esperá unos minutos e intentá nuevamente."
          : "No pudimos verificar el límite de solicitudes. Intentá nuevamente.",
      }, {
        status: intakeLimit.status,
        headers: {
          "Cache-Control": "no-store",
          ...(intakeLimit.status === 429 ? { "Retry-After": "600" } : {}),
        },
      })
    }

    const full_name =
      clean(
        body.full_name
      )

    const email =
      clean(
        body.email
      ).toLowerCase()

    const phone_raw =
      clean(
        body.phone
      )

    const phone_normalized =
      normalizePhone(
        phone_raw
      )

    const phone =
      phone_normalized

    const role =
      clean(
        req.nextUrl
          .searchParams
          .get(
            "verlo_role"
          ) ||
          body.verlo_role ||
          body.role
      )

    const intent =
      clean(
        req.nextUrl
          .searchParams
          .get(
            "verlo_intent"
          ) ||
          body.verlo_intent ||
          body.intent
      )

    const zone =
      clean(
        body.zone
      ) ||
      null

    const property_type =
      role ===
      "owner"
        ? clean(
            body.verlo_property_type ||
              body.verlo_ai_owner_property_type ||
              body.property_type
          ) ||
          null
        : clean(
            body.property_type
          ) ||
          null

    const property_rooms =
      role ===
      "owner"
        ? clean(
            body.verlo_property_rooms ||
              body.verlo_ai_owner_property_rooms ||
              body.property_rooms ||
              metadata.property_rooms
          ) ||
          null
        : clean(
            body.property_rooms ||
              metadata.property_rooms
          ) ||
          null

    const availability_status =
      role ===
      "owner"
        ? clean(
            body.verlo_availability_status ||
              body.verlo_ai_owner_availability_status ||
              body.availability_status
          ) ||
          null
        : clean(
            body.availability_status
          ) ||
          null

    const approx_price =
      role ===
      "owner"
        ? clean(
            body.verlo_approx_price ||
              body.verlo_ai_owner_approx_price ||
              body.approx_price
          ) ||
          null
        : clean(
            body.approx_price
          ) ||
          null

    const approx_price_number =
      parseMoney(
        clean(
          body.approx_price_number ||
            approx_price ||
            metadata.approx_price_number
        )
      )

    const expensesRaw = body.expenses_amount ?? metadata.expenses_amount;
    const expenses_amount = expensesRaw === "" || expensesRaw == null ? null : Number(expensesRaw);
    if (expenses_amount !== null && (!Number.isFinite(expenses_amount) || expenses_amount < 0)) {
      return NextResponse.json({ok:false,error:"Expensas inválidas"}, {status:400});
    }

    const legacyDesiredType = clean(body.verlo_property_type || body.desired_property_type) || null
    const submittedTypes: unknown = body.desired_property_types
    const allowedTypes = new Set(["Departamento","Casa","PH","Local","Oficina","Habitación","Otro"])
    if (submittedTypes !== undefined && (
      role !== "tenant" || !Array.isArray(submittedTypes) ||
      submittedTypes.length < 1 || submittedTypes.length > allowedTypes.size ||
      submittedTypes.some(type=>typeof type!=="string" || !allowedTypes.has(type))
    )) return NextResponse.json({ok:false,error:"Elegí tipos de propiedad válidos."},{status:400})
    const desired_property_types: string[] | null =
      role === "tenant" && Array.isArray(submittedTypes)
        ? Array.from(new Set(submittedTypes as string[]))
        : null
    const desired_property_type = desired_property_types?.[0] || legacyDesiredType

    const desired_rooms =
      clean(
        body.verlo_desired_rooms ||
          body.desired_rooms ||
          metadata.desired_rooms
      ) ||
      null

    const budget_range =
      clean(
        body.verlo_budget_range ||
          body.budget_range
      ) ||
      null

    const budget_max =
      body.budget_max
        ? Number(
            body.budget_max
          )
        : budgetRangeToMax(
            budget_range
          )

    const move_timing =
      clean(
        body.verlo_move_timing ||
          body.move_timing
      ) ||
      null

    const income_proof_type =
      clean(
        body.verlo_income_proof_type ||
          body.income_proof_type
      ) ||
      null

    const income_range =
      clean(
        body.verlo_income_range ||
          body.income_range
      ) ||
      null

    const income_max =
      body.income_max
        ? Number(
            body.income_max
          )
        : incomeRangeToMax(
            income_range
          )

    const guarantee_types =
      toStringArray(
        body.verlo_guarantee_types ||
          body.guarantee_types
      )

    const match_notifications =
      clean(
        body.verlo_match_notifications ||
          body.verlo_ai_match_notifications ||
          body.match_notifications
      ) ||
      null

    const accepted_income_proof_types =
      toStringArray(
        body.verlo_ai_owner_accepted_income_proof_types ||
          body.verlo_accepted_income_proof_types ||
          body.accepted_income_proof_types
      )

    const min_income_ratio =
      body.verlo_min_income_ratio ||
      body.verlo_ai_owner_min_income_ratio ||
      body.min_income_ratio
        ? Number(
            body.verlo_min_income_ratio ||
              body.verlo_ai_owner_min_income_ratio ||
              body.min_income_ratio
          )
        : null

    const accepted_guarantee_types =
      toStringArray(
        body.verlo_ai_owner_accepted_guarantee_types ||
          body.verlo_accepted_guarantee_types ||
          body.accepted_guarantee_types
      )

    const renewal_role =
      clean(
        body.renewal_role
      ) ||
      null

    const contract_expiration =
      clean(
        body.contract_expiration
      ) ||
      null

    const other_party_status =
      clean(
        body.other_party_status
      ) ||
      null

    const renewal_need =
      clean(
        body.renewal_need
      ) ||
      null

    const source =
      clean(
        req.nextUrl
          .searchParams
          .get(
            "source"
          ) ||
          body.source ||
          metadata.page
      ) ||
      "verlo_home"

    const area_macro =
      clean(
        body.area_macro ||
          metadata.tenant_area_label ||
          metadata.area_macro
      ) ||
      null

    const location_items =
      await enrichLocationItems(
        parseLocationItems(
          metadata.georef
        )
      )

    const neighborhood_labels =
      toStringArray(
        body.verlo_neighborhoods
      ).length >
      0
        ? toStringArray(
            body.verlo_neighborhoods
          )
        : toStringArray(
              body.neighborhood_labels
            ).length >
            0
          ? toStringArray(
              body.neighborhood_labels
            )
          : toStringArray(
              metadata.tenant_neighborhoods
            )

    const neighborhood_slugs =
      toStringArray(
        body.neighborhood_slugs
      ).length >
      0
        ? toStringArray(
            body.neighborhood_slugs
          )
        : neighborhood_labels.map(
            normalizeText
          )

    const neighborhood_slug =
      clean(
        body.neighborhood_slug ||
          metadata.neighborhood_slug
      ) ||
      (
        role ===
          "owner" &&
        neighborhood_labels.length >
          0
          ? normalizeText(
              neighborhood_labels[
                0
              ]
            )
          : zone
            ? normalizeText(
                zone
              )
            : null
      )

    if (
      full_name.length <
      3
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Ingresá tu nombre",
        },
        {
          status: 400,
        }
      )
    }

    if (
      email &&
      !isValidEmail(
        email
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Ingresá un email válido",
        },
        {
          status: 400,
        }
      )
    }

    if (
      !isValidPhone(
        phone
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Ingresá un teléfono válido",
        },
        {
          status: 400,
        }
      )
    }

    if (
      ![
        "owner",
        "tenant",
        "both",
      ].includes(
        role
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Rol inválido",
        },
        {
          status: 400,
        }
      )
    }

    if (
      ![
        "owner_new_listing",
        "tenant_search",
        "contract_renewal",
      ].includes(
        intent
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Intención inválida",

          received_intent:
            intent,

          raw_verlo_intent:
            body.verlo_intent,

          raw_intent:
            body.intent,
        },
        {
          status: 400,
        }
      )
    }

    if (
      intent ===
      "tenant_search"
    ) {
      if (
        neighborhood_slugs.length ===
        0
      ) {
        return NextResponse.json(
          {
            ok: false,

            error:
              "Elegí al menos un barrio donde buscarías alquilar",

            raw_neighborhood_labels:
              body.neighborhood_labels,

            raw_neighborhood_slugs:
              body.neighborhood_slugs,

            parsed_neighborhood_labels:
              neighborhood_labels,

            parsed_neighborhood_slugs:
              neighborhood_slugs,
          },
          {
            status: 400,
          }
        )
      }

      if (
        !desired_property_type
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Elegí el tipo de propiedad que buscás",
          },
          {
            status: 400,
          }
        )
      }

      if (
        !desired_rooms
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Elegí los ambientes que buscás",
          },
          {
            status: 400,
          }
        )
      }

      if (
        !budget_range &&
        !budget_max
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Ingresá tu presupuesto mensual máximo",
          },
          {
            status: 400,
          }
        )
      }

      if (
        !move_timing
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Elegí cuándo querés mudarte",
          },
          {
            status: 400,
          }
        )
      }
    }

    if (
      intent ===
      "owner_new_listing"
    ) {
      if (
        !neighborhood_slug
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Elegí el barrio de la propiedad",
          },
          {
            status: 400,
          }
        )
      }

      if (
        !property_type
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Elegí el tipo de propiedad",
          },
          {
            status: 400,
          }
        )
      }

      if (
        !property_rooms
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Elegí los ambientes de la propiedad",
          },
          {
            status: 400,
          }
        )
      }

      if (
        !approx_price &&
        !approx_price_number
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Ingresá el precio mensual esperado",
          },
          {
            status: 400,
          }
        )
      }

      if (
        !availability_status
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Elegí la disponibilidad de la propiedad",
          },
          {
            status: 400,
          }
        )
      }
    }

    if (
      intent ===
      "contract_renewal"
    ) {
      if (
        !neighborhood_slug
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Elegí el barrio de la propiedad",
          },
          {
            status: 400,
          }
        )
      }

      if (
        !renewal_role
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Elegí si sos propietario o inquilino",
          },
          {
            status: 400,
          }
        )
      }

      if (
        !contract_expiration
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Ingresá la fecha de vencimiento del contrato",
          },
          {
            status: 400,
          }
        )
      }

      if (
        !other_party_status
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Indicá si ya lo hablaste con la otra parte",
          },
          {
            status: 400,
          }
        )
      }

      if (
        !renewal_need
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Elegí qué querés lograr con la renovación",
          },
          {
            status: 400,
          }
        )
      }
    }

    const tags =
      getLeadTags({
        role,
        intent,
        availability_status,
        move_timing,
        renewal_role,
        source,
      })

    const directIntake = DIRECT_CONTACT_ENABLED && ["tenant_search","owner_new_listing"].includes(intent)
    if (DIRECT_CONTACT_ENABLED && supabaseUrl !== "https://anptswspguyotnasoacq.supabase.co") {
      return NextResponse.json({ok:false,error:"Flujo de prueba no habilitado."},{status:503})
    }
    if (directIntake && body.direct_contact_consent !== true) {
      return NextResponse.json({ok:false,error:"Para conectar por WhatsApp, aceptá compartir tu número con usuarios compatibles."},{status:400})
    }

    const normalizedMetadata =
      {
        ...metadata,

        tags,
        source,

        phone_raw,
        phone_normalized,

        area_macro,

        neighborhood_labels,
        neighborhood_slugs,
        neighborhood_slug,

        desired_rooms,
        property_rooms,

        budget_max,
        approx_price_number,
        expenses_amount,

        income_proof_type,
        income_range,
        income_max,

        guarantee_types,

        accepted_income_proof_types,
        min_income_ratio,
        accepted_guarantee_types,

        match_notifications,
        ...(directIntake ? {direct_push_requested: body.direct_push_requested === true} : {}),
      }

    const supabaseAdmin =
      createClient(
        supabaseUrl,
        serviceRoleKey,
        {
          auth: {
            persistSession:
              false,

            autoRefreshToken:
              false,
          },
        }
      )

  // =========================================================
// CADA CARGA ES UNA INSTANCIA INMOBILIARIA NUEVA
//
// La persona puede repetir email, rol e intención.
// - owner_new_listing = una propiedad/publicación nueva
// - tenant_search = una búsqueda nueva
//
// NO reutilizamos el lead anterior: el lead_id identifica
// esta propiedad o esta búsqueda concreta.
// =========================================================

const leadPayload = {
  ...(directIntake ? {
    direct_contact_consent_at: new Date().toISOString(),
    direct_contact_consent_version: CONTACT_CONSENT_VERSION,
    direct_contact_consent_phone: (phone_normalized || phone).trim(),
  } : {}),
  full_name,
  email,

  phone,
  phone_raw,
  phone_normalized,

  role,
  intent,

  zone,
  area_macro,

  neighborhood_labels,
  neighborhood_slugs,
  neighborhood_slug,

  property_type,
  property_rooms,

  availability_status,

  approx_price,
  approx_price_number,
  ...(role === "owner" ? { expenses_amount } : {}),

  desired_property_type,
  desired_property_types,
  desired_rooms,

  budget_range,
  budget_max,

  move_timing,

  renewal_role,
  contract_expiration,
  other_party_status,
  renewal_need,

  source,

  income_proof_type,
  income_range,
  income_max,

  guarantee_types,

  accepted_income_proof_types,
  min_income_ratio,
  accepted_guarantee_types,

  match_notifications,

  metadata:
    normalizedMetadata,
}


// The transactional RPC is opt-in until its database migration is verified.
// Never fall back to separate inserts if an enabled RPC fails.
const useAtomicIntake = process.env.ATOMIC_LEAD_INTAKE_ENABLED === 'true' ||
  (process.env.VERCEL_GIT_COMMIT_REF === 'qa/verlo-e2e' &&
   process.env.NEXT_PUBLIC_SUPABASE_URL === 'https://anptswspguyotnasoacq.supabase.co')
let leadRecord: { id: string } | null = null
if (useAtomicIntake) {
  const neighborhoodRows = buildLeadNeighborhoodRows({
    leadId: "00000000-0000-0000-0000-000000000000",
    intent, neighborhoodLabels: neighborhood_labels,
    neighborhoodSlugs: neighborhood_slugs, neighborhoodSlug: neighborhood_slug,
    zone, locationItems: location_items,
  }).map(({ lead_id, ...row }) => row)
  if (
    (intent === "tenant_search" || intent === "owner_new_listing") &&
    (neighborhoodRows.length === 0 ||
      neighborhoodRows.some(row =>
        !row.geo_key || !row.province_id ||
        !row.municipality_id || !row.locality_id
      ))
  ) {
    return NextResponse.json(
      { ok: false, error: "Seleccioná una ubicación válida." },
      { status: 400 }
    )
  }
  const { data: atomicLeadId, error: atomicError } = await supabaseAdmin
    .rpc("create_lead_with_neighborhoods", {
      p_lead: leadPayload,
      p_neighborhoods: neighborhoodRows,
    })
  if (atomicError || !atomicLeadId) {
    console.error("atomic lead intake failed:", atomicError)
    return NextResponse.json(
      { ok: false, error: "No pudimos guardar tus datos y ubicación. Intentá nuevamente." },
      { status: 500 }
    )
  }
  leadRecord = { id: atomicLeadId as string }
} else {
const {
  data:
    insertedLeadRecord,

  error:
    leadWriteError,
} =
  await supabaseAdmin
    .from(
      "lead_intake"
    )
    .insert(
      leadPayload
    )
    .select(
      "id"
    )
    .single()

if (
  leadWriteError ||
  !insertedLeadRecord
) {
  console.error(
    "lead intake write error:",
    leadWriteError
  )

  return NextResponse.json(
    {
      ok: false,
      error:
        "No pudimos guardar tus datos",
    },
    {
      status: 500,
    }
  )
}


    leadRecord = { id: insertedLeadRecord.id }
    const neighborhoodResult =
      await insertLeadNeighborhoods({
        supabaseAdmin,

        leadId:
          insertedLeadRecord.id,

        intent,

        neighborhoodLabels:
          neighborhood_labels,

        neighborhoodSlugs:
          neighborhood_slugs,

        neighborhoodSlug:
          neighborhood_slug,

        zone,

        locationItems:
          location_items,
      })

    if (
      !neighborhoodResult.ok
    ) {
      console.error(
        "lead neighborhoods error:",
        {
          lead_id: insertedLeadRecord.id,
          result: neighborhoodResult,
        }
      )

      // Fail closed: never match, notify or attribute a lead with an
      // incomplete location. Compensate for the already-inserted lead.
      const { error: cleanupError } = await supabaseAdmin
        .from("lead_intake")
        .delete()
        .eq("id", insertedLeadRecord.id)

      if (cleanupError) {
        console.error("CRITICAL: orphan lead cleanup failed", {
          lead_id: insertedLeadRecord.id,
          error: cleanupError,
        })
      }

      return NextResponse.json(
        {
          ok: false,
          error: "No pudimos guardar la ubicación. Intentá nuevamente.",
        },
        { status: 500 }
      )
    }


}
const isolatedQaIntake =
  (process.env.VERCEL_GIT_COMMIT_REF === 'qa/verlo-e2e' && process.env.NEXT_PUBLIC_SUPABASE_URL === 'https://anptswspguyotnasoacq.supabase.co' && isAutomatedTestEmail(email)) ||
  (process.env.VERCEL_ENV === 'preview' && process.env.ATOMIC_LEAD_INTAKE_ENABLED === 'true' && isAutomatedTestEmail(email))

// Attribution is supplemental: never fail a successful intake for tracking.
const attributionKeys = ["utm_source","utm_medium","utm_campaign","utm_content","utm_term","fbclid","meta_campaign_id","meta_adset_id","meta_ad_id"] as const
const attribution: Record<string,string> = {}
let sourceParams: URLSearchParams | null = null
try { sourceParams = new URL(String(body.event_source_url || "")).searchParams } catch {}
for (const key of attributionKeys) {
  const value = String(body[key] || sourceParams?.get(key) || "").trim().slice(0,500)
  if (value) attribution[key] = value
}
for (const [canonical, utm] of [["meta_campaign_id","utm_campaign"],["meta_adset_id","utm_term"],["meta_ad_id","utm_content"]]) {
  if (!attribution[canonical] && /^\d{5,30}$/.test(attribution[utm] || "")) attribution[canonical] = attribution[utm]
}
if (Object.keys(attribution).length && leadRecord?.id) {
  const {error: attributionError} = await supabaseAdmin.from("lead_intake").update(attribution).eq("id",leadRecord.id)
  if (attributionError) console.error("lead attribution persistence failed", attributionError.code)
}

    // Keep the browser's existing ID for in-flight clients; the persisted ledger claims it once.
    const browserEventId = clean(body.event_id)
    const deferOwnerConversion = isDeferredOwnerConversion(role, intent)
    const eventId = deferOwnerConversion ? ownerConversionEventId(leadRecord.id) : /^[a-zA-Z0-9_-]{1,160}$/.test(browserEventId) ? browserEventId : `verlo_lead_${leadRecord.id}`

    const forwardedFor =
      req.headers.get(
        "x-forwarded-for"
      )

    const clientIpAddress =
      forwardedFor
        ?.split(",")[0]
        ?.trim() ||
      null

    const clientUserAgent =
      req.headers.get(
        "user-agent"
      ) ||
      null

    const fbp =
      clean(
        body.fbp
      ) ||
      null

    const fbc =
      clean(
        body.fbc
      ) ||
      null

    const eventSourceUrl =
      clean(
        body.event_source_url
      ) ||
      req.headers.get(
        "referer"
      ) ||
      "https://verlo.lat"

    // Suppress commercial conversions for known internal test accounts only.
    const suppressMetaLead = isolatedQaIntake || isAutomatedTestEmail(email) ||
      ["juanoddone29@gmail.com","juancho12oddone@gmail.com"].includes(String(email || "").trim().toLowerCase())
    // Only the server claims a stored lead for conversion. A missing ledger is not a successful send.
    const shouldTrack = !suppressMetaLead
    const claim = shouldTrack ? await supabaseAdmin.from("lead_meta_events").insert({
      lead_id: leadRecord.id, event_id: eventId, status: "pending"
    }) : null
    const trackingClaimed = shouldTrack && !claim?.error
    if (claim?.error) console.error("meta ledger claim failed", claim.error.code)
    const meta = trackingClaimed && !deferOwnerConversion ? await sendMetaCapiLead({
        eventId,

        eventSourceUrl,

        email,
        phone,

        fullName:
          full_name,

        clientIpAddress,
        clientUserAgent,

        fbp,
        fbc,

        role,
        intent,
        zone,
      }) : {ok:suppressMetaLead || (trackingClaimed && deferOwnerConversion),skipped:true,reason:suppressMetaLead?"isolated_preview_qa":trackingClaimed && deferOwnerConversion?"awaiting_owner_media":"ledger_claim_failed",error:undefined}
    if (trackingClaimed && !deferOwnerConversion) {
      const response = "response" in meta ? meta.response as {events_received?:number}|null : null
      const status = meta.skipped ? "skipped" : meta.ok && response?.events_received === 1 ? "sent" : "failed"
      const {error: ledgerError} = await supabaseAdmin.from("lead_meta_events").update({
        status,completed_at:new Date().toISOString(),http_status:"status" in meta ? meta.status : null
      }).eq("lead_id",leadRecord.id)
      if (ledgerError) console.error("meta ledger update failed",ledgerError.code)
      if (status === "failed") console.error("meta capi delivery failed")
    }

    const matchResult =
      await createLeadMatches({
        supabaseAdmin,

        lead: {
          id:
            leadRecord.id,

          email,

          role,
          intent,

          phone_normalized,

          neighborhood_slugs,
          neighborhood_slug,

          desired_property_type,
          desired_property_types,
          property_type,

          desired_rooms,
          property_rooms,

          budget_max,
          approx_price_number,

          move_timing,
          availability_status,

          income_proof_type,
          income_range,
          income_max,

          guarantee_types,

          accepted_income_proof_types,
          min_income_ratio,
          accepted_guarantee_types,
        },
      })

    if (matchResult.ok) {
      try { await notifyDirectReady(supabaseAdmin,{leadId:leadRecord.id}) } catch { console.error("direct_ready_intake_failed") }
    }

    if (
      !matchResult.ok
    ) {
      console.error(
        "lead matching error:",
        matchResult
      )
    }

const pushEvents = {
  intake:
    null as unknown,

  matches:
    [] as unknown[],
}

if (!isolatedQaIntake) try {
  pushEvents.intake =
    await postInternal(
      req,
      "/api/push/intake-confirmation",
      {
        lead_id:
          leadRecord.id,

        role,
      }
    )
} catch (
  pushError
) {
  console.error(
    "intake push event error:",
    pushError
  )
}

const createdMatchIds =
  Array.isArray(
    (
      matchResult as {
        match_ids?: unknown[]
      }
    ).match_ids
  )
    ? (
        matchResult as {
          match_ids:
            unknown[]
        }
      ).match_ids
        .map(
          (
            value
          ) =>
            clean(
              value
            )
        )
        .filter(
          Boolean
        )
    : []

// =========================================================
// MATCH CREATED — UNA NOTIFICACIÓN POR PERSONA Y POR CORRIDA
//
// Un tenant puede tener:
// - varios matches creados en la misma corrida;
// - varias búsquedas históricas con el mismo teléfono/email.
//
// No enviamos un email/push/WhatsApp por cada fila de match.
// Elegimos un match representativo por identidad del tenant y
// notificamos una sola vez. El enlace sigue siendo privado y
// apunta al listado de matches de la búsqueda elegida.
// =========================================================

let notificationMatchIds =
  createdMatchIds

if (
  createdMatchIds.length >
  0
) {
  try {
    const {
      data:
        createdMatches,
      error:
        createdMatchesError,
    } =
      await supabaseAdmin
        .from(
          "lead_matches"
        )
        .select(
          "id, tenant_lead_id"
        )
        .in(
          "id",
          createdMatchIds
        )

    if (
      createdMatchesError
    ) {
      throw createdMatchesError
    }

    const tenantLeadIds =
      Array.from(
        new Set(
          (
            createdMatches ||
            []
          )
            .map(
              (
                match: any
              ) =>
                clean(
                  match
                    .tenant_lead_id
                )
            )
            .filter(
              Boolean
            )
        )
      )

    const {
      data:
        tenantIdentityRows,
      error:
        tenantIdentityError,
    } =
      tenantLeadIds.length >
      0
        ? await supabaseAdmin
            .from(
              "lead_intake"
            )
            .select(
              "id, email, phone_normalized, created_at"
            )
            .in(
              "id",
              tenantLeadIds
            )
        : {
            data: [],
            error: null,
          }

    if (
      tenantIdentityError
    ) {
      throw tenantIdentityError
    }

    const tenantIdentityById =
      new Map<
        string,
        {
          identity: string
          createdAt: number
        }
      >()

    for (
      const tenantRow
      of tenantIdentityRows ||
      []
    ) {
      const tenantId =
        clean(
          tenantRow.id
        )

      const phoneKey =
        clean(
          tenantRow
            .phone_normalized
        )

      const emailKey =
        clean(
          tenantRow.email
        )
          .toLowerCase()

      const identity =
        phoneKey
          ? `phone:${phoneKey}`
          : emailKey
            ? `email:${emailKey}`
            : `lead:${tenantId}`

      const createdAt =
        new Date(
          tenantRow
            .created_at ||
          0
        ).getTime()

      tenantIdentityById.set(
        tenantId,
        {
          identity,
          createdAt:
            Number.isFinite(
              createdAt
            )
              ? createdAt
              : 0,
        }
      )
    }

    const orderedMatches =
      [
        ...(
          createdMatches ||
          []
        ),
      ].sort(
        (
          a: any,
          b: any
        ) => {
          const aTenantId =
            clean(
              a
                .tenant_lead_id
            )

          const bTenantId =
            clean(
              b
                .tenant_lead_id
            )

          return (
            (
              tenantIdentityById
                .get(
                  bTenantId
                )
                ?.createdAt ||
              0
            ) -
            (
              tenantIdentityById
                .get(
                  aTenantId
                )
                ?.createdAt ||
              0
            )
          )
        }
      )

    const seenTenantIdentities =
      new Set<string>()

    notificationMatchIds =
      orderedMatches
        .filter(
          (
            match: any
          ) => {
            const tenantId =
              clean(
                match
                  .tenant_lead_id
              )

            const identity =
              tenantIdentityById
                .get(
                  tenantId
                )
                ?.identity ||
              `lead:${tenantId}`

            if (
              seenTenantIdentities
                .has(
                  identity
                )
            ) {
              return false
            }

            seenTenantIdentities
              .add(
                identity
              )

            return true
          }
        )
        .map(
          (
            match: any
          ) =>
            clean(
              match.id
            )
        )
        .filter(
          Boolean
        )

    console.log(
      "match-created notification aggregation:",
      {
        matches_created:
          createdMatchIds.length,

        notifications_to_send:
          notificationMatchIds.length,
      }
    )
  } catch (
    aggregationError
  ) {
    console.error(
      "match-created notification aggregation error:",
      aggregationError
    )
  }
}

// Matches are grouped into one recipient-level daily digest. Do not
// perform a POST or send Push/Email for each individual match.
// Non-match business actions retain their immediate notifications.
if (!isolatedQaIntake) {
  pushEvents.matches = notificationMatchIds.map(matchId => ({
    match_id: matchId,
    ok: true,
    queued_for_daily_digest: true,
    immediate_send: false,
  }))
}

    const matchSummary =
      await getLeadMatchSummary({
        supabaseAdmin,

        leadId:
          leadRecord.id,

        role,
      })

const qaGeoResult = isolatedQaIntake && leadRecord
  ? await supabaseAdmin.from("lead_neighborhoods")
      .select("province_id,municipality_id,locality_id,geo_key")
      .eq("lead_id", leadRecord.id)
  : null
if (qaGeoResult?.error) {
  console.error("QA persisted georef lookup failed", qaGeoResult.error)
  return NextResponse.json({ ok: false, error: "QA georef verification failed" }, { status: 500 })
}
return NextResponse.json({
  ok: true,
  ...(isolatedQaIntake ? { qa_persisted_georef: qaGeoResult?.data || [] } : {}),

  meta,
  meta_lead_suppressed: !trackingClaimed || deferOwnerConversion,

  tags,

  match_result:
    matchResult,

  push_events:
    pushEvents,

  match_summary:
    matchSummary,

  event_id:
    eventId,

  lead_id:
    leadRecord?.id ||
    null,
  ...(role === "tenant" && body?.request_caucion === true && leadRecord?.id
    ? { caucion_access_token: signCaucionLead(leadRecord.id) }
    : {}),
})
  } catch (err) {
    console.error(
      "lead intake api error:",
      err
    )

    return NextResponse.json(
      {
        ok: false,
        error:
          "Error inesperado",
      },
      {
        status: 500,
      }
    )
  }
}

