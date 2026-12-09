import { NextRequest, NextResponse } from "next/server"
import { createHash } from "node:crypto"
import { getPowerMarketOperationApproval } from "@/lib/powermarket/operation-approval"
import { createClient } from "@supabase/supabase-js"
import {
  economicTermsComplete, ownerLegalTermsComplete, tenantLegalTermsComplete,
  resolveClosingGuidance,
} from "@/lib/contracts/closing-guidance"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function reply(body: object, status = 200) {
  return NextResponse.json(body, {
    status, headers: {"Cache-Control":"no-store"},
  })
}

async function context(token: string) {
  if (token.length < 20 || token.length > 300) return null
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing database environment")
  const db = createClient(url, key, {
    auth: {persistSession:false,autoRefreshToken:false},
  })
  const {data:access,error:accessError} = await db.from("lead_contract_access_tokens")
    .select("id,contract_id,lead_id,role,revoked_at,expires_at")
    .eq("token",token).maybeSingle()
  if (accessError || !access || !["owner","tenant"].includes(access.role) ||
      access.revoked_at ||
      (access.expires_at && Date.parse(access.expires_at) < Date.now())) return null

  const {data:contract,error:contractError} = await db.from("lead_contracts")
    .select("id,owner_lead_id,tenant_lead_id,status,content,terms_json,tenant_agreed_at,owner_agreed_at,updated_at")
    .eq("id",access.contract_id).maybeSingle()
  if (contractError || !contract) return null
  if (access.lead_id !== (access.role === "owner" ? contract.owner_lead_id : contract.tenant_lead_id))
    return null
  const terms = contract.terms_json && typeof contract.terms_json === "object" &&
    !Array.isArray(contract.terms_json)
      ? contract.terms_json as Record<string,unknown> : {}

  const {data:guarantors,error:guarantorError} = await db.from("contract_guarantors")
    .select("status,review_status,document_revision,approved_revision,full_name")
    .eq("lead_contract_id",contract.id).limit(2)
  if (guarantorError) throw new Error("Guarantor state unavailable")
  // Select the real, active insurance application for this contract's tenant.
  // Never infer insurance from an owner form or from a generic guarantee string.
  const {data:caucionApplications,error:caucionError} = await db
    .from("caucion_applications")
    .select("id,status,decision_expires_at")
    .eq("tenant_lead_id", contract.tenant_lead_id)
    .not("status","in","(draft,withdrawn,expired)")
    .order("created_at",{ascending:false}).limit(2)
  if(caucionError) throw new Error("Caucion status unavailable")
  if ((caucionApplications || []).length > 1)
    throw new Error("Ambiguous active caucion applications")
  const activeCaucion = caucionApplications?.[0] || null
  const caucionStatus = activeCaucion
    ? (activeCaucion.decision_expires_at &&
       Date.parse(activeCaucion.decision_expires_at) <= Date.now()
       ? "expired" : activeCaucion.status)
    : null
  const generated = Boolean(contract.content) &&
    ["generated","agreed","signed"].includes(contract.status)
  // Verify authorization against this exact contract version, never the
  // chronology or the application status alone.
  const caucionApproval = activeCaucion && generated && contract.content
    ? await getPowerMarketOperationApproval(db, {
        applicationId: activeCaucion.id,
        contractId: contract.id,
        contractContent: contract.content,
      })
    : null
  if (caucionApproval?.reason === "operation_approval_lookup_failed" ||
      caucionApproval?.reason === "operation_review_lookup_failed")
    throw new Error("PowerMarket approval verification unavailable")

  // Multiple competing guarantors must not be interpreted as an approved guarantee.
  const guarantor = (guarantors || []).length === 1 ? guarantors![0] : null
  const role = access.role as "owner" | "tenant"
  const guidance = resolveClosingGuidance({
    role,
    contractStatus:contract.status,
    generated,
    viewerAgreed:Boolean(role === "owner" ? contract.owner_agreed_at : contract.tenant_agreed_at),
    otherAgreed:Boolean(role === "owner" ? contract.tenant_agreed_at : contract.owner_agreed_at),
    ownerLegalComplete:ownerLegalTermsComplete(terms),
    tenantLegalComplete:tenantLegalTermsComplete(terms),
    // A saved draft is NOT an owner's completed step. Only an explicit
    // finalize action can move responsibility to the guarantor or tenant.
    ownerEconomicComplete:Boolean(terms.owner_economic_finalized_at) &&
      economicTermsComplete(terms.owner_economic_draft),
    caucion:caucionStatus ? {status:caucionStatus,operationApproved:caucionApproval?.allowed === true} : null,
    guarantor:guarantor ? {
      status:guarantor.status,
      review_status:guarantor.review_status,
      document_revision:guarantor.document_revision,
      approved_revision:guarantor.approved_revision,
      full_name:guarantor.full_name,
    }:null,
  })
  // Contract regeneration creates a new milestone, even with the same status.
  if (generated) {
    const version = createHash("sha256").update(String(contract.content || ""))
      .digest("hex").slice(0,16)
    guidance.key = guidance.key + ":" + version
  }
  return {
    db, access, contract, guidance,
    progress: activeCaucion ? {
      tenantAccepted: Boolean(contract.tenant_agreed_at),
      ownerAccepted: Boolean(contract.owner_agreed_at),
      partnerApproved: caucionApproval?.allowed === true,
    } : null,
  }
}

export async function GET(request: NextRequest) {
  try {
    const token=request.nextUrl.searchParams.get("token")?.trim() || ""
    const ctx=await context(token)
    if(!ctx)return reply({ok:false,error:"Cierre no autorizado"},403)
    const {data:receipt,error}=await ctx.db.from("closing_guidance_receipts")
      .select("acknowledged_at")
      .eq("contract_id",ctx.contract.id)
      .eq("lead_id",ctx.access.lead_id)
      .eq("event_key",ctx.guidance.key)
      .maybeSingle()
    if(error)throw new Error("Guidance receipt read failed")
    return reply({ok:true,guidance:ctx.guidance,progress:ctx.progress,acknowledged:Boolean(receipt)})
  } catch(error) {
    console.error("closing-guidance GET",error)
    return reply({ok:false,error:"No pudimos cargar el siguiente paso"},503)
  }
}

export async function POST(request: NextRequest) {
  try {
    const body=await request.json().catch(()=>null)
    const token=typeof body?.token==="string" ? body.token.trim() : ""
    const key=typeof body?.eventKey==="string" ? body.eventKey.trim() : ""
    if(!/^closing:[a-z0-9:_-]{1,130}$/.test(key))return reply({ok:false,error:"Evento inválido"},400)
    const ctx=await context(token)
    if(!ctx)return reply({ok:false,error:"Cierre no autorizado"},403)
    // Mark only a REAL, currently applicable event as seen, never arbitrary stages.
    if(ctx.guidance.key !== key || !ctx.guidance.showPopup)
      return reply({ok:false,error:"El estado cambió. Actualizá el cierre."},409)
    const {error}=await ctx.db.from("closing_guidance_receipts").upsert({
      contract_id:ctx.contract.id,
      lead_id:ctx.access.lead_id,
      event_key:key,
    },{onConflict:"contract_id,lead_id,event_key",ignoreDuplicates:true})
    if(error)throw new Error("Guidance acknowledgement failed")
    return reply({ok:true,acknowledged:true})
  } catch(error) {
    console.error("closing-guidance POST",error)
    return reply({ok:false,error:"No pudimos registrar el aviso"},503)
  }
}
