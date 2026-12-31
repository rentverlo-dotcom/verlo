import { readContractCaucion } from "@/lib/direct-contact/contract-caucion"
import { type ClosingMatchRow, DIRECT_MATCH_SELECT, closingOpened, closingStarted } from "@/lib/direct-contact/flow"
import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  createClient,
} from "@supabase/supabase-js"

import {
  createR2ReadUrl,
} from "@/lib/r2"
import { getVerloContractPricing } from "@/lib/payments/caucion-contract-discount"
import { checkPowerMarketSigningApproval } from "@/lib/powermarket/signing-approval"
import { resolveVerifiedTenantDni } from "@/lib/signatura/verified-tenant-document"
import { propertyZoneMismatch } from "@/lib/contracts/property-location"

export const runtime =
  "nodejs"

export const dynamic =
  "force-dynamic"

function clean(
  value: unknown
) {
  return String(
    value || ""
  ).trim()
}

function nullableString(
  value: unknown
) {
  const result =
    clean(value)

  return result ||
    null
}

function filenameFromKey(
  key: string | null
) {
  if (!key) {
    return null
  }

  const parts =
    key.split("/")

  return (
    parts[
      parts.length - 1
    ] ||
    null
  )
}

function guessContentType(
  key: string | null
) {
  const value =
    clean(key)
      .toLowerCase()

  if (
    value.endsWith(
      ".jpg"
    ) ||
    value.endsWith(
      ".jpeg"
    )
  ) {
    return "image/jpeg"
  }

  if (
    value.endsWith(
      ".png"
    )
  ) {
    return "image/png"
  }

  if (
    value.endsWith(
      ".webp"
    )
  ) {
    return "image/webp"
  }

  if (
    value.endsWith(
      ".pdf"
    )
  ) {
    return "application/pdf"
  }

  if (
    value.endsWith(
      ".mp4"
    )
  ) {
    return "video/mp4"
  }

  if (
    value.endsWith(
      ".mov"
    )
  ) {
    return "video/quicktime"
  }

  return null
}

function extractGuaranteeProofKey(
  moveNotes: string | null
) {
  const text =
    clean(moveNotes)

  if (!text) {
    return null
  }

  const lines =
    text.split(
      /\r?\n/
    )

  const guaranteeLine =
    lines.find(
      line =>
        line
          .trim()
          .toLowerCase()
          .startsWith(
            "garantía / seguro / caución:"
          )
    )

  if (
    !guaranteeLine
  ) {
    return null
  }

  const value =
    guaranteeLine
      .split(":")
      .slice(1)
      .join(":")
      .trim()

  return value ||
    null
}

function cleanHumanMoveNotes(
  moveNotes: string | null
) {
  const text =
    clean(moveNotes)

  if (!text) {
    return null
  }

  const cleaned =
    text
      .split(
        /\r?\n/
      )
      .filter(
        line =>
          !line
            .trim()
            .toLowerCase()
            .startsWith(
              "garantía / seguro / caución:"
            )
      )
      .join("\n")
      .trim()

  return cleaned ||
    null
}

async function safeSignedUrl(
  key: string | null
) {
  if (!key) {
    return null
  }

  try {
    return await createR2ReadUrl({
      key,
      expiresSeconds:
        900,
    })
  } catch (
    error
  ) {
    console.error(
      "R2 read URL error:",
      key,
      error
    )

    return null
  }
}

