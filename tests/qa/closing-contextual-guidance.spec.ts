import {test, expect} from "@playwright/test"
import {readFileSync} from "node:fs"
import {
  resolveClosingGuidance, economicTermsComplete,
  type ClosingGuidanceInput,
} from "../../lib/contracts/closing-guidance"

const base: ClosingGuidanceInput = {
  role:"owner", contractStatus:"draft", generated:false,
  viewerAgreed:false, otherAgreed:false,
  ownerLegalComplete:false, tenantLegalComplete:false,
  ownerEconomicComplete:false, caucion:null, guarantor:null,
}
const salary = {
  status:"accepted", review_status:"submitted",
  document_revision:2, approved_revision:null, full_name:"Garante de prueba",
}
const approved = {...salary,review_status:"approved",approved_revision:2}

test("owner and guarantor may complete their work in either order", () => {
  const waitingForInvitation=resolveClosingGuidance({
    ...base,ownerLegalComplete:true,ownerEconomicComplete:true,
  })
  expect(waitingForInvitation.key).toBe("closing:owner_waiting_invitation")
  expect(waitingForInvitation.action).toBeNull()
  expect(waitingForInvitation.actor).toBe("tenant")

  const reviewFirst=resolveClosingGuidance({...base,guarantor:salary})
  expect(reviewFirst.action).toBe("Revisar garantía")
  expect(reviewFirst.actor).toBe("owner")

  const reviewAfterConditions=resolveClosingGuidance({...base,
    ownerLegalComplete:true, ownerEconomicComplete:true, guarantor:salary})
  expect(reviewAfterConditions.action).toBe("Revisar garantía")

  const waitingForOwner=resolveClosingGuidance({...base,role:"tenant",
    tenantLegalComplete:true,ownerLegalComplete:false,ownerEconomicComplete:false,guarantor:approved})
  expect(waitingForOwner.actor).toBe("owner")
  expect(waitingForOwner.message).toContain("propietario complete")

  const ready=resolveClosingGuidance({...base,
    ownerLegalComplete:true,ownerEconomicComplete:true,
    tenantLegalComplete:true,guarantor:approved})
  expect(ready.key).toBe("closing:ready_to_generate:2")
  expect(ready.actor).toBe("owner")
  expect(ready.action).toBe("Generar contrato")
})

test("pending work is informative, never a fake completion milestone", () => {
  expect(resolveClosingGuidance(base).showPopup).toBe(false)
  expect(resolveClosingGuidance({...base,role:"tenant"}).showPopup).toBe(false)
  expect(resolveClosingGuidance({...base,role:"tenant",guarantor:salary}).actor).toBe("owner")
  expect(resolveClosingGuidance({...base,role:"tenant",guarantor:approved,
    ownerLegalComplete:true,ownerEconomicComplete:true}).title).toContain("aprobada")
})

test("document revisions and contractual revisions have unique milestone keys", () => {
  const a=resolveClosingGuidance({...base,guarantor:salary})
  const b=resolveClosingGuidance({...base,guarantor:{...salary,document_revision:3}})
  expect(a.key).not.toBe(b.key)
  const generated=resolveClosingGuidance({...base,generated:true,contractStatus:"generated"})
  expect(generated.key).toBe("closing:contract_ready")
})

test("economic readiness requires a complete valid draft, not an autosave", () => {
  const draft={monthly_price:"700.000",deposit:"700000",
    start_date:"2027-01-01",end_date:"2028-01-01",adjustment_method:"IPC"}
  expect(economicTermsComplete(draft)).toBe(true)
  expect(economicTermsComplete({...draft,adjustment_method:""})).toBe(false)
  expect(economicTermsComplete({...draft,end_date:"2026-12-01"})).toBe(false)
  const route=readFileSync("app/api/closing-guidance/route.ts","utf8")
  expect(route).toContain("owner_economic_finalized_at")
  expect(route).toContain("closing_guidance_receipts")
  expect(route).toContain('access.lead_id !== (access.role === "owner"')
  expect(route).toContain("ctx.guidance.key !== key")
})

