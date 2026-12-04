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
  ownerEconomicComplete:false, guarantor:null,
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
    ownerLegalComplete:false,ownerEconomicComplete:false,guarantor:approved})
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