export async function GET(
  request: NextRequest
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
            "Missing Supabase env vars",
        },
        {
          status: 500,
        }
      )
    }

    const supabase =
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

    const token =
      clean(
        request
          .nextUrl
          .searchParams
          .get(
            "token"
          )
      )

    if (!token) {
      return NextResponse.json(
        {
          ok: false,

          error:
            "Missing token",
        },
        {
          status: 400,
        }
      )
    }

    // =========================================================
    // 1. TOKEN DE CIERRE
    // =========================================================

    const {
      data:
        accessToken,

      error:
        tokenError,
    } =
      await supabase
        .from(
          "lead_contract_access_tokens"
        )
        .select(`
          id,
          contract_id,
          lead_id,
          role,
          expires_at,
          revoked_at,
          first_opened_at,
          open_count
        `)
        .eq(
          "token",
          token
        )
        .single()

    if (
      tokenError ||
      !accessToken
    ) {
      return NextResponse.json(
        {
          ok: false,

          error:
            "Invalid token",
        },
        {
          status: 404,
        }
      )
    }

    if (
      accessToken
        .revoked_at
    ) {
      return NextResponse.json(
        {
          ok: false,

          error:
            "Token revoked",
        },
        {
          status: 403,
        }
      )
    }

    if (
      accessToken
        .expires_at &&
      new Date(
        accessToken
          .expires_at
      ).getTime() <
        Date.now()
    ) {
      return NextResponse.json(
        {
          ok: false,

          error:
            "Expired token",
        },
        {
          status: 403,
        }
      )
    }

    if (
      accessToken.role !==
        "tenant" &&
      accessToken.role !==
        "owner"
    ) {
      return NextResponse.json(
        {
          ok: false,

          error:
            "Invalid closing role",
        },
        {
          status: 403,
        }
      )
    }

    // =========================================================
    // 1.B TRAZABILIDAD DE APERTURA
    // =========================================================

    const openedAt =
      new Date().toISOString()

    const {
      error:
        trackingError,
    } =
      await supabase
        .from(
          "lead_contract_access_tokens"
        )
        .update({
          first_opened_at:
            accessToken
              .first_opened_at ||
            openedAt,

          last_opened_at:
            openedAt,

          open_count:
            Number(
              accessToken
                .open_count ||
              0
            ) + 1,
        })
        .eq(
          "id",
          accessToken.id
        )

    if (
      trackingError
    ) {
      console.error(
        "closing access tracking error:",
        trackingError
      )
    }

    // =========================================================
    // 2. CONTRATO
    // =========================================================

    const {
      data:
        contract,

      error:
        contractError,
    } =
      await supabase
        .from(
          "lead_contracts"
        )
        .select(`
          id,
          lead_match_id,
          tenant_lead_id,
          owner_lead_id,
          status,
          monthly_price,
          deposit,
          start_date,
          end_date,
          adjustment_method,
          terms_json,
          content,
          tenant_agreed_at,
          owner_agreed_at,
          created_at,
          updated_at
        `)
        .eq(
          "id",
          accessToken
            .contract_id
        )
        .single()

    if (
      contractError ||
      !contract
    ) {
      return NextResponse.json(
        {
          ok: false,

          error:
            "Contract not found",
        },
        {
          status: 404,
        }
      )
    }

    const expectedLeadId =
      accessToken.role ===
      "tenant"
        ? contract
            .tenant_lead_id
        : contract
            .owner_lead_id

    if (
      accessToken
        .lead_id !==
      expectedLeadId
    ) {
      return NextResponse.json(
        {
          ok: false,

          error:
            "Token does not belong to this contract party",
        },
        {
          status: 403,
        }
      )
    }

    // =========================================================
    // 3. MATCH
    // =========================================================

    const {
      data:
        match,

      error:
        matchError,
    } =
      await supabase
        .from(
          "lead_matches"
        )
        .select<string, ClosingMatchRow>(`
          id${DIRECT_MATCH_SELECT},
          score,
          status,
          tenant_lead_id,
          owner_lead_id,
          tenant_interest_at,
          tenant_verified_at,
          owner_interest_at,
          ready_to_connect_at,
          tenant_post_visit_decision,
          tenant_post_visit_decided_at,
          owner_post_visit_decision,
          owner_post_visit_decided_at,
          tenant_paid_at
        `)
        .eq(
          "id",
          contract
            .lead_match_id
        )
        .single()

    if (
      matchError ||
      !match
    ) {
      return NextResponse.json(
        {
          ok: false,

          error:
            "Match not found",
        },
        {
          status: 404,
        }
      )
    }

    if (
      !closingOpened(match)
    ) {
      return NextResponse.json(
        {
          ok: false,

          error:
            "Match is not ready to close",
        },
        {
          status: 409,
        }
      )
    }

    if (
      match
        .tenant_lead_id !==
        contract
          .tenant_lead_id ||
      match
        .owner_lead_id !==
        contract
          .owner_lead_id
    ) {
      return NextResponse.json(
        {
          ok: false,

          error:
            "Contract parties do not match lead match",
        },
        {
          status: 409,
        }
      )
    }

    // =========================================================
    // 4. TENANT + OWNER
    // =========================================================

    const {
      data:
        people,

      error:
        peopleError,
    } =
      await supabase
        .from(
          "lead_intake"
        )
        .select(`
          id,
          full_name,
          email,
          phone,
          phone_normalized,
          zone,
          area_macro,
          neighborhood_labels,
          property_type,
          property_rooms,
          approx_price,
          approx_price_number,
          availability_status,
          income_proof_type,
          income_range,
          income_max,
          guarantee_types,
          accepted_guarantee_types
        `)
        .in(
          "id",
          [
            contract
              .tenant_lead_id,

            contract
              .owner_lead_id,
          ]
        )

    if (
      peopleError
    ) {
      throw new Error(
        peopleError
          .message
      )
    }

    const tenant =
      (
        people ||
        []
      ).find(
        person =>
          person.id ===
          contract
            .tenant_lead_id
      )

    const owner =
      (
        people ||
        []
      ).find(
        person =>
          person.id ===
          contract
            .owner_lead_id
      )

    if (
      !tenant ||
      !owner
    ) {
      return NextResponse.json(
        {
          ok: false,

          error:
            "Tenant or owner not found",
        },
        {
          status: 404,
        }
      )
    }

    // =========================================================
    // 5. VERIFICACIÓN TENANT
    // =========================================================

    const verificationFields = `
      id,
      lead_id,
      match_id,
      document_number,
      dni_front_path,
      dni_back_path,
      selfie_path,
      income_proof_path,
      employment_status,
      income_range,
      guarantee_type,
      move_notes,
      status,
      reviewed_at,
      created_at
    `

    const {
      data:
        reusableVerification,

      error:
        reusableVerificationError,
    } =
      await supabase
        .from(
          "tenant_verifications"
        )
        .select(
          verificationFields
        )
        .eq(
          "lead_id",
          contract
            .tenant_lead_id
        )
        .is(
          "match_id",
          null
        )
        .order(
          "created_at",
          {
            ascending:
              false,
          }
        )
        .limit(1)
        .maybeSingle()

    if (
      reusableVerificationError
    ) {
      console.error(
        "closing reusable tenant verification lookup error:",
        reusableVerificationError
      )
    }

    let tenantVerification =
      reusableVerification

    if (
      !tenantVerification
    ) {
      const {
        data:
          historicalVerification,

        error:
          historicalVerificationError,
      } =
        await supabase
          .from(
            "tenant_verifications"
          )
          .select(
            verificationFields
          )
          .eq(
            "lead_id",
            contract
              .tenant_lead_id
          )
          .order(
            "created_at",
            {
              ascending:
                false,
            }
          )
          .limit(1)
          .maybeSingle()

      if (
        historicalVerificationError
      ) {
        console.error(
          "closing historical tenant verification lookup error:",
          historicalVerificationError
        )
      }

      tenantVerification =
        historicalVerification
    }

    const guaranteeProofKey =
      extractGuaranteeProofKey(
        tenantVerification
          ?.move_notes ||
        null
      )

    const humanMoveNotes =
      cleanHumanMoveNotes(
        tenantVerification
          ?.move_notes ||
        null
      )

    // =========================================================
    // 6. COMPLETION PROPIEDAD
    // =========================================================

    const {
      data:
        completion,

      error:
        completionError,
    } =
      await supabase
        .from(
          "owner_property_completions"
        )
        .select(`
          id,
          private_address,
          floor_unit,
          expenses_amount,
          availability_status,
          requirements,
          visit_conditions,
          property_notes,
          status,
          created_at
        `)
        .eq(
          "lead_id",
          contract
            .owner_lead_id
        )
        .order(
          "created_at",
          {
            ascending:
              false,
          }
        )
        .limit(1)
        .maybeSingle()

    if (
      completionError
    ) {
      console.error(
        "closing completion lookup error:",
        completionError
      )
    }

    // =========================================================
    // 7. MULTIMEDIA DE LA PROPIEDAD
    // =========================================================

    let propertyMedia:
      Array<{
        id: string
        type: string
        url: string | null
        key: string | null
        filename: string | null
        content_type: string | null
        position: number
        available: boolean
      }> = []

    // Each Tradicionales owner_new_listing lead identifies ONE property.
    // Its initial and later uploads all belong to that property, regardless
    // of whether a later owner completion exists.
    if (
      contract.owner_lead_id
    ) {
      const {
        data:
          mediaRows,

        error:
          mediaError,
      } =
        await supabase
          .from(
            "owner_property_media"
          )
          .select(`
            id,
            media_type,
            r2_key,
            public_url,
            original_filename,
            content_type,
            position
          `)
          .eq(
            "lead_id",
            contract.owner_lead_id
          )
          .order(
            "position",
            {
              ascending:
                true,
            }
          )

      if (
        mediaError
      ) {
        console.error(
          "closing property media lookup error:",
          mediaError
        )
      } else {
        propertyMedia =
          await Promise.all(
            (
              mediaRows ||
              []
            ).map(
              async (
                item
              ) => {
                const key =
                  nullableString(
                    item
                      .r2_key
                  )

                const signedUrl =
                  await safeSignedUrl(
                    key
                  )

                const fallbackUrl =
                  nullableString(
                    item
                      .public_url
                  )

                return {
                  id:
                    item.id,

                  type:
                    item
                      .media_type ||
                    (
                      item
                        .content_type
                        ?.startsWith(
                          "video/"
                        )
                        ? "video"
                        : "photo"
                    ),

                  url:
                    signedUrl ||
                    fallbackUrl,

                  key,

                  filename:
                    nullableString(
                      item
                        .original_filename
                    ) ||
                    filenameFromKey(
                      key
                    ),

                  content_type:
                    nullableString(
                      item
                        .content_type
                    ) ||
                    guessContentType(
                      key
                    ),

                  position:
                    Number(
                      item
                        .position ||
                        0
                    ),

                  available:
                    Boolean(
                      key ||
                      fallbackUrl
                    ),
                }
              }
            )
          )
      }
    }

    // The matched tenant's server-validated identity is authoritative after
    // Signatura's authenticated webhook and provider verification. Never
    // require re-uploading biometric photos during contract closing.
    const signaturaTenantVerified = Boolean(match.tenant_verified_at)

    // =========================================================
    // 8. DOCUMENTOS PRIVADOS DEL TENANT
    // =========================================================

    let tenantDocuments:
      Array<{
        kind: string
        label: string
        key: string | null
        url: string | null
        filename: string | null
        content_type: string | null
        available: boolean
        readable: boolean
      }> = []

    if (
      accessToken.role ===
      "owner"
    ) {
      const rawDocuments =
        [
          {
            kind:
              "dni_front",

            label:
              "DNI — frente",

            key:
              nullableString(
                tenantVerification
                  ?.dni_front_path
              ),
          },
          {
            kind:
              "dni_back",

            label:
              "DNI — dorso",

            key:
              nullableString(
                tenantVerification
                  ?.dni_back_path
              ),
          },
          {
            kind:
              "selfie",

            label:
              "Selfie de validación",

            key:
              nullableString(
                tenantVerification
                  ?.selfie_path
              ),
          },
          {
            kind:
              "income_proof",

            label:
              "Comprobante de ingresos",

            key:
              nullableString(
                tenantVerification
                  ?.income_proof_path
              ),
          },
          {
            kind:
              "guarantee_proof",

            label:
              "Comprobante de garantía",

            key:
              guaranteeProofKey,
          },
        ]

      tenantDocuments =
        await Promise.all(
          rawDocuments
            .filter(document => !signaturaTenantVerified ||
              !["dni_front", "dni_back", "selfie"].includes(document.kind))
            .map(
            async (
              document
            ) => {
              const url =
                await safeSignedUrl(
                  document
                    .key
                )

              return {
                kind:
                  document.kind,

                label:
                  document.label,

                key:
                  document.key,

                url,

                filename:
                  filenameFromKey(
                    document
                      .key
                  ),

                content_type:
                  guessContentType(
                    document
                      .key
                  ),

                available:
                  Boolean(
                    document
                      .key
                  ),

                readable:
                  Boolean(
                    url
                  ),
              }
            }
          )
        )
    }

    // =========================================================
    // 9. TERMS JSON
    // =========================================================

    const terms =
      contract
        .terms_json &&
      typeof contract
        .terms_json ===
        "object"
        ? contract
            .terms_json as Record<
              string,
              unknown
            >
        : {}

    // =========================================================
    // 10. TENANT LEGAL
    // =========================================================

    // A signed identity is authoritative only when its DNI was recovered
    // from the original approved Signatura biometrics. No unverified fallback.
    const tenantDni = signaturaTenantVerified
      ? await resolveVerifiedTenantDni(supabase, tenant.email)
      : (
        nullableString(terms.tenant_dni) ||
        nullableString(tenantVerification?.document_number)
      )

    const tenantLegal = {
      full_name:
        nullableString(
          tenant
            .full_name
        ),

      dni:
        tenantDni,

      tax_id:
        nullableString(
          terms
            .tenant_tax_id
        ),

      civil_status:
        nullableString(
          terms
            .tenant_civil_status
        ),

      legal_address:
        nullableString(
          terms
            .tenant_legal_address
        ),

      city:
        nullableString(
          terms
            .tenant_city
        ),

      province:
        nullableString(
          terms
            .tenant_province
        ),

      country:
        nullableString(
          terms
            .tenant_country
        ) ||
        "Argentina",

      postal_code:
        nullableString(
          terms
            .tenant_postal_code
        ),

      phone:
        nullableString(
          tenant
            .phone_normalized ||
          tenant
            .phone
        ),

      email:
        nullableString(
          tenant
            .email
        ),
    }

    // =========================================================
    // 11. OWNER LEGAL
    // =========================================================

    const ownerLegal = {
      full_name:
        nullableString(
          owner
            .full_name
        ),

      dni:
        nullableString(
          terms
            .owner_dni
        ),

      tax_id:
        nullableString(
          terms
            .owner_tax_id
        ),

      civil_status:
        nullableString(
          terms
            .owner_civil_status
        ),

      legal_address:
        nullableString(
          terms
            .owner_legal_address
        ),

      city:
        nullableString(
          terms
            .owner_city
        ),

      province:
        nullableString(
          terms
            .owner_province
        ),

      country:
        nullableString(
          terms
            .owner_country
        ) ||
        "Argentina",

      postal_code:
        nullableString(
          terms
            .owner_postal_code
        ),

      phone:
        nullableString(
          owner
            .phone_normalized ||
          owner
            .phone
        ),

      email:
        nullableString(
          owner
            .email
        ),

      acting_as:
        nullableString(
          terms
            .owner_acting_as
        ) ||
        "owner",

      power_details:
        nullableString(
          terms
            .owner_power_details
        ),
    }

    // =========================================================
    // 12. LUGAR CELEBRACIÓN
    // =========================================================

    const signingPlace = {
      city:
        nullableString(
          terms
            .signing_city
        ),

      province:
        nullableString(
          terms
            .signing_province
        ),

      country:
        nullableString(
          terms
            .signing_country
        ) ||
        "Argentina",
    }

    // =========================================================
    // 13. INMUEBLE CONTRACTUAL
    // =========================================================

    const propertyLegal = {
      street:
        nullableString(
          terms
            .property_street
        ),

      number:
        nullableString(
          terms
            .property_number
        ),

      floor:
        nullableString(
          terms
            .property_floor
        ),

      unit:
        nullableString(
          terms
            .property_unit
        ),

      city:
        nullableString(
          terms
            .property_city
        ),

      province:
        nullableString(
          terms
            .property_province
        ),

      country:
        nullableString(
          terms
            .property_country
        ) ||
        "Argentina",

      postal_code:
        nullableString(
          terms
            .property_postal_code
        ),

      private_address:
        nullableString(
          completion
            ?.private_address
        ),

      floor_unit:
        nullableString(
          completion
            ?.floor_unit
        ),
    }

    // =========================================================
    // 14. AMOBLAMIENTO
    // =========================================================

    const furnishing = {
      status:
        nullableString(
          terms
            .furnishing_status
        ),

      inventory:
        nullableString(
          terms
            .furnishing_inventory
        ),

      condition_notes:
        nullableString(
          terms
            .furnishing_condition_notes
        ),
    }

    // =========================================================
    // 15. COMPLETITUD
    // =========================================================

    const tenantLegalComplete =
      Boolean(
        tenantLegal
          .full_name &&
        tenantLegal
          .dni &&
        tenantLegal
          .civil_status &&
        tenantLegal
          .legal_address &&
        tenantLegal
          .city &&
        tenantLegal
          .province &&
        tenantLegal
          .country
      )

    const ownerIdentification =
      ownerLegal.dni ||
      ownerLegal.tax_id

    const ownerLegalComplete =
      Boolean(
        ownerLegal
          .full_name &&
        ownerIdentification &&
        ownerLegal
          .civil_status &&
        ownerLegal
          .legal_address &&
        ownerLegal
          .city &&
        ownerLegal
          .province &&
        ownerLegal
          .country
      )

    const propertyLocationError=propertyZoneMismatch(owner.zone,propertyLegal.city,propertyLegal.province)
    const propertyLegalComplete =
      !propertyLocationError && Boolean(
        propertyLegal
          .street &&
        propertyLegal
          .number &&
        propertyLegal
          .city &&
        propertyLegal
          .province &&
        propertyLegal
          .country
      )

    const signingPlaceComplete =
      Boolean(
        signingPlace
          .city &&
        signingPlace
          .province &&
        signingPlace
          .country
      )

    const furnishingComplete =
      Boolean(
        furnishing
          .status
      )

    const legalDataComplete =
      tenantLegalComplete &&
      ownerLegalComplete &&
      propertyLegalComplete &&
      signingPlaceComplete &&
      furnishingComplete

