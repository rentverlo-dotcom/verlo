export type ClosingGuidanceInput = {
  role: "tenant" | "owner"
  contractStatus: string
  generated: boolean
  viewerAgreed: boolean
  otherAgreed: boolean
  ownerLegalComplete: boolean
  tenantLegalComplete: boolean
  ownerEconomicComplete: boolean
  caucion: null | {
    status: string
    operationApproved?: boolean
  }
  guarantor: null | {
    status: string
    review_status: string
    document_revision: number
    approved_revision: number | null
    full_name: string
  }
}

export type ClosingGuidance = {
  key: string
  title: string
  message: string
  actor: "tenant" | "owner" | "guarantor" | "both" | "none"
  action: string | null
  showPopup: boolean
}

const stage = (
  key: string, title: string, message: string,
  actor: ClosingGuidance["actor"], action: string | null,
  showPopup = true,
): ClosingGuidance => ({key,title,message,actor,action,showPopup})

/** Pure interpretation of the CURRENT operation. Do not infer a chronological order. */
export function resolveClosingGuidance(s: ClosingGuidanceInput): ClosingGuidance {
  const g = s.guarantor
  const guaranteeApproved = Boolean(g && g.status === "accepted" &&
    g.review_status === "approved" && g.approved_revision === g.document_revision)
  const revision = g ? String(g.document_revision || 0) : "0"
  const ownerDone = s.ownerLegalComplete && s.ownerEconomicComplete
  // These are mutually exclusive paths: a real PowerMarket application is
  // NEVER an invitation to a personal guarantor.
  const hasCaucion = Boolean(s.caucion)
  const allReady = ownerDone && s.tenantLegalComplete &&
    (hasCaucion || guaranteeApproved)

  // Caucion contracts stop at PowerMarket approval: no new acceptance or
  // payment may proceed before its decision for this exact document.
  if (hasCaucion && s.generated) {
    const approved = s.caucion?.operationApproved === true
    if (!approved && !(s.viewerAgreed && s.otherAgreed)) return stage(
      "closing:caucion:waiting_partner",
      "Esperando aprobación de caución",
      "PowerMarket está revisando la operación. VERLO todavía no permite pagar ni aceptar el contrato. Una vez aprobada, tendrás una bonificación del 50 % en la gestión del contrato. Te avisaremos por email y notificaciones y también podés consultar Mi VERLO.",
      "none", null, false)
    if (s.viewerAgreed && s.otherAgreed && !approved)
      return stage("closing:caucion:accepted_waiting_partner",
        "Contrato aceptado. Esperando aprobación de caución",
        "Estas aceptaciones anteriores quedaron registradas, pero no habilitan el pago ni la firma: primero debe aprobar PowerMarket. VERLO te avisará cuando puedas continuar.",
        "none", null, false)
    if (s.viewerAgreed && s.otherAgreed && approved)
      return stage("closing:caucion:accepted_partner_approved",
        "Contrato aceptado y caución aprobada",
        "Las aceptaciones y la autorización de caución están registradas. VERLO verifica los requisitos de identidad, pagos y firma. Si están completos, podés continuar desde Mi VERLO.",
        "none", null, false)
    if (s.viewerAgreed && !s.otherAgreed)
      return stage("closing:caucion:accepted_waiting_counterpart",
        "Tu aceptación quedó registrada",
        approved
          ? "La caución ya fue aprobada. Estamos esperando la aceptación de la otra parte. No tenés que repetir tu aceptación."
          : "Estamos esperando la aceptación de la otra parte y la aprobación de caución. No tenés que repetir tu aceptación. Te avisaremos cuando haya novedades.",
        s.role === "owner" ? "tenant" : "owner", null, false)
    if (!s.viewerAgreed)
      return stage("closing:caucion:contract_ready",
        "Caución aprobada. Revisá tu contrato",
        "La caución fue aprobada por PowerMarket. Ahora podés continuar con el pago bonificado y revisar la aceptación del contrato. La aceptación no es una firma electrónica.",
        s.role, "Revisar contrato", false)
  }

  if (s.contractStatus === "agreed" || (s.viewerAgreed && s.otherAgreed))
    return stage("closing:agreed", "¡Esta etapa está completa!",
      "Ambas partes confirmaron el acuerdo. VERLO te avisará cuando corresponda continuar con la firma.",
      "none", null)

  if (s.generated) {
    if (s.viewerAgreed)
      return stage("closing:accepted_waiting_counterpart", "¡Tu parte está lista!",
        "Ya confirmaste esta versión del contrato. Estamos esperando que la otra parte complete su revisión.",
        s.role === "owner" ? "tenant" : "owner", null)
    return stage("closing:contract_ready", "El contrato está listo para revisar",
      "Ya está disponible el documento de esta operación. Revisá las condiciones antes de confirmarlo.",
      s.role, "Revisar contrato")
  }

  if (hasCaucion) {
    const eligible = ["prequalified", "alternative_offered"].includes(s.caucion!.status)
    if (s.role === "owner") {
      if (!ownerDone)
        return stage("closing:caucion:owner_conditions_pending",
          "Completá las condiciones del alquiler",
          "Podés guardar y finalizar las condiciones. Esta operación utiliza caución VERLO con PowerMarket, no garante personal.",
          "owner", "Completar condiciones", false)
      if (!s.tenantLegalComplete)
        return stage("closing:caucion:owner_waiting_tenant_legal",
          "¡Tu parte está completa!",
          "Guardamos tus condiciones. El inquilino debe completar los datos legales antes de generar el contrato. La caución se gestiona con PowerMarket.",
          "tenant", null)
      if (!eligible)
        return stage("closing:caucion:owner_waiting_prequalification",
          "Condiciones guardadas",
          "La caución con PowerMarket todavía necesita precalificación vigente antes de generar el contrato. No hace falta un garante personal.",
          "tenant", null)
      return stage("closing:caucion:ready_to_generate",
        "¡Ya podés generar el contrato!",
        "Las condiciones y los datos legales están completos. Generá el contrato para compartirlo con PowerMarket desde el módulo privado; PowerMarket gestiona la póliza y confirma el pago antes de habilitar las firmas.",
        "owner", "Generar contrato")
    }
    if (!s.tenantLegalComplete)
      return stage("closing:caucion:tenant_legal_pending",
        "Completá tus datos legales",
        "Tu garantía es caución VERLO con PowerMarket. Completá tus datos legales para preparar el contrato, sin invitar a un garante personal.",
        "tenant", "Completar mis datos", ownerDone)
    return stage(ownerDone ? "closing:caucion:tenant_waiting_contract" : "closing:caucion:tenant_waiting_owner",
      ownerDone ? "El propietario completó sus condiciones" : "Tu caución está en trámite",
      ownerDone
        ? "Tus datos legales están completos. El propietario debe generar el contrato para que PowerMarket lo consulte y gestione la póliza. Te avisaremos cuando corresponda avanzar."
        : "Tu solicitud de caución se gestiona con PowerMarket. El propietario debe completar las condiciones del alquiler. No necesitás invitar a un garante.",
      "owner", null, ownerDone)
  }

  if (s.role === "owner") {
    if (g && g.status === "accepted" && ["submitted","under_review"].includes(g.review_status))
      return stage("closing:guarantee_review:" + revision, "La documentación del garante está disponible",
        "Tu garante presentó sus documentos. Revisalos desde Mi VERLO para poder avanzar con el contrato.",
        "owner", "Revisar garantía")
    if (g && g.review_status === "changes_requested")
      return stage("closing:guarantee_corrections:" + revision, "Estamos esperando correcciones",
        "Solicitaste cambios en los documentos del garante. Cuando presente una nueva versión te avisaremos.",
        "guarantor", null)
    if (g && g.review_status === "rejected")
      return stage("closing:guarantee_rejected:" + revision, "La garantía fue rechazada",
        "La operación no puede avanzar con esta garantía. El inquilino debe resolver la documentación desde VERLO.",
        "tenant", null)
    if (allReady)
      return stage("closing:ready_to_generate:" + revision, "¡Todo listo para generar el contrato!",
        "Las condiciones y la garantía están completas. Ya podés generar el contrato digital para que ambas partes lo revisen.",
        "owner", "Generar contrato")
    if (!ownerDone)
      return stage("closing:owner_conditions_pending", "Completá las condiciones del alquiler",
        "Podés guardar tus datos y las condiciones ahora, aunque el garante todavía no haya terminado su parte.",
        "owner", "Completar condiciones", false)
    if (!g)
      return stage("closing:owner_waiting_invitation", "¡Tu parte está completa!",
        "Guardamos las condiciones del alquiler. El inquilino todavía debe invitar a su garante. Te avisaremos cuando haya documentación para revisar.",
        "tenant", null)
    if (guaranteeApproved && !s.tenantLegalComplete)
      return stage("closing:owner_waiting_tenant_legal:" + revision, "¡Tu parte está completa!",
        "La garantía está aprobada. Estamos esperando que el inquilino complete sus datos legales para generar el contrato.",
        "tenant", null)
    if (guaranteeApproved)
      return stage("closing:owner_ready_after_guarantee:" + revision, "La garantía fue aprobada",
        "Los documentos del garante están aprobados. Revisá que las condiciones estén completas para generar el contrato.",
        "owner", "Completar condiciones")
    return stage("closing:owner_waiting_guarantor:" + revision, "¡Tu parte está completa!",
      "Guardamos las condiciones del alquiler. Estamos esperando que el garante invitado complete sus documentos. Te avisaremos cuando estén disponibles.",
      "guarantor", null)
  }

  // Tenant: a personal guarantee is the next step regardless of owner's progress.
  if (!g)
    return stage(ownerDone ? "closing:tenant_owner_ready_invite" : "closing:tenant_invite",
      ownerDone ? "El propietario ya completó su parte" : "Invitá a tu garante",
      ownerDone
        ? "Las condiciones del alquiler están guardadas. Ahora necesitás invitar a tu garante para avanzar."
        : "Cuando invites a tu garante, podrá presentar su documentación mientras el propietario completa las condiciones.",
      "tenant", "Invitar garante", ownerDone)
  if (g.review_status === "rejected" || g.review_status === "changes_requested")
    return stage("closing:tenant_guarantee_update:" + revision, "Hay una novedad sobre tu garantía",
      "El propietario pidió una corrección o rechazó la documentación. Revisá el estado desde Mi VERLO.",
      "tenant", "Ver garantía")
  if (guaranteeApproved) {
    if (!s.tenantLegalComplete)
      return stage("closing:tenant_legal_pending_after_guarantee:" + revision,
        "¡Tu garantía está aprobada! Completá tus datos legales",
        "Todavía tenés que completar tu domicilio y estado civil en la sección Tus datos legales de este cierre. El contrato no puede generarse hasta que lo hagas. Después te avisaremos cuando esté listo para revisar.",
        "tenant", "Completar mis datos")
    return stage(ownerDone ? "closing:tenant_guarantee_approved_ready:" + revision :
      "closing:tenant_guarantee_approved_waiting_owner:" + revision,
      "¡Tu garantía está aprobada!",
      ownerDone
        ? "Tus datos legales ya están completos. Ahora esperamos la preparación del contrato y te avisaremos cuando esté listo para revisar."
        : "Tus datos legales ya están completos. Ahora esperamos que el propietario complete las condiciones del alquiler.",
      "owner", null)
  }
  if (g.status !== "accepted")
    return stage("closing:tenant_waiting_guarantor_accept:" + revision, "Invitación registrada",
      "Invitaste a tu garante. Estamos esperando que acepte y presente su documentación. Te avisaremos cuando haya novedades.",
      "guarantor", null)
  if (["submitted","under_review"].includes(g.review_status))
    return stage("closing:tenant_waiting_guarantor_review:" + revision, "Documentación presentada",
      "Tu garante ya presentó sus documentos. Ahora el propietario debe revisarlos.",
      "owner", null)
  return stage("closing:tenant_waiting_guarantor_docs:" + revision, "Tu garante aceptó la invitación",
    "El garante ya participa en la operación. Estamos esperando que cargue los documentos correspondientes.",
    "guarantor", null)
}