test("guidance cannot generate contract or send its own alerts", () => {
  const route=readFileSync("app/api/closing-guidance/route.ts","utf8")
  const client=readFileSync("components/closing/ClosingNextStep.tsx","utf8")
  expect(route).not.toContain("notifyLeadOnce")
  expect(route).not.toContain("enqueueVerloEmail")
  expect(route).not.toContain("closing-generate")
  expect(client).toContain('ENTENDIDO')
  expect(client).toContain("setAcknowledged(true)")
  expect(client).toContain("viewerRole")
  const economic=readFileSync("app/api/closing-economic-draft/route.ts","utf8")
  expect(economic).toContain("finalize")
  expect(economic).toContain("owner_economic_finalized_at")
})

test("approved guarantee: next action follows current completion state regardless of task order", () => {
  for (const ownerDone of [false,true]) {
    for (const tenantDone of [false,true]) {
      const state={...base,guarantor:approved,
        ownerLegalComplete:ownerDone,ownerEconomicComplete:ownerDone,
        tenantLegalComplete:tenantDone}
      const tenant=resolveClosingGuidance({...state,role:"tenant"})
      const owner=resolveClosingGuidance({...state,role:"owner"})
      if (!tenantDone) {
        expect(tenant.actor).toBe("tenant")
        expect(tenant.action).toBe("Completar mis datos")
        expect(tenant.message).toContain("domicilio y estado civil")
      } else {
        expect(tenant.action).toBeNull()
        expect(tenant.message).toContain("Tus datos legales ya están completos")
      }
      if (ownerDone && tenantDone) {
        expect(owner.action).toBe("Generar contrato")
      } else if (!ownerDone) {
        expect(owner.action).toBe("Completar condiciones")
      } else {
        expect(owner.actor).toBe("tenant")
        expect(owner.action).toBeNull()
      }
    }
  }
})

test("generated, awaiting other signature and agreed contract supersede earlier tasks", () => {
  for (const role of ["tenant","owner"] as const) {
    const generated=resolveClosingGuidance({...base,role,guarantor:approved,
      generated:true,contractStatus:"generated"})
    expect(generated.action).toBe("Revisar contrato")
    expect(generated.message).not.toContain("domicilio y estado civil")
    const accepted=resolveClosingGuidance({...base,role,guarantor:approved,
      generated:true,contractStatus:"generated",viewerAgreed:true})
    expect(accepted.action).toBeNull()
    expect(accepted.actor).toBe(role==="owner"?"tenant":"owner")
    const agreed=resolveClosingGuidance({...base,role,contractStatus:"agreed"})
    expect(agreed.action).toBeNull()
  }
})

test("tenant next-step button opens the existing legal form", () => {
  const closing=readFileSync("app/cierre/[token]/page.tsx","utf8")
  expect(closing).toContain('action === "Completar mis datos"')
  expect(closing).toContain("openLegalForm()")
  const client=readFileSync("components/closing/ClosingNextStep.tsx","utf8")
  expect(client).toContain("onClick={() => onAction(guidance.action!)}")
})

test("finalizing owner conditions keeps next action beside the form and no duplicate main CTA", () => {
 const page=readFileSync("app/cierre/[token]/page.tsx","utf8")
 const next=readFileSync("components/closing/ClosingNextStep.tsx","utf8")
 expect(page).toContain('id="owner-contract-next-action"')
 expect(page).toContain('ownerNextStep.action === "Generar contrato"')
 expect(page).toContain('hideAction={isOwner && showContractForm}')
 expect(next).toContain("!hideAction")
 expect(page).not.toContain("VERLO te avisará cuando corresponda continuar.")
 expect(page).not.toContain('className="primary-button closing-main-cta"')
 expect(page).toContain("await load(false)")
 expect(page).toContain('document.getElementById("owner-contract-next-action")?.scrollIntoView')
})

