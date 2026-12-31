import { notifyDirectReady } from "@/lib/direct-contact/notify-ready"
import { type ClosingMatchRow, DIRECT_CONTACT_ENABLED, DIRECT_MATCH_SELECT, closingStarted } from "@/lib/direct-contact/flow"
import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  createClient,
} from "@supabase/supabase-js"

import {
  randomBytes,
} from "crypto"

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

function isAutomatedTestEmail(
  value: unknown
) {
  return clean(
    value
  )
    .toLowerCase()
    .endsWith(
      "@example.com"
    )
}

function isExpired(
  value: string | null | undefined
) {
  if (!value) return false

  return (
    new Date(
      value
    ).getTime() <
    Date.now()
  )
}

type MatchRow = {
  direct_closing_started_at?: string | null
  id: string
  created_at: string
  tenant_lead_id: string
  owner_lead_id: string
  status: string
  score: number

  reasons:
    Record<string, unknown> | null

  tenant_interest_at:
    string | null

  owner_interest_at:
    string | null

  tenant_verified_at:
    string | null

  ready_to_connect_at:
    string | null

  introduced_at:
    string | null

  tenant_post_visit_decision:
    string | null

  tenant_post_visit_decided_at:
    string | null

  owner_post_visit_decision:
    string | null

  owner_post_visit_decided_at:
    string | null
}

type ContractRow = {
  id: string
  lead_match_id: string
  tenant_lead_id: string
  owner_lead_id: string
  status: string

  monthly_price:
    number | null

  deposit:
    number | null

  start_date:
    string | null

  end_date:
    string | null

  tenant_agreed_at:
    string | null

  owner_agreed_at:
    string | null

  created_at: string
  updated_at: string
}

type RentalRow = {
  id: string
  lead_contract_id: string
  lead_match_id: string
  tenant_lead_id: string
  owner_lead_id: string
  status: string
  start_date: string
  end_date: string
  activated_at: string
}

function getMatchStage(
  match: MatchRow,
  contract:
    ContractRow | undefined,
  rental:
    RentalRow | undefined,
  role:
    "tenant" | "owner"
) {
  if (
    rental &&
    rental.status ===
      "active"
  ) {
    return {
      key:
        "rental_active",

      label:
        "ALQUILER CONFIRMADO",

      action:
        "VER ALQUILER",
    }
  }

  if (
    contract?.status ===
      "agreed"
  ) {
    return {
      key:
        "contract_agreed",

      label:
        "CONTRATO ACEPTADO",

      action:
        "VER OPERACIÓN",
    }
  }

  if (
    contract?.status ===
      "generated"
  ) {
    const ownAgreed =
      role ===
      "tenant"
        ? Boolean(
            contract
              .tenant_agreed_at
          )
        : Boolean(
            contract
              .owner_agreed_at
          )

    if (!ownAgreed) {
      return {
        key:
          "contract_acceptance_pending",

        label:
          "FALTA TU ACEPTACIÓN",

        action:
          "REVISAR CONTRATO",
      }
    }

    return {
      key:
        "waiting_contract_acceptance",

      label:
        "ESPERANDO A LA OTRA PARTE",

      action:
        "VER OPERACIÓN",
    }
  }

  if (DIRECT_CONTACT_ENABLED && match.direct_closing_started_at) {
    return {key:"closing",label:"CIERRE INICIADO",action:"ENTRAR AL CIERRE"}
  }
  if (DIRECT_CONTACT_ENABLED && !closingStarted(match)) {
    return {key:"direct_contact",label:"MATCH COMPATIBLE",action:"VER CONTACTO"}
  }
  const tenantPostVisit =
    match
      .tenant_post_visit_decision

  const ownerPostVisit =
    match
      .owner_post_visit_decision

  if (
    tenantPostVisit ===
      "yes" &&
    ownerPostVisit ===
      "yes"
  ) {
    return {
      key:
        "second_double_ok",

      label:
        "CONTRATO EN PREPARACIÓN",

      action:
        "ENTRAR AL CIERRE",
    }
  }

  if (
    match
      .ready_to_connect_at
  ) {
    const ownDecision =
      role ===
      "tenant"
        ? tenantPostVisit
        : ownerPostVisit

    const otherDecision =
      role ===
      "tenant"
        ? ownerPostVisit
        : tenantPostVisit

    if (
      ownDecision ===
      "no"
    ) {
      return {
        key:
          "post_visit_declined",

        label:
          "NO QUISISTE AVANZAR",

        action:
          "VER OPERACIÓN",
      }
    }

    if (
      otherDecision ===
      "no"
    ) {
      return {
        key:
          "counterpart_declined",

        label:
          "LA OTRA PARTE NO AVANZÓ",

        action:
          "VER OPERACIÓN",
      }
    }

    if (
      ownDecision ===
        "yes" &&
      !otherDecision
    ) {
      return {
        key:
          "waiting_post_visit",

        label:
          "ESPERANDO DECISIÓN",

        action:
          "ENTRAR AL CIERRE",
      }
    }

    if (
      !ownDecision &&
      otherDecision ===
        "yes"
    ) {
      return {
        key:
          "post_visit_action",

        label:
          "DECISIÓN PENDIENTE",

        action:
          "RESPONDER AHORA",
      }
    }

    return {
      key:
        "closing",

      label:
        "VISITA / CIERRE EN CURSO",

      action:
        "ENTRAR AL CIERRE",
    }
  }

  const tenantInterested =
    Boolean(
      match
        .tenant_interest_at
    )

  const ownerInterested =
    Boolean(
      match
        .owner_interest_at
    )

  // Only a biometrically verified tenant can be presented to the owner.
  // Interest alone must never advertise an actionable "Responder ahora".
  if (role === "owner" && tenantInterested && !match.tenant_verified_at) {
    return {
      key: "waiting_verification",
      label: "INQUILINO VALIDANDO IDENTIDAD",
      action: "ESPERANDO SIGNATURA",
    }
  }

  const ownInterested =
    role ===
    "tenant"
      ? tenantInterested
      : ownerInterested

  const otherInterested =
    role ===
    "tenant"
      ? ownerInterested
      : tenantInterested

  if (
    ownInterested &&
    otherInterested
  ) {
    return {
      key:
        "double_ok",

      label:
        "DOBLE OK",

      action:
        "CONTINUAR",
    }
  }

  if (
    ownInterested &&
    !otherInterested
  ) {
    return {
      key:
        "waiting_interest",

      label:
        "ESPERANDO RESPUESTA",

      action:
        "VER MATCH",
    }
  }

  if (
    !ownInterested &&
    otherInterested
  ) {
    return {
      key:
        "interest_action",

      label:
        "QUIEREN AVANZAR CON VOS",

      action:
        "RESPONDER AHORA",
    }
  }

  return {
    key:
      "new_match",

    label:
      "NUEVO MATCH",

    action:
      "VER MATCH",
  }
}