export function economicTermsComplete(input: unknown): boolean {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false
  const d = input as Record<string, unknown>
  const required = ["monthly_price","deposit","start_date","end_date","adjustment_method"]
  if (required.some(k => typeof d[k] !== "string" || !String(d[k]).trim())) return false
  const monthly = Number(String(d.monthly_price).replace(/\./g, "").replace(",", "."))
  const deposit = Number(String(d.deposit).replace(/\./g, "").replace(",", "."))
  const start = Date.parse(String(d.start_date))
  const end = Date.parse(String(d.end_date))
  return Number.isFinite(monthly) && monthly > 0 &&
    Number.isFinite(deposit) && deposit >= 0 &&
    Number.isFinite(start) && Number.isFinite(end) && end > start
}

export function ownerLegalTermsComplete(terms: Record<string, unknown>): boolean {
  const all = [
    "owner_civil_status","owner_legal_address","owner_city","owner_province",
    "property_street","property_number","property_city","property_province",
    "signing_city","signing_province","furnishing_status",
  ]
  if (all.some(k => !String(terms[k] || "").trim())) return false
  if (!terms.owner_dni && !terms.owner_tax_id) return false
  if (["furnished","partially_furnished"].includes(String(terms.furnishing_status)) &&
      !String(terms.furnishing_inventory || "").trim()) return false
  return true
}

export function tenantLegalTermsComplete(terms: Record<string, unknown>): boolean {
  return ["tenant_dni","tenant_civil_status","tenant_legal_address","tenant_city",
    "tenant_province"].every(k => Boolean(String(terms[k] || "").trim()))
}
