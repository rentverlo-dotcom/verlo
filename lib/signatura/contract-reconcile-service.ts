import { NextResponse } from "next/server"
import { createHash } from "node:crypto"
import {loadApprovedAnnexes,annexManifest,manifestMatches} from "@/lib/contracts/guarantor-annexes"
import { after } from "next/server"
import { recordOperationalIncident } from "@/lib/monitoring/operational-incidents"
import { expectedSigners, biometricDniMatches } from "@/lib/signatura/contract-identity"
import { loadSignaturaContractParticipants } from "@/lib/signatura/contract-access"
import { getSignaturaDocument, getSignaturaBiometrics, downloadSignaturaEvidence } from "@/lib/signatura/client"
import {createSignedContractDossier} from "@/lib/contracts/signed-contract-dossier"
import type {Annex} from "@/lib/contracts/guarantor-annexes"

const reply=(data:object,status=200)=>{
  if(status>=500)after(()=>recordOperationalIncident("signatura_reconcile_failure"))
  return NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}})
}
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** Internal completion state machine. Only called after verified auth or signed webhook. */
export async function reconcileSignaturaContractById(db:any,id:string,participantEmail:string,participantUserId:string){
  if(!uuid.test(id))return reply({ok:false,error:"Invalid contract"},400)
  const participants=await loadSignaturaContractParticipants(db,id,participantEmail,participantUserId)
  if(!participants)return reply({ok:false,error:"Contract unavailable"},404)
  const {data:record,error:lookupError}=await db.from("signatura_contract_signings")
    .select("id,document_id,document_sha256,status,owner_signature_id,tenant_signature_id,guarantor_signature_id,guarantor_email,archived_pdf_key")
    .eq("lead_contract_id",id).maybeSingle()
  if(lookupError)return reply({ok:false,error:"Unavailable"},503)
  if(!record)return reply({ok:true,status:"not_started"})
  if(record.status==="completed"){
    // Recover the rental activation after a verified complete archive.
    if (!record.archived_pdf_key?.startsWith(`signatura/contracts/${id}/`) ||
        !record.archived_pdf_key.endsWith("-signed.pdf"))
      return reply({ok:false,error:"Signed archive missing; manual review required"},409)
    const { data:rental,error:rentalError }=await db.from("rentals")
      .select("id,status").eq("lead_contract_id",id).maybeSingle()
    if(rentalError||!rental)return reply({ok:false,error:"Rental activation unavailable"},503)
    if(rental.status==="pending_signature"){
      const {error:activateError}=await db.from("rentals")
        .update({status:"active",activated_at:new Date().toISOString(),updated_at:new Date().toISOString()})
        .eq("id",rental.id).eq("lead_contract_id",id).eq("status","pending_signature")
      if(activateError)return reply({ok:false,error:"Rental activation unavailable"},503)
    }
    return reply({ok:true,status:"completed"})
  }
  if(record.status!=="pending"||!record.document_id)
    return reply({ok:false,error:"Manual reconciliation required"},409)
  const contract=participants.contract
  if(!contract.content || createHash("sha256").update(contract.content,"utf8").digest("hex")!==record.document_sha256)
    return reply({ok:false,error:"Contract document version changed"},409)
  if(record.guarantor_email && (!participants.guarantor ||
    participants.guarantor.status!=="accepted" ||
    participants.guarantor.email!==record.guarantor_email))
    return reply({ok:false,error:"Guarantor status mismatch"},409)
  const signerIds=[
    record.owner_signature_id,record.tenant_signature_id,
    ...(record.guarantor_email?[record.guarantor_signature_id]:[]),
  ]
  if(signerIds.some(id=>!id||!uuid.test(id)))return reply({ok:false,error:"Unbound signer"},409)
  const expected=expectedSigners(participants.ownerEmail,participants.tenantEmail,
    contract.terms_json,participants.guarantor)
  if(!expected || expected.length!==signerIds.length)
    return reply({ok:false,error:"Agreed signer documents unavailable"},409)

  // Require independently HMAC-verified durable DS webhook events for ALL signers.
  const {data:events,error:eventError}=await db.from("signatura_webhook_events")
    .select("signature_id").eq("document_id",record.document_id)
    .eq("notification_action","DS").in("signature_id",signerIds)
  if(eventError)return reply({ok:false,error:"Webhook evidence unavailable"},503)
  if(!signerIds.every(id=>(events||[]).some((event:any)=>event.signature_id===id)))
    return reply({ok:true,status:"pending",reason:"signer_webhook_pending"})

  // Independently verify DS events, provider completion, biometric status
  // and each signed DNI below. No static certification flag substitutes proof.

  let pdf:Buffer
  let certificate:Buffer
  let evidenceZip:Buffer
  try{
    const document=await getSignaturaDocument(record.document_id)
    if(document.id!==record.document_id || document.status!=="CO")
      return reply({ok:true,status:"pending",reason:"provider_not_completed"})
    for(let i=0;i<signerIds.length;i++){
      const signatureId=signerIds[i]!
      const signer=document.signatures?.find(s=>s.id===signatureId)
      const validation=(signer as typeof signer & {validations?:{BI?:{validated?:boolean}}})?.validations
      if(signer?.status!=="CO" || validation?.BI?.validated!==true)
        return reply({ok:true,status:"pending",reason:"biometrics_not_confirmed"})
      const biometric=await getSignaturaBiometrics(signatureId)
      if(!biometricDniMatches(biometric,expected[i].dni))
        return reply({ok:false,error:"Signer DNI does not match agreed contract"},409)
    }
    // Signatura recommends permanently preserving the COMPLETE ZIP and
    // readable audit certificate, in addition to the signed PDF.
    ;[pdf,certificate,evidenceZip]=await Promise.all([
      downloadSignaturaEvidence(record.document_id,"document"),
      downloadSignaturaEvidence(record.document_id,"pdf-certificate"),
      downloadSignaturaEvidence(record.document_id,"zipfile"),
    ])
  }catch{
    return reply({ok:false,error:"Provider verification unavailable"},502)
  }
  // Keep the provider-signed PDF immutable. Signatura may reserialize and
  // recompress its attachment streams; byte-searching the signed PDF cannot
  // prove preservation. VERLO separately retains the hash-verified originals
  // in a downloadable dossier without claiming they are separately signed.
  const recordedAnnexes=participants.contract.terms_json?.guarantor_annex_manifest
  let originalAnnexes:Annex[]=[]
  let approvedRevision:number|null=null
  if(record.guarantor_email){
    if(!participants.guarantor||!Array.isArray(recordedAnnexes)||!recordedAnnexes.length)
      return reply({ok:false,error:"Falta el manifiesto de anexos contractuales del garante."},409)
    const revision=participants.contract.terms_json?.guarantor_annex_revision
    if(!Number.isInteger(revision)||revision!==participants.guarantor.document_revision||
      revision!==participants.guarantor.approved_revision)
      return reply({ok:false,error:"La revisión de documentos cambió desde la firma."},409)
    try{originalAnnexes=await loadApprovedAnnexes(db,participants.guarantor.id,revision)}
    catch{return reply({ok:false,error:"Los documentos originales del garante no están disponibles."},503)}
    if(!manifestMatches(recordedAnnexes,annexManifest(originalAnnexes)))
      return reply({ok:false,error:"El manifiesto del contrato no coincide con los documentos originales."},409)
    approvedRevision=revision
  }
  const maxSize=50*1024*1024
  if(pdf.length<100 || pdf.length>maxSize ||
    !pdf.subarray(0,5).equals(Buffer.from("%PDF-")) ||
    certificate.length<100 || certificate.length>maxSize ||
    !certificate.subarray(0,5).equals(Buffer.from("%PDF-")) ||
    evidenceZip.length<100 || evidenceZip.length>maxSize ||
    !evidenceZip.subarray(0,2).equals(Buffer.from("PK")))
    return reply({ok:false,error:"Signed evidence artifact invalid"},502)

  const path=`signatura/contracts/${id}/${record.document_id}-signed.pdf`
  let dossier
  try{
    dossier=createSignedContractDossier({
      contractId:id,documentId:record.document_id,
      contractSha256:record.document_sha256,signedPdf:pdf,
      annexes:originalAnnexes,guarantorRevision:approvedRevision,
      // We deliberately do not claim to have proven byte-for-byte embedding
      // in the provider-signed document after it has been processed.
      embeddedInSignedPdf:false,
    })
  }catch{return reply({ok:false,error:"No se pudo preparar el expediente original verificable."},503)}
  const bucket=db.storage.from("private-documents")
  const artifacts=[
    {path,content:pdf,contentType:"application/pdf"},
    {path:`signatura/contracts/${id}/${record.document_id}-certificate.pdf`,
      content:certificate,contentType:"application/pdf"},
    {path:`signatura/contracts/${id}/${record.document_id}-evidence.zip`,
      content:evidenceZip,contentType:"application/zip"},
    {path:`signatura/contracts/${id}/${record.document_id}-dossier.zip`,
      content:dossier.zip,contentType:"application/zip"},
    {path:`signatura/contracts/${id}/${record.document_id}-manifest.json`,
      content:dossier.manifest,contentType:"application/json"},
  ]
  for(const item of artifacts){
    const {error:uploadError}=await bucket.upload(item.path,item.content,{
      contentType:item.contentType,cacheControl:"private, no-store",upsert:false,
    })
    if(uploadError){
      // Reconciliation after an interrupted DB transaction must be idempotent.
      // Accept an existing immutable object ONLY if its bytes are identical.
      const {data:existing,error:readError}=await bucket.download(item.path)
      if(readError||!existing)return reply({ok:false,error:"Private evidence archive unavailable"},503)
      const existingBytes=Buffer.from(await existing.arrayBuffer())
      if(createHash("sha256").update(existingBytes).digest("hex")!==
         createHash("sha256").update(item.content).digest("hex"))
        return reply({ok:false,error:"Archived evidence content conflict"},409)
    }
  }
  if(record.guarantor_email && participants.guarantor){
    const {error:guarantorError}=await db.from("contract_guarantors")
      .update({signed_at:new Date().toISOString(),signatura_document_id:record.document_id,
        signatura_signature_id:record.guarantor_signature_id,
        updated_at:new Date().toISOString()})
      .eq("id",participants.guarantor.id).eq("lead_contract_id",id).eq("status","accepted")
    if(guarantorError)return reply({ok:false,error:"Guarantor signature synchronization unavailable"},503)
  }
  const {data:updated,error:updateError}=await db.from("signatura_contract_signings")
    .update({status:"completed",completed_at:new Date().toISOString(),
      archived_pdf_key:path,updated_at:new Date().toISOString()})
    .eq("id",record.id).eq("status","pending")
    .eq("document_id",record.document_id).eq("document_sha256",record.document_sha256)
    .select("id").maybeSingle()
  if(updateError)return reply({ok:false,error:"Archive recorded but completion needs review"},503)
  // A verified archive is the ONLY transition from pending_signature to active.
  // Replayed reconciliations may repair a previous partial activation.
  const { data: rental, error: rentalError } = await db.from("rentals")
    .select("id,status,activated_at").eq("lead_contract_id",id).maybeSingle()
  if(rentalError || !rental)return reply({ok:false,error:"Signed contract archived, rental activation needs review"},503)
  if (rental.status === "pending_signature") {
    const { error: activateError } = await db.from("rentals")
      .update({status:"active",activated_at:new Date().toISOString(),updated_at:new Date().toISOString()})
      .eq("id",rental.id).eq("lead_contract_id",id).eq("status","pending_signature")
    if(activateError)return reply({ok:false,error:"Signed contract archived, rental activation needs review"},503)
  } else if (rental.status !== "active") {
    return reply({ok:false,error:"Unexpected rental state after signature verification"},409)
  }
  return reply({ok:true,status:updated?"completed":"already_processed"})
}
