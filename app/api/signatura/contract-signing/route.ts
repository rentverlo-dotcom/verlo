import { NextRequest, NextResponse, after } from "next/server"
import { createHash } from "node:crypto"
import { createCaucionContractPdf } from "@/lib/powermarket/contract-pdf"
import { checkPowerMarketSigningApproval } from "@/lib/powermarket/signing-approval"
import {loadApprovedAnnexes,annexManifest,manifestMatches,type Annex} from "@/lib/contracts/guarantor-annexes"
import { createSignaturaDocument, getSignaturaDocument, getSignaturaSigningUrl } from "@/lib/signatura/client"
import { checkTraditionalSigningReadiness } from "@/lib/identik/traditional-signing-preflight"
import { reconcileSignaturaContractById } from "@/lib/signatura/contract-reconcile-service"
import { requireSignaturaContractActor } from "@/lib/signatura/contract-auth"
import { expectedSigners, resolveSignaturaSignerIds } from "@/lib/signatura/contract-identity"
import { loadSignaturaContractParticipants } from "@/lib/signatura/contract-access"
import { enqueueVerloEmailSafely } from "@/lib/notifications/verlo-email-outbox"
import { notifyGuarantorPush } from "@/lib/guarantors/send-push"
import { notifyLeadOnce } from "@/lib/lead-notifications"
import { signaturaEnvironment, signaturaContractCreationAllowed, signaturaReturnUrl as trustedSignaturaReturnUrl } from "@/lib/signatura/availability"

export const runtime="nodejs"
export const dynamic="force-dynamic"
export const maxDuration=60
const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}})
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
function signaturaReturnUrl():string { return trustedSignaturaReturnUrl() }


/** Read access to exactly this account's own private signing link. */
export async function GET(req:NextRequest) {
  const actor=await requireSignaturaContractActor(req)
  if(!actor)return reply({ok:false,error:"Unauthorized"},401)
  const id=req.nextUrl.searchParams.get("contractId")||""
  if(!uuid.test(id))return reply({ok:false,error:"Invalid contract"},400)
  const participants=await loadSignaturaContractParticipants(actor.db,id,actor.email,actor.user.id)
  if(!participants)return reply({ok:false,error:"Contract unavailable"},404)
  const {data:signing,error}=await actor.db.from("signatura_contract_signings")
    .select("status,document_id,document_sha256,owner_signature_id,tenant_signature_id,guarantor_signature_id")
    .eq("lead_contract_id",id).maybeSingle()
  if(error)return reply({ok:false,error:"Unavailable"},503)
  if(!signing) {
    const gate=await checkTraditionalSigningReadiness(actor.db,id,"signatura")
    // Never offer a billable Prepare button while production safeguards block creation.
    const hasGuarantor = Boolean(participants.guarantor)
    const creationEnabled = Boolean(signaturaEnvironment() && signaturaContractCreationAllowed())
    const certified = !hasGuarantor || (
      (signaturaEnvironment() !== "production" || process.env.SIGNATURA_SIGNER_BINDING_CERTIFIED === "true") &&
      process.env.SIGNATURA_GUARANTOR_CLAUSE_APPROVED === "true"
    )
    const ready = gate.allowed && creationEnabled && certified
    return reply({ok:true,status:ready?"ready":"blocked",
      reason:!gate.allowed?gate.reason:!creationEnabled?"signatura_creation_disabled":
        !certified?"signatura_three_party_certification_pending":null,
      role:participants.role})
  }
  // Never expose signing links after a contract version has changed.
  if(!participants.contract.content ||
    createHash("sha256").update(participants.contract.content,"utf8").digest("hex")!==signing.document_sha256)
    return reply({ok:false,error:"Contract version changed; signing requires review"},409)
  // Recheck current payment, caucion, and guarantor dossier approval before
  // returning any existing signing link. Old links must not bypass revocation.
  if (signing.status === "pending") {
    const currentGate = await checkTraditionalSigningReadiness(actor.db,id,"signatura")
    if(!currentGate.allowed) return reply({ok:true,status:"blocked",reason:currentGate.reason,role:participants.role})
  }
  if(signing.status==="completed")return reply({ok:true,status:"completed",role:participants.role})
  if(signing.status!=="pending"||!signing.document_id)
    return reply({ok:true,status:"manual_review_required",role:participants.role})
  // Backfill completion for documents already signed before automatic webhook
  // reconciliation was deployed. Only the three authenticated DS events can
  // trigger the heavy provider checks. This GET never marks a contract signed.
  const allSignerIds=[
    signing.owner_signature_id,signing.tenant_signature_id,
    ...(signing.guarantor_signature_id?[signing.guarantor_signature_id]:[]),
  ].filter(Boolean)
  if(allSignerIds.length >= 2) {
    const {data:events,error:eventError}=await actor.db.from("signatura_webhook_events")
      .select("signature_id").eq("document_id",signing.document_id)
      .eq("notification_action","DS").in("signature_id",allSignerIds)
    if(!eventError && allSignerIds.every(signerId=>events?.some((e:any)=>e.signature_id===signerId))) {
      after(async()=>{
        try {
          const result=await reconcileSignaturaContractById(actor.db,id,actor.email,actor.user.id)
          if(!result.ok) {
            // Reconciliation errors are fixed internal categories only. Never log
            // contract contents, biometric data, DNI, emails, or provider URLs.
            const detail=await result.json().catch(()=>({})) as {error?:unknown}
            const code=typeof detail.error==="string" ? detail.error : "unknown"
            console.error("signatura_contract_auto_reconcile_failed",{
              status:result.status,reason:code,
            })
          }
        }catch(error) {
          console.error("signatura_contract_auto_reconcile_error",{
            code:error instanceof Error?error.name:"unknown",
          })
        }
      })
    }
  }
  const signerId=participants.role==="owner"?signing.owner_signature_id:
    participants.role==="tenant"?signing.tenant_signature_id:signing.guarantor_signature_id
  if(!signerId)return reply({ok:false,error:"Signer missing; reconciliation required"},503)
  // A verified webhook for this exact signer proves their own signature step.
  // Never send an already signed participant back through the provider flow.
  const {data:signatureDone,error:signatureEventError}=await actor.db.from("signatura_webhook_events")
    .select("id").eq("document_id",signing.document_id)
    .eq("signature_id",signerId).eq("notification_action","DS")
    .limit(1).maybeSingle()
  if(signatureEventError)return reply({ok:false,error:"Signature status unavailable"},503)
  if(signatureDone)return reply({ok:true,status:"pending",role:participants.role,signedByYou:true})
  try {
    const signingUrl=await getSignaturaSigningUrl(signing.document_id,signerId)
    if(!signingUrl)return reply({ok:true,status:"pending",role:participants.role})
    return reply({ok:true,status:"pending",role:participants.role,signingUrl})
  }catch{return reply({ok:false,error:"Provider unavailable"},502)}
}