test("tenant's review contract action has a visible document target before other long cards", () => {
  const page=readFileSync("app/cierre/[token]/page.tsx","utf8")
  expect(page).toContain('tenant-contract-priority')
  expect(page).toContain('className="closing-next-step"')
  expect(page).toContain('.tenant-contract-priority > #closing-contract')
  expect(page).toContain('id="closing-contract"')
  expect(page).toContain('target.scrollIntoView({behavior:"smooth",block:"start"})')
  expect(page).toContain('void load(false).then(')
})

test("all caucion applicants bypass personal guarantor and follow PowerMarket steps", () => {
  const caucion = {status:"prequalified"}
  const ownerPending=resolveClosingGuidance({...base,caucion})
  expect(ownerPending.action).toBe("Completar condiciones")
  expect(ownerPending.message).not.toContain("invitar a")

  const ownerWaiting=resolveClosingGuidance({...base,caucion,
    ownerLegalComplete:true,ownerEconomicComplete:true})
  expect(ownerWaiting.key).toBe("closing:caucion:owner_waiting_tenant_legal")
  expect(ownerWaiting.actor).toBe("tenant")
  expect(ownerWaiting.message).not.toContain("garante personal")

  const ready=resolveClosingGuidance({...base,caucion,
    ownerLegalComplete:true,ownerEconomicComplete:true,tenantLegalComplete:true})
  expect(ready.action).toBe("Generar contrato")
  expect(ready.message).toContain("PowerMarket")

  const tenant=resolveClosingGuidance({...base,role:"tenant",caucion,
    ownerLegalComplete:true,ownerEconomicComplete:true,tenantLegalComplete:false})
  expect(tenant.action).toBe("Completar mis datos")
  expect(tenant.action).not.toBe("Invitar garante")

  const tenantReady=resolveClosingGuidance({...base,role:"tenant",caucion,
    ownerLegalComplete:true,ownerEconomicComplete:true,tenantLegalComplete:true})
  expect(tenantReady.action).toBeNull()
  expect(tenantReady.message).toContain("PowerMarket")
})

test("non-prequalified caucion never unlocks contract, generated contract keeps its stage", () => {
  const pending=resolveClosingGuidance({...base,caucion:{status:"under_review"},
    ownerLegalComplete:true,ownerEconomicComplete:true,tenantLegalComplete:true})
  expect(pending.action).toBeNull()
  const generated=resolveClosingGuidance({...base,caucion:{status:"prequalified"},
    generated:true,contractStatus:"generated"})
  expect(generated.action).toBeNull()
  expect(generated.title).toContain("Esperando aprobación")
  const guarantor=resolveClosingGuidance({...base,caucion:null,guarantor:approved,
    ownerLegalComplete:true,ownerEconomicComplete:true,tenantLegalComplete:true})
  expect(guarantor.action).toBe("Generar contrato")
})

test("notification and invitation endpoints use real insurance selection", () => {
  const draft=readFileSync("app/api/closing-economic-draft/route.ts","utf8")
  const guidance=readFileSync("app/api/closing-guidance/route.ts","utf8")
  const page=readFileSync("app/cierre/[token]/page.tsx","utf8")
  const invite=readFileSync("app/api/closing-guarantor-invite/route.ts","utf8")
  expect(draft).toContain("readContractCaucion(db,contract.id,contract.tenant_lead_id")
  expect(draft).toContain("hasCaucion")
  expect(draft).toContain("owner_conditions_completed:tenant:")
  expect(guidance).toContain("readContractCaucion(db,contract.id,contract.tenant_lead_id")
  expect(readFileSync("lib/direct-contact/contract-caucion.ts","utf8")).toContain('from("caucion_applications")')
  expect(page).toContain("!data.caucion")
  expect(invite).toContain("if(record.hasCaucion)")
})