export async function GET(
  request: NextRequest
) {
  try {
    const supabaseUrl =
      process.env
        .NEXT_PUBLIC_SUPABASE_URL

    const anonKey =
      process.env
        .NEXT_PUBLIC_SUPABASE_ANON_KEY

    const serviceRoleKey =
      process.env
        .SUPABASE_SERVICE_ROLE_KEY

    if (
      !supabaseUrl ||
      !anonKey ||
      !serviceRoleKey
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Missing configuration",
        },
        {
          status: 500,
        }
      )
    }

    // =========================================================
    // 1. SESIÓN
    // =========================================================

    const authorization =
      clean(
        request.headers.get(
          "authorization"
        )
      )

    if (
      !authorization.startsWith(
        "Bearer "
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Missing session",
        },
        {
          status: 401,
        }
      )
    }

    const accessToken =
      authorization
        .slice(
          "Bearer ".length
        )
        .trim()

    if (!accessToken) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Missing access token",
        },
        {
          status: 401,
        }
      )
    }

    const supabaseAuth =
      createClient(
        supabaseUrl,
        anonKey,
        {
          auth: {
            persistSession:
              false,

            autoRefreshToken:
              false,
          },
        }
      )

    const {
      data:
        userData,

      error:
        userError,
    } =
      await supabaseAuth
        .auth
        .getUser(
          accessToken
        )

    if (
      userError ||
      !userData.user
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Invalid session",
        },
        {
          status: 401,
        }
      )
    }

    const user =
      userData.user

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
    // 2. AUTH USER -> LEAD
    // =========================================================

    const {
      data:
        profile,

      error:
        profileError,
    } =
      await supabaseAdmin
        .from(
          "user_profiles"
        )
        .select(`
          user_id,
          lead_id,
          full_name,
          email,
          phone
        `)
        .eq(
          "user_id",
          user.id
        )
        .maybeSingle()

    if (
      profileError
    ) {
      throw new Error(
        profileError.message
      )
    }

    // The authenticated, verified email is the identity for traditional leads.
    // Legacy users may have auth.users but no user_profiles record.
    const identityEmail = clean(user.email).toLowerCase()
    if (!identityEmail || !user.email_confirmed_at) {
      return NextResponse.json(
        { ok: false, error: "La cuenta no tiene un email verificado." },
        { status: 403 }
      )
    }

    const leadId = profile?.lead_id || null

    // =========================================================
    // 3. TODAS LAS PROPIEDADES / BÚSQUEDAS DEL USUARIO
    // =========================================================

    const {
      data:
        leadRows,

      error:
        leadError,
    } =
      await supabaseAdmin
        .from(
          "lead_intake"
        )
        .select(`
          id,
          created_at,
          full_name,
          email,
          phone,
          phone_normalized,
          role,
          intent,
          zone,
          area_macro,
          neighborhood_labels,
          neighborhood_slugs,
          neighborhood_slug,
          desired_property_type,
          desired_rooms,
          budget_range,
          budget_max,
          move_timing,
          property_type,
          property_rooms,
          approx_price,
          approx_price_number,
          availability_status,
          match_notifications
        `)
        .ilike(
          "email",
          identityEmail.replace(/[\\%_]/g, ch => `\\${ch}`)
        )
        .order(
          "created_at",
          {
            ascending:
              false,
          }
        )

    if (
      leadError
    ) {
      throw new Error(
        leadError.message
      )
    }

    // ILIKE is a pattern search; never authorize wildcard matches.
    const leads = (leadRows || []).filter(
      item => clean(item.email).toLowerCase() === identityEmail
    )

    const lead =
      leads.find(
        (item) =>
          item.id ===
          leadId
      ) ||
      leads[0]

    if (!lead) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "User profile not found",
        },
        {
          status: 404,
        }
      )
    }

    // Repair missing/stale user_profiles only AFTER matching the verified
    // Auth email with an existing lead. Never trust client-provided lead IDs.
    if (!profile || profile.lead_id !== lead.id) {
      const { data: existingLink, error: linkCheckError } = await supabaseAdmin
        .from("user_profiles")
        .select("user_id")
        .eq("lead_id", lead.id)
        .maybeSingle()

      if (linkCheckError) throw new Error(linkCheckError.message)
      if (existingLink && existingLink.user_id !== user.id) {
        return NextResponse.json(
          { ok: false, error: "Este registro está vinculado a otra cuenta. Contactá a soporte." },
          { status: 409 }
        )
      }

      const { error: linkError } = await supabaseAdmin
        .from("user_profiles")
        .upsert({
          user_id: user.id,
          lead_id: lead.id,
          email: identityEmail,
          full_name: clean(lead.full_name) || null,
          phone: clean(lead.phone_normalized || lead.phone) || null,
          updated_at: new Date().toISOString(),
        }, { onConflict: "user_id" })

      if (linkError) throw new Error(linkError.message)
    }

    const leadIds =
      leads.map(
        (item) =>
          String(
            item.id
          )
      )

    const leadIdSet =
      new Set(
        leadIds
      )

    const leadFilter =
      leadIds.join(",")

    // =========================================================
    // 4. MATCHES DONDE PARTICIPA ESTE LEAD
    // =========================================================

    const {
      data:
        matchesData,

      error:
        matchesError,
    } =
      await supabaseAdmin
        .from(
          "lead_matches"
        )
        .select<string, ClosingMatchRow>(`
          id,
          created_at,
          tenant_lead_id,
          owner_lead_id,
          status,
          score,
          reasons,
          tenant_interest_at,
          tenant_verified_at,
          owner_interest_at,
          ready_to_connect_at,
          introduced_at,
          tenant_post_visit_decision,
          tenant_post_visit_decided_at,
          owner_post_visit_decision,
          owner_post_visit_decided_at${DIRECT_MATCH_SELECT}
        `)
        .or(
          `tenant_lead_id.in.(${leadFilter}),owner_lead_id.in.(${leadFilter})`
        )
        .neq(
          "status",
          "discarded"
        )
        .order(
          "created_at",
          {
            ascending:
              false,
          }
        )

    if (
      matchesError
    ) {
      throw new Error(
        matchesError.message
      )
    }

    const matches =
      (
        matchesData ||
        []
      ) as MatchRow[]

    // =========================================================
    // 5. CONTRATOS
    // =========================================================

    const {
      data:
        contractsData,

      error:
        contractsError,
    } =
      await supabaseAdmin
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
          tenant_agreed_at,
          owner_agreed_at,
          created_at,
          updated_at
        `)
        .or(
          `tenant_lead_id.in.(${leadFilter}),owner_lead_id.in.(${leadFilter})`
        )
        .order(
          "created_at",
          {
            ascending:
              false,
          }
        )

    if (
      contractsError
    ) {
      throw new Error(
        contractsError.message
      )
    }

    const contracts =
      (
        contractsData ||
        []
      ) as ContractRow[]

    // =========================================================
    // 6. ALQUILERES
    // =========================================================

    const {
      data:
        rentalsData,

      error:
        rentalsError,
    } =
      await supabaseAdmin
        .from(
          "rentals"
        )
        .select(`
          id,
          lead_contract_id,
          lead_match_id,
          tenant_lead_id,
          owner_lead_id,
          status,
          start_date,
          end_date,
          activated_at
        `)
        .or(
          `tenant_lead_id.in.(${leadFilter}),owner_lead_id.in.(${leadFilter})`
        )
        .order(
          "created_at",
          {
            ascending:
              false,
          }
        )

    if (
      rentalsError
    ) {
      throw new Error(
        rentalsError.message
      )
    }

    const rentals =
      (
        rentalsData ||
        []
      ) as RentalRow[]

    // =========================================================
    // 7. DATOS DE LAS CONTRAPARTES
    // =========================================================

    const counterpartIds =
      Array.from(
        new Set(
          matches
            .map(
              (
                match
              ) =>
                leadIdSet.has(
                  match
                    .tenant_lead_id
                )
                  ? match
                      .owner_lead_id
                  : match
                      .tenant_lead_id
            )
            .filter(
              Boolean
            )
        )
      )

    let counterpartMap =
      new Map<
        string,
        Record<
          string,
          unknown
        >
      >()

    if (
      counterpartIds.length >
      0
    ) {
      const {
        data:
          counterpartData,

        error:
          counterpartError,
      } =
        await supabaseAdmin
          .from(
            "lead_intake"
          )
          .select(`
            id,
            full_name,
            email,
            role,
            zone,
            area_macro,
            neighborhood_labels,
            neighborhood_slug,
            desired_property_type,
            desired_rooms,
            budget_range,
            budget_max,
            move_timing,
            property_type,
            property_rooms,
            approx_price,
            approx_price_number,
            availability_status,
            desired_property_types,
            income_range,
            income_proof_type,
            guarantee_types,
            accepted_income_proof_types,
            accepted_guarantee_types,
            min_income_ratio,
            expenses_amount
          `)
          .in(
            "id",
            counterpartIds
          )

      if (
        counterpartError
      ) {
        throw new Error(
          counterpartError
            .message
        )
      }

      counterpartMap =
        new Map(
          (
            counterpartData ||
            []
          ).map(
            (
              item
            ) => [
              item.id,
              item,
            ]
          )
        )
    }

    // =========================================================
    // 8. MULTIMEDIA DE LAS PROPIEDADES MATCH
    // =========================================================

    // Include the authenticated owner's listings even before any match exists.
    const ownerLeadIds =
      Array.from(
        new Set([
          ...matches.map((match) => match.owner_lead_id),
          ...leads
            .filter((item) => item.role === 'owner' || item.intent === 'owner_new_listing')
            .map((item) => item.id),
        ].filter(Boolean))
      )

    const mediaByOwnerId =
      new Map<
        string,
        Array<{
          id: string
          media_type: string
          public_url: string | null
          r2_key: string | null
          content_type: string | null
          original_filename: string | null
          position: number | null
        }>
      >()

    if (
      ownerLeadIds.length >
      0
    ) {
      const {
        data:
          mediaRows,
        error:
          mediaError,
      } =
        await supabaseAdmin
          .from(
            "owner_property_media"
          )
          .select(`
            id,
            lead_id,
            media_type,
            public_url,
            r2_key,
            content_type,
            original_filename,
            position
          `)
          .in(
            "lead_id",
            ownerLeadIds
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
        throw new Error(
          mediaError.message
        )
      }

      for (
        const item of
          mediaRows || []
      ) {
        const ownerLeadId =
          clean(
            item.lead_id
          )

        if (
          !ownerLeadId
        ) {
          continue
        }

        const list =
          mediaByOwnerId.get(
            ownerLeadId
          ) || []

        list.push({
          id:
            item.id,

          media_type:
            item.media_type,

          public_url:
            item.public_url,

          r2_key:
            item.r2_key,

          content_type:
            item.content_type,

          original_filename:
            item.original_filename,

          position:
            item.position,
        })

        mediaByOwnerId.set(
          ownerLeadId,
          list
        )
      }
    }

    // =========================================================
    // 9. TOKENS DE ACCESO DIRECTO
    // =========================================================

    const [
      tenantTokenResult,
      ownerTokenResult,
      contractTokensResult,
    ] =
      await Promise.all([
        supabaseAdmin
          .from(
            "tenant_matches_access_tokens"
          )
          .select(`
            tenant_lead_id,
            token,
            expires_at,
            revoked_at,
            created_at
          `)
          .in(
            "tenant_lead_id",
            leadIds
          )
          .is(
            "revoked_at",
            null
          )
          .order(
            "created_at",
            {
              ascending:
                false,
            }
          )
          .limit(5),

        supabaseAdmin
          .from(
            "owner_candidates_access_tokens"
          )
          .select(`
            owner_lead_id,
            token,
            expires_at,
            revoked_at,
            created_at
          `)
          .in(
            "owner_lead_id",
            leadIds
          )
          .is(
            "revoked_at",
            null
          )
          .order(
            "created_at",
            {
              ascending:
                false,
            }
          )
          .limit(5),

        supabaseAdmin
          .from(
            "lead_contract_access_tokens"
          )
          .select(`
            contract_id,
            lead_id,
            role,
            token,
            expires_at,
            revoked_at,
            created_at
          `)
          .in(
            "lead_id",
            leadIds
          )
          .is(
            "revoked_at",
            null
          )
          .order(
            "created_at",
            {
              ascending:
                false,
            }
          ),
      ])

    if (
      tenantTokenResult
        .error
    ) {
      throw new Error(
        tenantTokenResult
          .error.message
      )
    }

    if (
      ownerTokenResult
        .error
    ) {
      throw new Error(
        ownerTokenResult
          .error.message
      )
    }

    if (
      contractTokensResult
        .error
    ) {
      throw new Error(
        contractTokensResult
          .error.message
      )
    }

    const tenantTokenByLeadId =
      new Map<
        string,
        {
          token: string
        }
      >()

    for (
      const item of
      tenantTokenResult
        .data ||
      []
    ) {
      if (
        isExpired(
          item.expires_at
        ) ||
        tenantTokenByLeadId.has(
          item.tenant_lead_id
        )
      ) {
        continue
      }

      tenantTokenByLeadId.set(
        item.tenant_lead_id,
        {
          token:
            item.token,
        }
      )
    }

    const ownerTokenByLeadId =
      new Map<
        string,
        {
          token: string
        }
      >()

    for (
      const item of
      ownerTokenResult
        .data ||
      []
    ) {
      if (
        isExpired(
          item.expires_at
        ) ||
        ownerTokenByLeadId.has(
          item.owner_lead_id
        )
      ) {
        continue
      }

      ownerTokenByLeadId.set(
        item.owner_lead_id,
        {
          token:
            item.token,
        }
      )
    }

    // Si Mi Verlo se abrió antes del digest, crear los tokens
    // necesarios para que cada tarjeta tenga navegación.
    for (
      const leadRow of
      leads
    ) {
      const currentLeadId =
        String(
          leadRow.id
        )

      if (
        leadRow.role ===
          "tenant" &&
        !tenantTokenByLeadId.has(
          currentLeadId
        ) &&
        matches.some(
          (match) =>
            match.tenant_lead_id ===
            currentLeadId
        )
      ) {
        const token =
          randomBytes(
            32
          ).toString(
            "hex"
          )

        const expiresAt =
          new Date(
            Date.now() +
              30 *
                24 *
                60 *
                60 *
                1000
          ).toISOString()

        const {
          error:
            tokenError,
        } =
          await supabaseAdmin
            .from(
              "tenant_matches_access_tokens"
            )
            .insert({
              tenant_lead_id:
                currentLeadId,

              token,

              expires_at:
                expiresAt,
            })

        if (
          !tokenError
        ) {
          tenantTokenByLeadId.set(
            currentLeadId,
            {
              token,
            }
          )
        }
      }

      if (
        leadRow.role ===
          "owner" &&
        !ownerTokenByLeadId.has(
          currentLeadId
        ) &&
        matches.some(
          (match) =>
            match.owner_lead_id ===
            currentLeadId
        )
      ) {
        const token =
          randomBytes(
            32
          ).toString(
            "hex"
          )

        const expiresAt =
          new Date(
            Date.now() +
              30 *
                24 *
                60 *
                60 *
                1000
          ).toISOString()

        const {
          error:
            tokenError,
        } =
          await supabaseAdmin
            .from(
              "owner_candidates_access_tokens"
            )
            .insert({
              owner_lead_id:
                currentLeadId,

              token,

              expires_at:
                expiresAt,
            })

        if (
          !tokenError
        ) {
          ownerTokenByLeadId.set(
            currentLeadId,
            {
              token,
            }
          )
        }
      }
    }

    const contractTokenMap =
      new Map<
        string,
        {
          token: string
          role:
            "tenant" |
            "owner"
        }
      >()

    for (
      const tokenRow of
      contractTokensResult
        .data ||
      []
    ) {
      if (
        isExpired(
          tokenRow
            .expires_at
        )
      ) {
        continue
      }

      if (
        contractTokenMap.has(
          tokenRow
            .contract_id
        )
      ) {
        continue
      }

      contractTokenMap.set(
        tokenRow
          .contract_id,
        {
          token:
            tokenRow.token,

          role:
            tokenRow.role,
        }
      )
    }

    // =========================================================
    // 9. NORMALIZAR MATCHES PARA MI VERLO
    // =========================================================

    const visibleMatches =
      matches.filter(
        (match) => {
          const counterpartId =
            leadIdSet.has(
              match.tenant_lead_id
            )
              ? match.owner_lead_id
              : match.tenant_lead_id

          const counterpart =
            counterpartMap.get(
              counterpartId
            )

          // In isolated QA only, synthetic authenticated users must be
          // able to see their synthetic matches for end-to-end validation.
          // Never enable this exception for real accounts or production.
          const qaSyntheticViewer =
            process.env.VERCEL_GIT_COMMIT_REF === "qa/verlo-e2e" &&
            process.env.NEXT_PUBLIC_SUPABASE_URL ===
              "https://anptswspguyotnasoacq.supabase.co" &&
            identityEmail.endsWith("@example.com")
          const qaSyntheticCounterpart =
            isAutomatedTestEmail(counterpart?.email)

          return (qaSyntheticViewer && qaSyntheticCounterpart) ||
            !isAutomatedTestEmail(counterpart?.email)
        }
      )

    // A tenant keeps the same prequalification across every authorized match.
    // The owner receives only a public business status, never private finance data.
    const caucionTenantIds = Array.from(new Set(visibleMatches.map(item => item.tenant_lead_id)))
    const caucionByTenant = new Map<string,string>()
    if (caucionTenantIds.length) {
      const {data:caucionRows,error:caucionError} = await supabaseAdmin
        .from("caucion_applications")
        .select("tenant_lead_id,status,decision_expires_at,created_at")
        .in("tenant_lead_id",caucionTenantIds)
        .neq("status","draft")
        .order("created_at",{ascending:false})
      if(caucionError)throw caucionError
      for(const row of caucionRows || []) {
        if(caucionByTenant.has(row.tenant_lead_id))continue
        const expired = row.decision_expires_at && new Date(row.decision_expires_at).getTime() <= Date.now()
        caucionByTenant.set(row.tenant_lead_id,expired?"expired":row.status)
      }
    }

    // Collapse identical search submissions in the response only.
    // Existing advanced matches, payment and contract records are untouched.
    const tenantByLead = new Map(leads.filter(x=>x.role==="tenant").map(x=>[x.id,x]))
    const selected = new Map<string, MatchRow>()
    const rank=(m:MatchRow)=>
      (rentals.some(r=>r.lead_match_id===m.id)?20000:0)
      +(contracts.some(c=>c.lead_match_id===m.id)?10000:0)
      +(m.ready_to_connect_at?1000:0)+(m.tenant_interest_at?200:0)
      +(m.owner_interest_at?100:0)+(m.tenant_verified_at?40:0)+(m.introduced_at?20:0)
    for(const m of visibleMatches) {
      const tenant=(tenantByLead.get(m.tenant_lead_id)||counterpartMap.get(m.tenant_lead_id)) as Record<string,any>|undefined
      const email=clean(tenant?.email).toLowerCase()
      const key=email?JSON.stringify([m.owner_lead_id,email,
        tenant?.desired_property_type||"",tenant?.desired_rooms||"",
        tenant?.budget_max??tenant?.budget_range??null,
        [...(Array.isArray(tenant?.neighborhood_labels)?tenant.neighborhood_labels:[])].sort(),
        tenant?.neighborhood_slug||""]):m.id
      const prev=selected.get(key)
      if(!prev||rank(m)>rank(prev))selected.set(key,m)
    }
    const uniqueVisibleMatches=Array.from(selected.values())

    const verifiedTenants=new Set<string>()
    if(DIRECT_CONTACT_ENABLED&&uniqueVisibleMatches.length){
      const ids=[...new Set(uniqueVisibleMatches.map(m=>m.tenant_lead_id))]
      const {data:verified,error}=await supabaseAdmin.rpc("verlo_direct_verified_tenants",{p_lead_ids:ids})
      if(!error)for(const v of verified??[])verifiedTenants.add(v.lead_id)
    }
    if(DIRECT_CONTACT_ENABLED&&process.env.VERLO_DIRECT_CONTACT_QA_NOTIFY==="true") {
      for(const leadId of leadIds)try{await notifyDirectReady(supabaseAdmin,{leadId})}catch{console.error("direct_ready_dashboard_failed")}
    }
    const dashboardMatches =
      uniqueVisibleMatches.map(
        (
          match
        ) => {
          const role:
            "tenant" |
            "owner" =
            leadIdSet.has(
              match
                .tenant_lead_id
            )
              ? "tenant"
              : "owner"

          const ownLeadId =
            role ===
            "tenant"
              ? match
                  .tenant_lead_id
              : match
                  .owner_lead_id

          const counterpartId =
            role ===
            "tenant"
              ? match
                  .owner_lead_id
              : match
                  .tenant_lead_id

          const counterpart =
            counterpartMap.get(
              counterpartId
            ) ||
            null

          const contract =
            contracts.find(
              (
                item
              ) =>
                item
                  .lead_match_id ===
                match.id
            )

          const rental =
            rentals.find(
              (
                item
              ) =>
                item
                  .lead_match_id ===
                match.id
            )

          const stage =
            getMatchStage(
              match,
              contract,
              rental,
              role
            )

          const directContact = DIRECT_CONTACT_ENABLED && !rental &&
            !closingStarted(match) && (!contract || contract.status === "draft") &&
            ["new","reviewed","contacted"].includes(match.status) &&
            match.tenant_post_visit_decision !== "no" && match.owner_post_visit_decision !== "no"

          let actionUrl:
            string | null =
            null

          if (
            rental
          ) {
            actionUrl =
              "/mi-alquiler"
          } else if (directContact) {
            actionUrl = null
          } else if (
            contract
          ) {
            const contractToken =
              contractTokenMap.get(
                contract.id
              )

            if (
              contractToken
            ) {
              actionUrl =
                `/cierre/${contractToken.token}`
            }
          } else if (
            role ===
            "tenant"
          ) {
            const tenantToken =
              tenantTokenByLeadId.get(
                ownLeadId
              )

            if (
              tenantToken
            ) {
              actionUrl =
                `/matches/${tenantToken.token}?match=${encodeURIComponent(match.id)}`
            }
          } else if (
            role ===
            "owner"
          ) {
            const ownerToken =
              ownerTokenByLeadId.get(
                ownLeadId
              )

            if (
              ownerToken
            ) {
              actionUrl =
                `/candidatos/${ownerToken.token}?match=${encodeURIComponent(match.id)}`
            }
          }

          return {
            id:
              match.id,

            role,

            score:
              match.score,

            status:
              match.status,

            created_at:
              match.created_at,

            reasons:
              match.reasons,

            direct_contact: directContact,
            counterpart: DIRECT_CONTACT_ENABLED && counterpart ? {...counterpart,email:undefined,full_name:undefined,identity_verified:role==="owner"&&verifiedTenants.has(match.tenant_lead_id)} : counterpart,
            visit_counterpart_first_name: !DIRECT_CONTACT_ENABLED && match.ready_to_connect_at
              ? clean(counterpart?.full_name).split(/\s+/)[0] || null
              : null,
            visit_monthly_rent: match.ready_to_connect_at
              ? Number((leads.find(l=>l.id===match.owner_lead_id) || counterpartMap.get(match.owner_lead_id))?.approx_price_number || 0) || null
              : null,

            // Prequalification was a *pre-contract* status. Never display
            // it as the final outcome of a signed/active rental.
            caucion_prequalification: role === "owner" && !rental &&
              !["agreed","signed"].includes(contract?.status||"") &&
              ["prequalified","alternative_offered"].includes(caucionByTenant.get(match.tenant_lead_id)||"")
                ? caucionByTenant.get(match.tenant_lead_id) : null,

            // Property media belongs to the owner lead, not the viewer's
            // role in a specific match. One account may be owner in Ushuaia
            // and tenant in Esquel; both must display their own real photos.
            media: (
              mediaByOwnerId.get(match.owner_lead_id) || []
            ).map(item=>({
              id:item.id,type:item.media_type,url:item.public_url,
              key:item.r2_key,content_type:item.content_type,
              filename:item.original_filename,
            })),

            interest: {
              tenant:
                Boolean(
                  match
                    .tenant_interest_at
                ),

              owner:
                Boolean(
                  match
                    .owner_interest_at
                ),

              ready:
                Boolean(
                  match
                    .ready_to_connect_at
                ),
            },

            post_visit: {
              tenant:
                match
                  .tenant_post_visit_decision,

              owner:
                match
                  .owner_post_visit_decision,
            },

            stage,

            contract:
              contract ||
              null,

            rental:
              rental ||
              null,

            action_url:
              actionUrl,
          }
        }
      )

    // =========================================================
    // 10. SEPARAR MATCHES Y OPERACIONES
    // =========================================================

    const simpleMatches =
      dashboardMatches.filter(
        (
          item
        ) =>
          item.direct_contact || (!item.contract && !item.rental && !item.interest.ready)
      )

    const operations =
      dashboardMatches.filter(
        (
          item
        ) =>
          !item.direct_contact && Boolean(
            item.contract ||
            item.rental ||
            item
              .interest
              .ready
          )
      )

    // =========================================================
    // 11. RESPUESTA
    // =========================================================

    const insuranceStatus=DIRECT_CONTACT_ENABLED
      ? await supabaseAdmin.from("lead_intake").select("direct_insurance_requested_at").eq("id",lead.id).maybeSingle()
      : null
    return NextResponse.json({
      ok: true,

      user: {
        id:
          user.id,

        email:
          user.email ||
          profile?.email ||
          lead.email,

        full_name:
          profile?.full_name ||
          lead.full_name,

        lead_id:
          lead.id,

        role:
          lead.role,

        lead_ids:
          leadIds,
      },

      intakes:
        leads,
      insurance_requested_at:insuranceStatus?.data?.direct_insurance_requested_at??null,

      intake: {
        id:
          lead.id,

        role:
          lead.role,

        intent:
          lead.intent,

        created_at:
          lead.created_at,

        tenant:
          lead.intent ===
          "tenant_search"
            ? {
                zone:
                  lead.zone,

                area_macro:
                  lead
                    .area_macro,

                neighborhoods:
                  lead
                    .neighborhood_labels,

                property_type:
                  lead
                    .desired_property_type,

                rooms:
                  lead
                    .desired_rooms,

                budget_range:
                  lead
                    .budget_range,

                budget_max:
                  lead
                    .budget_max,

                move_timing:
                  lead
                    .move_timing,
              }
            : null,

        owner:
          lead.intent ===
          "owner_new_listing"
            ? {
                zone:
                  lead.zone,

                neighborhood:
                  lead
                    .neighborhood_slug,

                property_type:
                  lead
                    .property_type,

                rooms:
                  lead
                    .property_rooms,

                price:
                  lead
                    .approx_price,

                price_number:
                  lead
                    .approx_price_number,

                availability:
                  lead
                    .availability_status,
                media: (mediaByOwnerId.get(lead.id) || []).map((item) => ({
                  id: item.id,
                  type: item.media_type,
                  url: item.public_url,
                  key: item.r2_key,
                  content_type: item.content_type,
                  filename: item.original_filename,
                })),
              }
            : null,
      },

      summary: {
        matches:
          simpleMatches
            .length,

        operations:
          operations
            .length,

        rentals:
          rentals.filter(
            (
              item
            ) =>
              item.status ===
              "active"
          ).length,
      },

      matches:
        simpleMatches,

      operations,

      rentals,
    })
  } catch (
    error
  ) {
    console.error(
      "mi-verlo GET error:",
      error
    )

    return NextResponse.json(
      {
        ok: false,

        error:
          error instanceof
            Error
            ? error.message
            : "Unexpected error",
      },
      {
        status: 500,
      }
    )
  }
}