/** Explicit user action; no retries or provider-created emails/WhatsApp. */
export async function POST(req:NextRequest) {
  if(!signaturaEnvironment())
    return reply({ok:false,error:"Signatura not enabled in this environment"},404)
  if(!signaturaContractCreationAllowed())
    return reply({ok:false,error:"Contract signing is not yet enabled"},503)
  const actor=await requireSignaturaContractActor(req)
  if(!actor)return reply({ok:false,error:"Unauthorized"},401)
  const body=await req.json().catch(()=>null)
  const id=String(body?.contractId||"")
  if(!uuid.test(id)||body?.acknowledged!==true)
    return reply({ok:false,error:"Explicit approval and a valid contract are required"},400)
  const participants=await loadSignaturaContractParticipants(actor.db,id,actor.email,actor.user.id)
  if(!participants)return reply({ok:false,error:"Contract unavailable"},404)
  // A guarantor cannot trigger paid document creation on someone else's operation.
  if(participants.role==="guarantor")
    return reply({ok:false,error:"Owner or tenant must prepare the document"},403)
  const gate=await checkTraditionalSigningReadiness(actor.db,id,"signatura")
  if(!gate.allowed)return reply({ok:false,error:"Contract not ready",reason:gate.reason},409)
  const {contract,ownerEmail,tenantEmail,guarantor}=participants
  // Guarantor envelopes require independent three-party identity mapping certification.
  if(guarantor && signaturaEnvironment()==="production" && process.env.SIGNATURA_SIGNER_BINDING_CERTIFIED!=="true")
    return reply({ok:false,error:"Three-party signer mapping requires certification before paid creation"},503)
  if(contract.status!=="agreed"||!contract.content)
    return reply({ok:false,error:"Agreement missing"},409)
  if(guarantor) {
    if(process.env.SIGNATURA_GUARANTOR_CLAUSE_APPROVED!=="true")
      return reply({ok:false,error:"Legal review of guarantor clause pending"},503)
    if(guarantor.status!=="accepted"||!guarantor.auth_user_id ||
       !contract.content.includes(guarantor.full_name) ||
       !contract.content.includes("DNI "+guarantor.dni))
      return reply({ok:false,error:"Guarantor not included in agreed document"},409)
  }
  // Exact signer-to-URL mapping must be proven in QA before any billable creation.
  let completeUrl:string
  try {completeUrl=signaturaReturnUrl()}
  catch {return reply({ok:false,error:"Return URL not available"},503)}
  // The first real contract must prove the signer IDs from Signatura itself.
  // resolveSignaturaSignerIds rejects missing or ambiguous DNI/email metadata,
  // preserves the paid document for manual recovery and never assigns by order.
  const signerSpecs=expectedSigners(ownerEmail,tenantEmail,contract.terms_json,guarantor)
  if(!signerSpecs)return reply({ok:false,error:"DNI o identidad de firmantes incompletos o duplicados; revisá los datos legales del contrato"},409)
  const hash=createHash("sha256").update(contract.content,"utf8").digest("hex")
  // Verify each approved annex before any reserved or billable signing action.
  let attachments:Annex[] = []
  if(guarantor){
    const rev=guarantor.document_revision
    if(!Number.isInteger(rev)||rev!==guarantor.approved_revision)
      return reply({ok:false,error:"La documentación cambió y requiere nueva aprobación."},409)
    try {attachments=await loadApprovedAnnexes(actor.db,guarantor.id,rev)}
    catch{return reply({ok:false,error:"No están disponibles los anexos aprobados o exceden el tamaño permitido."},409)}
    if(!manifestMatches(contract.terms_json?.guarantor_annex_manifest,annexManifest(attachments))||
      contract.terms_json?.guarantor_annex_revision!==rev)
      return reply({ok:false,error:"Los anexos no coinciden con la versión del contrato aceptada. Regenerá el contrato."},409)
  }
  // If PowerMarket has already attached its certificate, bind the verified
  // original PDF to the SAME signing document as a contractual annex.
  // No extra signer, consent, supplier charge, or clause change.
  let caucionCertificate:{filename:string;mimeType:"application/pdf";content:Buffer;sha256:string}|null=null
  const partner=await checkPowerMarketSigningApproval(actor.db,{
    contractId:id,tenantLeadId:contract.tenant_lead_id,contractContent:contract.content
  })
  if(partner.allowed && partner.reason==="operation_approved" && "reviewId" in partner && partner.reviewId){
    const {data:certificateEvent,error:certificateError}=await actor.db.from("caucion_events")
      .select("event_key,actor_user_id,payload")
      .eq("event_key","powermarket:certificate:"+partner.reviewId)
      .eq("event_type","certificate_uploaded").maybeSingle()
    if(certificateError)return reply({ok:false,error:"No se pudo verificar el certificado de caución."},503)
    if(certificateEvent){
      const event=certificateEvent
      const prefix=`powermarket/certificates/${partner.applicationId}/${id}/${partner.reviewId}/`
      const key=event.payload?.private_pdf_key
      if(!event.actor_user_id||event.payload?.contract_id!==id||
        event.payload?.review_id!==partner.reviewId||typeof key!=="string"||
        !key.startsWith(prefix)||!key.endsWith(".pdf"))
        return reply({ok:false,error:"El certificado de caución no coincide con este contrato."},409)
      const {data:file,error:downloadError}=await actor.db.storage.from("tenant-documents").download(key)
      if(downloadError||!file)return reply({ok:false,error:"Certificado de caución no disponible."},503)
      const original=Buffer.from(await file.arrayBuffer())
      const signature=createHash("sha256").update(original).digest("hex")
      if(original.length<100||original.length>12*1024*1024||
         original.subarray(0,5).toString("ascii")!=="%PDF-"||
         signature!==event.payload?.sha256)
        return reply({ok:false,error:"El certificado de caución fue modificado o está dañado."},409)
      caucionCertificate={filename:"ANEXO_99.pdf",mimeType:"application/pdf",
        content:original,sha256:signature}
    }
  }
  let preparedPdf:Buffer
  try {
    preparedPdf=createCaucionContractPdf({
      documentText:contract.content,version:1,sha256:hash,contractId:id,
      attachments:[
        ...attachments.map(item=>({filename:item.filename,mimeType:item.mimeType,
          content:item.content,sha256:item.sha256})),
        ...(caucionCertificate?[caucionCertificate]:[]),
      ],
    })
    if(preparedPdf.length>45*1024*1024)
      return reply({ok:false,error:"El PDF con anexos supera 45 MB. Reducí su tamaño."},409)
  }catch{return reply({ok:false,error:"No se pudo preparar el PDF con los anexos."},503)}
  // Unique DB reservation precedes all external requests, preventing double charges.
  const {data:reservation,error:reserveError}=await actor.db.from("signatura_contract_signings")
    .insert({lead_contract_id:id,document_sha256:hash,owner_email:ownerEmail,
      tenant_email:tenantEmail,guarantor_email:guarantor?.email||null,
      started_by_user_id:actor.user.id,status:"reserved"})
    .select("id").single()
  if(reserveError||!reservation)return reply({ok:false,error:"Session already reserved; check Mi VERLO"},409)
  try {
    const pdf=preparedPdf
    // All participants can sign in parallel on the prepaid-credit plan.
    // Use biometric DNI ONLY. Never request a Signatura e-mail/SMS OTP.
    // VERLO sends email and push invitations, not the signing provider.
    // Existing pending documents remain immutable and are never recreated.
    const signatures=signerSpecs.map(signer=>({
      validations:{BI:"AR:"+signer.dni},
    }))
    const created=await createSignaturaDocument({
      title:signaturaEnvironment() === "production"
        ? "VERLO - Contrato de alquiler" : "VERLO QA - Contrato sin validez comercial",
      pdf,signatures,
      complete_url:completeUrl,
    })
    // Never assign owner/tenant/guarantor by positional array order.
    // If Signatura omits document-linked biometric identity fields, the
    // session remains reserved for manual recovery instead of billing twice.
    // Persist the provider document ID before interpreting signer fields.
    // A charged document without a certified mapping must be recoverable,
    // without creating a second billable document.
    if(!uuid.test(created.id||""))
      return reply({ok:false,error:"Provider document ID unverified; manual reconciliation required"},503)
    const {data:linked,error:linkError}=await actor.db.from("signatura_contract_signings")
      .update({document_id:created.id,updated_at:new Date().toISOString()})
      .eq("id",reservation.id).eq("status","reserved")
      .is("document_id",null).select("id").maybeSingle()
    if(linkError||!linked)
      return reply({ok:false,error:"Provider document created; manual recovery required"},503)
    // A create response may contain the right number of signers but omit
    // their BI/EM identity values. Re-read this SAME charged document once,
    // and never assign signature IDs by array position or recreate it.
    const ids=await resolveSignaturaSignerIds(created,signerSpecs,getSignaturaDocument)
    if(!ids){
      await actor.db.from("signatura_contract_signings")
        .update({status:"reconciliation_required",updated_at:new Date().toISOString()})
        .eq("id",reservation.id).eq("status","reserved").eq("document_id",created.id)
      return reply({ok:false,error:"Signer identity mapping unverified; manual reconciliation required"},503)
    }
    const {data:saved,error:saveError}=await actor.db.from("signatura_contract_signings")
      .update({document_id:created.id,owner_signature_id:ids[0],tenant_signature_id:ids[1],
        guarantor_signature_id:guarantor?ids[2]:null,status:"pending",
        updated_at:new Date().toISOString()})
      .eq("id",reservation.id).eq("status","reserved").select("id").maybeSingle()
    if(saveError||!saved)
      return reply({ok:false,error:"Provider document created; manual recovery required"},503)
    // Owner and tenant get native email + Web Push. Idempotent event keys
    // preserve one invitation per role per signed contract document.
    for(const [role,leadId] of [
      ["owner",contract.owner_lead_id],["tenant",contract.tenant_lead_id],
    ] as const){
      await notifyLeadOnce({
        eventKey:"signatura_contract:"+id+":"+role,
        eventType:"signature_ready",
        leadId,
        entityType:"contract",entityId:id,
        title:"Tu contrato está listo para firmar",
        body:"El contrato está disponible en Signatura. Ingresá a Mi VERLO para revisar y firmar.",
        url:"/mi-verlo",skipWhatsApp:true,
      }).catch(error=>console.error("Signatura signature-ready notification could not be delivered",role,error))
    }
    // Guarantors are account-based participants, not rental leads.
    if(guarantor){
      await enqueueVerloEmailSafely({
        area:"tradicionales",eventType:"guarantor_signature_ready",
        eventKey:"signatura_contract:"+id+":guarantor",
        recipientEmail:guarantor.email.trim().toLowerCase(),
        recipientRole:"guarantor",url:"/mi-verlo",
      })
    }
    if(guarantor?.auth_user_id){
      await notifyGuarantorPush(guarantor.auth_user_id,{
        title:"Tu contrato está listo para firmar",
        body:"Ingresá a Mi VERLO para validar tu identidad y firmar.",
        url:"/mi-verlo",
      }).catch(()=>undefined)
    }
    return reply({ok:true,status:"pending",contractId:id},201)
  }catch{
    // Reservation remains locked: retrying could create a second billable document.
    return reply({ok:false,error:"Unknown provider outcome; manual reconciliation required"},503)
  }
}