// =========================================================
// 16. ESTADO DE ASSETS PARA REVISIÓN
//
// TENANT:
// - debe poder revisar multimedia de la propiedad.
//
// OWNER:
// - debe existir validación submitted.
// - DNI frente obligatorio.
// - DNI dorso obligatorio.
// - selfie obligatoria.
// - los 3 deben poder abrirse.
//
// Comprobante de ingresos y garantía son adicionales.
// No bloquean si no fueron cargados.
// Si existen, igualmente se muestran.
// =========================================================

const propertyAssetsExpected =
  accessToken.role ===
    "tenant"

const tenantDocumentsExpected =
  accessToken.role === "owner" && !signaturaTenantVerified

// =========================================================
// 16A. MULTIMEDIA PROPIEDAD
// =========================================================

const propertyMediaReadable =
  !propertyAssetsExpected ||
  (
    propertyMedia.length >
      0 &&
    propertyMedia.every(
      item =>
        Boolean(
          item.url
        )
    )
  )

// =========================================================
// 16B. DOCUMENTOS TENANT
// =========================================================

const existingTenantDocuments =
  tenantDocuments.filter(
    document =>
      document.available
  )

const REQUIRED_TENANT_DOCUMENTS = [
  "dni_front",
  "dni_back",
  "selfie",
]