test("caucion contract acceptance and partner approval are independent in every order", () => {
  for (const role of ["tenant","owner"] as const) {
    for (const viewerAgreed of [false,true]) {
      for (const otherAgreed of [false,true]) {
        for (const approvedByPartner of [false,true]) {
          const state=resolveClosingGuidance({...base, role, generated:true,
            contractStatus:viewerAgreed&&otherAgreed?"agreed":"generated",
            viewerAgreed,otherAgreed,
            caucion:{status:"prequalified",operationApproved:approvedByPartner}})
          expect(state.showPopup).toBe(false)
          if(viewerAgreed&&otherAgreed){
            expect(state.key).toBe(approvedByPartner
              ?"closing:caucion:accepted_partner_approved"
              :"closing:caucion:accepted_waiting_partner")
            expect(state.action).toBeNull()
          } else if(viewerAgreed){
            if (approvedByPartner) {
              expect(state.title).toContain("aceptación")
              expect(state.message).toContain("otra parte")
            } else {
              expect(state.title).toContain("Esperando aprobación")
              expect(state.action).toBeNull()
            }
          } else {
            expect(state.action).toBe(approvedByPartner ? "Revisar contrato" : null)
            expect(state.message).toContain(approvedByPartner ? "aprobada" : "PowerMarket")
          }
        }
      }
    }
  }
})
test("caucion progress and notifications honor actual state and do not claim premature signature",()=>{
 const page=readFileSync("app/cierre/[token]/page.tsx","utf8")
 const guidance=readFileSync("app/api/closing-guidance/route.ts","utf8")
 const client=readFileSync("components/closing/ClosingNextStep.tsx","utf8")
 const acceptance=readFileSync("app/api/closing-agree/route.ts","utf8")
 const approval=readFileSync("app/api/powermarket/approve-operation/route.ts","utf8")
 const emails=readFileSync("lib/notifications/verlo-email-templates.ts","utf8")
 expect(guidance).toContain("getPowerMarketOperationApproval")
 expect(guidance).toContain("partnerApproved: caucionApproval?.allowed === true")
 expect(client).toContain("progress.tenantAccepted")
 expect(client).toContain("progress.ownerAccepted")
 expect(client).toContain("progress.partnerApproved")
 expect(client).toContain("setInterval")
 expect(page).toContain("CONSULTAR ESTADO EN MI VERLO")
 expect(acceptance).toContain("contract_accepted_waiting_caucion")
 expect(acceptance).toContain("caucionWaiting")
 expect(approval).toContain("tenantAgreed && ownerAgreed")
 expect(approval).toContain('url: "/mi-verlo"')
 expect(emails).toContain("contract_accepted_waiting_caucion")
})

test("closing auto-updates paid acceptance and archived signing without manual refresh",()=>{
 const page=readFileSync("app/cierre/[token]/page.tsx","utf8")
 const api=readFileSync("app/api/closing-view/route.ts","utf8")
 const signing=readFileSync("components/signatura/MySignaturaContractSigning.tsx","utf8")
 expect(page).toContain('window.setInterval(()=>{void check()},10000)')
 expect(page).toContain('window.addEventListener("focus",onVisible)')
 expect(page).toContain('data.signing_completed ? <section')
 expect(page).toContain('VER CONTRATO FIRMADO EN MI VERLO')
 expect(page).toContain('background: #f2a8a9;')
 expect(api).toContain('signing_completed: signingCompleted')
 expect(api).toContain('rental_active: signingCompleted')
 expect(api).toContain('Boolean(signing.archived_pdf_key)')
 expect(api).toContain('Boolean(rental.activated_at)')
 expect(signing).toContain('["ready","pending","blocked"].includes(item.status)')
 expect(signing).toContain("cerrá esa pestaña y volvé a Mi VERLO")
})
