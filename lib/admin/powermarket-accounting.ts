import type { Row } from "./commercial-funnel"

/** Merge only recorded traditional payments. A certificate attachment isn't policy emission. */
export function mergeTraditionalPayments(legacy:Row[], finance:Row[]):Row[]{
  const rows=new Map<string,Row>()
  for(const r of legacy)rows.set(String(r.lead_contract_id||r.id),r)
  for(const r of finance){
    const key=String(r.lead_contract_id||r.id),old=rows.get(key)
    rows.set(key,{...r,issued_at:old?.issued_at??r.issued_at})
  }
  return [...rows.values()]
}
