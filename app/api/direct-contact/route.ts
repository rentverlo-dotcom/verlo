import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { randomBytes } from "node:crypto"
import { DIRECT_CONTACT_ENABLED, directWhatsAppNumber } from "@/lib/direct-contact/flow"
import { notifyLeadOnce } from "@/lib/lead-notifications"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })

export async function POST(request: NextRequest) {
  if (!DIRECT_CONTACT_ENABLED) return reply({ok:false},404)
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  // Release guard: the first implementation is permitted only on VERLO-QA.
  if (url !== "https://anptswspguyotnasoacq.supabase.co" || !anon || !secret)
    return reply({ok:false,error:"Flujo de prueba no habilitado."},503)
  try {
    const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) return reply({ok:false,error:"Ingresá a Mi VERLO."},401)
    const auth = createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}})
    const {data:{user},error:authError} = await auth.auth.getUser(token)
    if (authError || !user?.email_confirmed_at) return reply({ok:false,error:"Ingresá a Mi VERLO."},401)
    const body = await request.json()
    const matchId = String(body.match_id ?? "")
    const action = String(body.action ?? "")
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId) ||
        !["status","consent","whatsapp","start"].includes(action) ||
        (action === "consent" && body.accepted !== true) ||
        (action === "start" && (body.agreed_to_start !== true || !["personal","powermarket"].includes(body.guarantee_mode))))
      return reply({ok:false,error:"Solicitud inválida."},400)
    const db = createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
    const {data,error} = await db.rpc("verlo_direct_contact",{
      p_match_id:matchId,p_user_id:user.id,p_action:action,
      p_tenant_token:action === "start" ? randomBytes(32).toString("hex") : null,
      p_owner_token:action === "start" ? randomBytes(32).toString("hex") : null,
      p_guarantee_mode:action === "start" ? body.guarantee_mode : null,
    })
    if (error || !data) return reply({ok:false,error:"No pudimos completar la acción. Intentá nuevamente."},503)
    if (data.error) return reply({ok:false,error:data.error === "match_unavailable"
      ? "Esta coincidencia ya no está disponible."
      : data.error === "guarantee_not_available" ? "Elegí una garantía disponible para esta operación." : "Todavía no están dadas las condiciones para continuar."},409)
    if (action === "whatsapp") {
      const phone = directWhatsAppNumber(data.phone)
      if (!phone) return reply({ok:false,error:"El número de contacto no es válido."},409)
      return reply({ok:true,url:"https://wa.me/"+phone})
    }
    if (action === "start") {
      // Existing delivery infrastructure, no new provider or credentials. QA:
      // never send to real customers; delivery is tested separately.
      if (data.new_start && process.env.VERLO_DIRECT_CONTACT_QA_NOTIFY === "true") {
        const {data:recipient} = await db.from("lead_intake").select("email").eq("id",data.counterpart_lead_id).maybeSingle()
        if (recipient?.email?.toLowerCase().endsWith("@example.com")) {
          try {
            await notifyLeadOnce({
              eventKey:"direct_closing_started:"+data.contract_id,
              eventType:"contract_accept_waiting",
              leadId:data.counterpart_lead_id,entityType:"contract",entityId:data.contract_id,
              title:"VERLO · Iniciaron el cierre de tu alquiler",
              body:"La otra parte inició la formalización. Entrá a Mi VERLO para revisar las condiciones del alquiler.",
              url:"https://verlo.lat/mi-verlo",
            })
          } catch { console.error("direct_closing_notification_failed",data.contract_id) }
        }
      }
      return reply({ok:true,url:"/cierre/"+data.closing_token})
    }
    // Existing users can get contact-ready at the moment the second consent
    // arrives. Reuse the existing candidate email/push event and queue, with
    // a distinct deduplication key. QA dispatch remains synthetic-only.
    if (action === "consent" && data.own_consent && data.counterpart_consent && data.tenant_verified &&
        process.env.VERLO_DIRECT_CONTACT_QA_NOTIFY === "true") {
      const {data:match}=await db.from("lead_matches").select("owner_lead_id,tenant_lead_id").eq("id",matchId).maybeSingle()
      const recipientId=data.role==="owner"?match?.tenant_lead_id:match?.owner_lead_id
      if(recipientId){
        const {data:recipient}=await db.from("lead_intake").select("email").eq("id",recipientId).maybeSingle()
        if(recipient?.email?.toLowerCase().endsWith("@example.com")){
          try{await notifyLeadOnce({eventKey:"direct_contact_ready:"+matchId+":"+recipientId,
            eventType:"tenant_verification_submitted",leadId:recipientId,entityType:"match",entityId:matchId,
            title:"VERLO · Contacto habilitado",body:"Ya pueden contactarse por WhatsApp. Entrá a Mi VERLO.",url:"https://verlo.lat/mi-verlo"})}
          catch{console.error("direct_contact_ready_notification_failed",matchId)}
        }
      }
    }
    return reply({ok:true,...data})
  } catch { return reply({ok:false,error:"No pudimos completar la solicitud."},503) }
}