const requiredTenantDocuments =
  REQUIRED_TENANT_DOCUMENTS.map(
    kind =>
      tenantDocuments.find(
        document =>
          document.kind ===
          kind
      )
  )

const requiredTenantDocumentsAvailable =
  requiredTenantDocuments.every(
    document =>
      Boolean(
        document?.available
      )
  )

const requiredTenantDocumentsReadable =
  requiredTenantDocuments.every(
    document =>
      Boolean(
        document?.available &&
        document?.readable &&
        document?.url
      )
  )

const tenantVerificationSubmitted =
  tenantVerification
    ?.status ===
  "submitted"

const tenantDocumentsReadable =
  !tenantDocumentsExpected ||
  (
    Boolean(
      tenantVerification
    ) &&
    tenantVerificationSubmitted &&
    Boolean(
      tenantVerification
        ?.document_number
    ) &&
    requiredTenantDocumentsAvailable &&
    requiredTenantDocumentsReadable
  )

// =========================================================
// 16C. RESULTADO FINAL
// =========================================================

const reviewAssetsReady =
  propertyMediaReadable &&
  tenantDocumentsReadable

    // =========================================================
    // 17. RESPONSE
    // =========================================================

    // Both contract parties can see the status of a caucion application,
    // never the private applicant documents or underwriting details.
    const {data:insuranceApplications,error:insuranceError}=await readContractCaucion(supabase,contract.id,contract.tenant_lead_id,"id,status,decision_expires_at",{exclude:["draft","withdrawn","expired"]})
    if(insuranceError) throw insuranceError
    const insurance = insuranceApplications?.length === 1 ? insuranceApplications[0] : null
    const caucionStatus = insurance
      ? insurance.decision_expires_at && Date.parse(insurance.decision_expires_at) <= Date.now()
        ? "expired" : insurance.status
      : null

    // PowerMarket approval is contract-version-specific; never infer it from
    // precalification or a quote.
    const partnerGate = insurance ? await checkPowerMarketSigningApproval(supabase, {
      contractId: contract.id,
      tenantLeadId: contract.tenant_lead_id,
      contractContent: String(contract.content || ""),
    }) : null

    // Only the validated tenant sees contract pricing; owners never pay the fee.
    const contractPricing = accessToken.role === "tenant"
      ? await getVerloContractPricing(supabase, contract.id, contract.tenant_lead_id, partnerGate?.reason === "operation_approved")
      : null

    // The immutable Signatura archive and an activated rental are the final
    // authority; lead_contracts.status may remain "agreed" historically.
    const { data: signing, error: signingError } = await supabase
      .from("signatura_contract_signings")
      .select("status,archived_pdf_key")
      .eq("lead_contract_id",contract.id).maybeSingle()
    if(signingError)throw signingError
    const { data: rental, error: rentalError } = await supabase
      .from("rentals").select("status,activated_at")
      .eq("lead_contract_id",contract.id).maybeSingle()
    if(rentalError)throw rentalError
    const signingCompleted = signing?.status === "completed" &&
      Boolean(signing.archived_pdf_key) && rental?.status === "active" &&
      Boolean(rental.activated_at)

    return NextResponse.json({
      ok: true,

      contract_pricing: contractPricing,
      signing_completed: signingCompleted,
      rental_active: signingCompleted,
      caucion: caucionStatus ? {status:caucionStatus,operation_approved:partnerGate?.allowed === true} : null,

      viewer: {
        role:
          accessToken
            .role,

        lead_id:
          accessToken
            .lead_id,
      },

      contract: {
        id:
          contract.id,

        match_id:
          contract
            .lead_match_id,

        status:
          contract.status,

        monthly_price:
          contract
            .monthly_price,

        deposit:
          contract
            .deposit,

        start_date:
          contract
            .start_date,

        end_date:
          contract
            .end_date,

        adjustment_method:
          contract
            .adjustment_method,

        // An ungenerated economic draft is private to the owner.
        terms: accessToken.role === "owner" ? terms
          : Object.fromEntries(Object.entries(terms).filter(([key]) => key !== "owner_economic_draft")),

        content:
          contract.content,

        tenant_agreed:
          Boolean(
            contract
              .tenant_agreed_at
          ),

        owner_agreed:
          Boolean(
            contract
              .owner_agreed_at
          ),

        tenant_agreed_at:
          contract
            .tenant_agreed_at,

        owner_agreed_at:
          contract
            .owner_agreed_at,

        created_at:
          contract
            .created_at,

        updated_at:
          contract
            .updated_at,
      },

      match: {
        direct_closing_started_at: (match as {direct_closing_started_at?:string|null}).direct_closing_started_at || null,
        id:
          match.id,

        score:
          Number(
            match.score ||
              0
          ),

        status:
          match.status,

        ready_to_connect_at:
          match
            .ready_to_connect_at,

        tenant_post_visit_decision:
          match
            .tenant_post_visit_decision,

        tenant_post_visit_decided_at:
          match
            .tenant_post_visit_decided_at,

        owner_post_visit_decision:
          match
            .owner_post_visit_decision,

        owner_post_visit_decided_at:
          match
            .owner_post_visit_decided_at,

        tenant_paid_at:
          match
            .tenant_paid_at ||
          null,
      },

      tenant: {
        id:
          tenant.id,

        full_name:
          tenant
            .full_name,

        email:
          tenant
            .email,

        phone:
          tenant
            .phone_normalized ||
          tenant
            .phone,

        document_number:
          tenantDni,

        verification_status:
          signaturaTenantVerified ? "verified" :
          tenantVerification
            ?.status ||
          null,
      },

      owner: {
        id:
          owner.id,

        full_name:
          owner
            .full_name,

        email:
          owner
            .email,

        phone:
          owner
            .phone_normalized ||
          owner
            .phone,
      },

      legal: {
        tenant:
          tenantLegal,

        owner:
          ownerLegal,

        signing_place:
          signingPlace,

        property:
          propertyLegal,
        property_location_warning:propertyLocationError,

        furnishing,

        completeness: {
          tenant:
            tenantLegalComplete,

          owner:
            ownerLegalComplete,

          property:
            propertyLegalComplete,

          signing_place:
            signingPlaceComplete,

          furnishing:
            furnishingComplete,

          all:
            legalDataComplete,
        },
      },

      property: {
        accepted_guarantee_types: Array.isArray(owner.accepted_guarantee_types) ? owner.accepted_guarantee_types : [],
        address:
          completion
            ?.private_address ||
          null,

        floor_unit:
          completion
            ?.floor_unit ||
          null,

        neighborhood:
          owner
            .neighborhood_labels?.[0] ||
          owner
            .area_macro ||
          owner
            .zone ||
          null,

        property_type:
          owner
            .property_type ||
          null,

        rooms:
          owner
            .property_rooms ||
          null,

        approx_price:
          owner
            .approx_price ||
          null,

        approx_price_number:
          owner
            .approx_price_number ??
          null,

        expenses_amount:
          completion
            ?.expenses_amount ??
          null,

        availability_status:
          completion
            ?.availability_status ||
          owner
            .availability_status ||
          null,

        requirements:
          completion
            ?.requirements ||
          null,

        visit_conditions:
          completion
            ?.visit_conditions ||
          null,

        notes:
          completion
            ?.property_notes ||
          null,
      },

      review_assets: {
        ready:
          reviewAssetsReady,

        property_media:
          propertyMedia,

        tenant_profile:
          accessToken.role ===
          "owner"
            ? {
                full_name:
                  tenant
                    .full_name,

                document_number:
                  tenantDni,

                employment_status:
                  tenantVerification
                    ?.employment_status ||
                  null,

                income_proof_type:
                  tenant
                    .income_proof_type ||
                  null,

                income_range:
                  tenantVerification
                    ?.income_range ||
                  tenant
                    .income_range ||
                  null,

                income_max:
                  tenant
                    .income_max ??
                  null,

                guarantee_type:
                  tenantVerification
                    ?.guarantee_type ||
                  null,

                guarantee_types:
                  Array.isArray(
                    tenant
                      .guarantee_types
                  )
                    ? tenant
                        .guarantee_types
                    : [],

                move_notes:
                  humanMoveNotes,

                verification_status:
                  signaturaTenantVerified ? "verified" :
                  tenantVerification
                    ?.status ||
                  null,

                reviewed_at:
                  tenantVerification
                    ?.reviewed_at ||
                  null,
              }
            : null,

        tenant_documents:
          tenantDocuments,

        checks: {
          property_media_expected:
            propertyAssetsExpected,

          property_media_count:
            propertyMedia.length,

          property_media_readable:
            propertyMediaReadable,

          tenant_documents_expected:
            tenantDocumentsExpected,

          tenant_documents_count:
            existingTenantDocuments
              .length,

          tenant_documents_readable:
            tenantDocumentsReadable,
        },
      },
    })
  } catch (
    error
  ) {
    console.error(
      "closing-view error:",
      error
    )

    return NextResponse.json(
      {
        ok: false,

        error:
          error instanceof
            Error
            ? error.message
            : "Unexpected server error",
      },
      {
        status: 500,
      }
    )
  }
}
