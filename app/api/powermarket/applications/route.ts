
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { dispatchPowerMarketNotifications } from "@/lib/powermarket/dispatch-notifications"
import {INITIAL_QUOTE_FIELDS,initialQuoteEligible,initialQuotePrice,initialQuoteValidity} from "@/lib/powermarket/initial-quote"
import {notifyInitialQuote} from "@/lib/powermarket/initial-quote-notification"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    throw new Error("Missing Supabase configuration")
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}

async function authorize(request: NextRequest) {
  const authorization =
    request.headers.get("authorization") || ""

  if (!authorization.startsWith("Bearer ")) {
    return null
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!url || !anon) return null

  const session = createClient(url, anon, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  const { data, error } = await session.auth.getUser(
    authorization.slice(7).trim()
  )

  if (error || !data.user || data.user.is_anonymous ||
      !data.user.email_confirmed_at) return null

  const db = admin()

  const { data: partner, error: partnerError } =
    await db
      .from("caucion_partner_users")
      .select("user_id,active,partner")
      .eq("user_id", data.user.id)
      .maybeSingle()

  if (partnerError) return null

  if (!partner) {
    // Provision only the specifically approved partner AFTER Supabase verifies
    // ownership of the email. Never grant partner access from a form payload.
    // An existing disabled role is never reactivated automatically.
    if (data.user.email?.trim().toLowerCase() !== "mpagoto@pmb.com.ar")
      return null
    const { error: enrollmentError } = await db
      .from("caucion_partner_users")
      .insert({ user_id: data.user.id, partner: "powermarket", active: true })
    if (enrollmentError) {
      const { data: concurrent } = await db
        .from("caucion_partner_users")
        .select("active,partner")
        .eq("user_id", data.user.id)
        .maybeSingle()
      if (!concurrent?.active || concurrent.partner !== "powermarket")
        return null
    }
  } else if (!partner.active || partner.partner !== "powermarket") {
    return null
  }

  return {
    db,
    userId: data.user.id,
  }
}

type TenantLead = {
  id: string
  full_name: string | null
  email: string | null
  phone: string | null
  source: string | null
}

type ApplicationRow = {
  id: string
  tenant_lead_id: string
  tenant_user_id: string | null
  applicant_dni: string | null
  applicant_cuit_cuil: string | null
  cuit_cuil: string | null
  status: string
  requested_rent_ars: number
  estimated_expenses_ars: number
  duration_months: number
  monthly_income_ars: number
  employment_type: string
  has_co_tenant: boolean
  co_tenant_income_ars: number | null
  approved_max_total_ars: number | null
  approved_max_rent_ars: number | null
  decision_expires_at: string | null
  created_at: string
  submitted_at: string | null
  decided_at: string | null
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await authorize(request)

    if (!ctx) {
      return NextResponse.json(
        { ok: false, error: "No autorizado" },
        { status: 403 }
      )
    }

    const { data, error } = await ctx.db
      .from("caucion_applications")
      .select(
        [
          "id",
          "tenant_lead_id",
          "tenant_user_id",
          "applicant_dni",
          "applicant_cuit_cuil",
          "cuit_cuil",
          "status",
          "requested_rent_ars",
          "estimated_expenses_ars",
          "duration_months",
          "monthly_income_ars",
          "employment_type",
          "has_co_tenant",
          "co_tenant_income_ars",
          "approved_max_total_ars",
          "approved_max_rent_ars",
          "decision_expires_at",
          "created_at",
          "submitted_at",
          "decided_at",
          "partner_note",
          "updated_at",
          INITIAL_QUOTE_FIELDS,
        ].join(",")
      )
      .neq("status", "draft")
      .order("created_at", { ascending: false })
      .limit(100)

    if (error) throw error

    const applications = (data || []) as unknown as ApplicationRow[]

    // Recuperar la identidad y contacto de cada interesado.
  const leadIds = Array.from(
  new Set<string>(
    applications.map((row) => row.tenant_lead_id)
  )
)

    let leads: TenantLead[] = []

    if (leadIds.length > 0) {
      const { data: leadData, error: leadError } =
        await ctx.db
          .from("lead_intake")
          .select("id,full_name,email,phone,source")
          .in("id", leadIds)

      if (leadError) throw leadError

      leads = (leadData || []) as TenantLead[]
    }

    const leadsById = new Map<string, TenantLead>(
      leads.map((lead) => [lead.id, lead])
    )

    // Partner-only identity summary: retrieve DNI only from the specific
    // tenant's own contract data, or latest explicitly submitted verification.
    // No documents, selfies, biometrics or private storage URLs are returned.
    const userIds = Array.from(new Set(applications.map(row => row.tenant_user_id)
      .filter((id): id is string => typeof id === "string" && id.length > 0)))
    const byUser = new Map<string, { first_name: string | null; last_name: string | null; dni: string | null }>()
    if (userIds.length) {
      const { data: identities, error: identitiesError } = await ctx.db
        .from("user_contract_data").select("user_id,first_name,last_name,dni").in("user_id", userIds)
      if (identitiesError) throw identitiesError
      for (const identity of identities || []) byUser.set(identity.user_id, identity)
    }
    const byLead = new Map<string, string>()
    if (leadIds.length) {
      const { data: verifications, error: verificationError } = await ctx.db
        .from("tenant_verifications").select("lead_id,document_number,created_at")
        .in("lead_id", leadIds).order("created_at", { ascending: false }).limit(1000)
      if (verificationError) throw verificationError
      for (const verification of verifications || []) {
        if (!byLead.has(verification.lead_id) && typeof verification.document_number === "string"
            && verification.document_number.trim()) {
          byLead.set(verification.lead_id, verification.document_number.trim())
        }
      }
    }

    // Single verified identity persists across roles. Match by normalized email
    // ONLY when it uniquely identifies the lead; never copy data across people.
    const verifiedByEmail = new Map<string, string>()
    const emails = Array.from(new Set(leads.map(lead => (lead.email || "").trim().toLowerCase()).filter(Boolean)))
    if (emails.length) {
      const { data: identities, error: verifiedError } = await ctx.db
        .from("verlo_verified_identities")
        .select("email,dni,verified_at").in("email", emails)
      if (verifiedError) throw verifiedError
      const duplicate = new Set<string>()
      for (const identity of identities || []) {
        const email = String(identity.email || "").trim().toLowerCase()
        const dni = String(identity.dni || "").replace(/\D/g, "")
        if (!email || !identity.verified_at || !/^\d{7,8}$/.test(dni)) continue
        if (verifiedByEmail.has(email) && verifiedByEmail.get(email) !== dni) duplicate.add(email)
        else verifiedByEmail.set(email, dni)
      }
      for (const email of duplicate) verifiedByEmail.delete(email)
    }

    // Legacy caucion submissions predate the user-account binding. A generated
    // contract linked to the EXACT tenant lead already contains legal DNI.
    // Do not expose an owner's or guarantor's identity as the applicant.
    const contractDniByLead = new Map<string, string>()
    if (leadIds.length) {
      const { data: contracts, error: contractsError } = await ctx.db
        .from("lead_contracts")
        .select("tenant_lead_id,terms_json,status")
        .in("tenant_lead_id", leadIds)
        .in("status", ["generated", "agreed", "ready_to_sign", "signed"])
        .limit(200)
      if (contractsError) throw contractsError
      const inconsistent = new Set<string>()
      for (const contract of contracts || []) {
        const dni = String(contract.terms_json?.tenant_dni || "").replace(/\D/g, "")
        if (!/^\d{7,8}$/.test(dni)) continue
        if (contractDniByLead.has(contract.tenant_lead_id) &&
            contractDniByLead.get(contract.tenant_lead_id) !== dni)
          inconsistent.add(contract.tenant_lead_id)
        else contractDniByLead.set(contract.tenant_lead_id, dni)
      }
      for (const leadId of inconsistent) contractDniByLead.delete(leadId)
    }

    // QA presentation: keep the explicitly labelled PowerMarket demo and
    // legitimate non-QA leads, but hide automated synthetic E2E submissions.
    // Do not delete or mutate test data; production is deliberately unchanged.
    const qaPresentation =
      process.env.VERCEL_ENV === "preview" &&
      process.env.VERCEL_GIT_COMMIT_REF === "qa/verlo-e2e" &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === "https://anptswspguyotnasoacq.supabase.co"

    const results = applications
      .filter((application) => {
        if (!qaPresentation) return true
        const source = leadsById.get(application.tenant_lead_id)?.source || ""
        return source === "qa_demo_powermarket" || !source.startsWith("qa_")
      })
      .map((application) => ({
        ...application,
        tenant: {
          ...(leadsById.get(application.tenant_lead_id) || {
            id: application.tenant_lead_id, full_name: null, email: null, phone: null, source: null,
          }),
          first_name: application.tenant_user_id ? byUser.get(application.tenant_user_id)?.first_name || null : null,
          last_name: application.tenant_user_id ? byUser.get(application.tenant_user_id)?.last_name || null : null,
          dni: verifiedByEmail.get((leadsById.get(application.tenant_lead_id)?.email || "").trim().toLowerCase())
            || contractDniByLead.get(application.tenant_lead_id)
            || (application.tenant_user_id ? byUser.get(application.tenant_user_id)?.dni : null)
            || byLead.get(application.tenant_lead_id) || application.applicant_dni || null,
          cuit_cuil: application.applicant_cuit_cuil || application.cuit_cuil || null,
        },
      }))

    return NextResponse.json(
      {
        ok: true,
        applications: results,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    )
  } catch (error) {
    console.error("PowerMarket GET failed:", error)

    return NextResponse.json(
      {
        ok: false,
        error: "No se pudieron consultar solicitudes",
      },
      { status: 500 }
    )
  }
}

const ALLOWED_STATUSES = [
  "under_review",
  "more_info_required",
  "prequalified",
  "not_eligible",
  "alternative_offered",
] as const

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await authorize(request)

    if (!ctx) {
      return NextResponse.json(
        { ok: false, error: "No autorizado" },
        { status: 403 }
      )
    }

    const body = await request.json().catch(() => null)

    const id =
      typeof body?.id === "string" ? body.id : ""

    const status =
      typeof body?.status === "string" ? body.status : ""
    const action=typeof body?.action==="string"?body.action:"decision"

    if (
      !/^[0-9a-f-]{36}$/i.test(id) ||
      (action==="decision"?!ALLOWED_STATUSES.includes(status as (typeof ALLOWED_STATUSES)[number]):!["save_details","offer_initial_quote"].includes(action))
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Solicitud o estado inválido",
        },
        { status: 400 }
      )
    }

    const { data: current, error: readError } =
      await ctx.db
        .from("caucion_applications")
        .select(
          "id,status,tenant_lead_id,partner_note,updated_at,approved_max_total_ars,approved_max_rent_ars,initial_quote_required,initial_quote_id,initial_quote_amount_ars,initial_quote_status,initial_quote_valid_until,initial_quote_offered_at,initial_quote_decided_at"
        )
        .eq("id", id)
        .single()

    if (readError || !current) {
      return NextResponse.json(
        {
          ok: false,
          error: "Solicitud inexistente",
        },
        { status: 404 }
      )
    }

    // Never set status for these actions: existing status triggers remain untouched.
    if(action==="save_details"||action==="offer_initial_quote"){
      const reply=(error:string,status:number)=>NextResponse.json({ok:false,error},{status})
      if(typeof body?.expected_updated_at!=="string"||current.updated_at!==body.expected_updated_at)return reply("La ficha cambió. Actualizala antes de guardar.",409)
      const now=new Date().toISOString()
      const patch:Record<string,unknown>={updated_at:now}
      let newQuoteId:string|null=null
      if(action==="save_details"){
        if(!["submitted","under_review","more_info_required","prequalified","alternative_offered","not_eligible"].includes(current.status))return reply("La solicitud no admite cambios.",409)
        if(typeof body.note==="string")patch.partner_note=body.note.trim().slice(0,1500)||null
        if(body.approved_max_total_ars!==undefined){
          if(!["prequalified","alternative_offered"].includes(current.status))return reply("El límite se guarda al precalificar u ofrecer otro monto.",409)
          const amount=initialQuotePrice(body.approved_max_total_ars)
          if(amount===null)return reply("Indicá un límite mayor a cero.",400)
          if(Number(current.approved_max_total_ars)!==amount){
            const {data:approved,error:approvalError}=await ctx.db.from("caucion_events").select("id").eq("application_id",id).eq("event_type","operation_approved").limit(1)
            if(approvalError)throw approvalError
            if(approved?.length)return reply("La operación contractual ya fue aprobada. No se puede modificar su límite.",409)
            patch.approved_max_total_ars=amount
          }
        }
      }else{
        if(!initialQuoteEligible(current.status))return reply("La cotización inicial corresponde a solicitudes aún no precalificadas.",409)
        const price=initialQuotePrice(body.amount_ars),validUntil=initialQuoteValidity(body.valid_until)
        if(price===null||!validUntil)return reply("Ingresá precio total y vigencia futura de hasta 90 días.",400)
        if(current.initial_quote_status==="accepted")return reply("El precio ya fue aceptado. Continuá con la precalificación.",409)
        if(current.initial_quote_status==="offered"&&Number(current.initial_quote_amount_ars)===price&&current.initial_quote_valid_until&&Date.parse(current.initial_quote_valid_until)===Date.parse(validUntil))return NextResponse.json({ok:true,application:current})
        newQuoteId=crypto.randomUUID()
        Object.assign(patch,{initial_quote_id:newQuoteId,initial_quote_amount_ars:price,initial_quote_status:"offered",initial_quote_valid_until:validUntil,initial_quote_offered_at:now,initial_quote_decided_at:null})
      }
      const {data:changed,error:saveError}=await ctx.db.from("caucion_applications").update(patch).eq("id",id).eq("updated_at",current.updated_at).eq("status",current.status).select("id,status,partner_note,updated_at,approved_max_total_ars,approved_max_rent_ars,initial_quote_required,initial_quote_id,initial_quote_amount_ars,initial_quote_status,initial_quote_valid_until,initial_quote_offered_at,initial_quote_decided_at").maybeSingle()
      if(saveError)throw saveError
      if(!changed)return reply("La ficha cambió. Actualizala antes de guardar.",409)
      if(newQuoteId)await notifyInitialQuote(current.tenant_lead_id,newQuoteId)
      return NextResponse.json({ok:true,application:changed})
    }
    const editableStatuses = [
      "submitted",
      "under_review",
      "more_info_required",
      "prequalified",
      "alternative_offered",
      "not_eligible",
    ]

    if (!editableStatuses.includes(current.status)) {
      return NextResponse.json(
        {
          ok: false,
          error: "La solicitud no admite cambios",
        },
        { status: 409 }
      )
    }

    const amount =
      body?.approved_max_total_ars === "" ||
      body?.approved_max_total_ars == null
        ? null
        : Number(body.approved_max_total_ars)

    const rent =
      body?.approved_max_rent_ars === "" ||
      body?.approved_max_rent_ars == null
        ? null
        : Number(body.approved_max_rent_ars)

    if (
      [amount, rent].some(
        (value) =>
          value !== null &&
          (!Number.isFinite(value) || value < 0)
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Montos inválidos",
        },
        { status: 400 }
      )
    }

    const isApproval =
      status === "prequalified" ||
      status === "alternative_offered"

    if (
      isApproval &&
      amount === null &&
      rent === null
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Indicá un límite aprobado",
        },
        { status: 400 }
      )
    }

    if(isApproval&&(current.initial_quote_required||current.initial_quote_id)&&current.initial_quote_status!=="accepted")return NextResponse.json({ok:false,error:"El inquilino todavía no aceptó el precio inicial."},{status:409})
    const note = (typeof body?.note==="string"?body.note:String(current.partner_note||"")).slice(0,1500).trim()

    // One Postgres transaction: status update and audit event cannot diverge.
    const { data: changed, error: decisionError } = await ctx.db.rpc(
      "caucion_record_partner_decision",
      {
        p_application_id: id,
        p_expected_status: current.status,
        p_new_status: status,
        p_actor_user_id: ctx.userId,
        p_approved_max_total_ars: isApproval ? amount : null,
        p_approved_max_rent_ars: isApproval ? rent : null,
        p_note: note,
      }
    )

    if (decisionError) {
      if (decisionError.code === "42883" || decisionError.code === "PGRST202") {
        return NextResponse.json(
          { ok: false, error: "Auditoría transaccional no instalada. La decisión no fue guardada." },
          { status: 503 }
        )
      }
      if (decisionError.code === "40001") {
        return NextResponse.json(
          { ok: false, error: "Otro operador modificó la solicitud. Actualizá la página." },
          { status: 409 }
        )
      }
      console.error("PowerMarket atomic decision failed:", decisionError)
      return NextResponse.json(
        { ok: false, error: "No se pudo guardar la decisión y su auditoría." },
        { status: 500 }
      )
    }

    // Database state and audit event are committed before any delivery.
    // Notification failure never rolls back or repeats an operator decision.
    if (current.status !== status) await dispatchPowerMarketNotifications({ table: "caucion_applications", id, status })

    return NextResponse.json({
      ok: true,
      application: changed,
    })
  } catch (error) {
    console.error("PowerMarket PATCH failed:", error)

    return NextResponse.json(
      {
        ok: false,
        error: "No se pudo guardar la decisión",
      },
      { status: 500 }
    )
  }
}

