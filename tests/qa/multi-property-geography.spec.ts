import { test, expect } from "@playwright/test"
import { evaluateTemporaryMatch } from "../../lib/temporarios/matching"
import { sortSpanish } from "../../lib/georef/spanish-sort"
import { readFileSync } from "node:fs"
const src=(p:string)=>readFileSync(p,"utf8")
test("multi-type OR including PH, incompatible type and legacy fallbacks",()=>{
 const d={localityKeys:["ar:06:olivos"],propertyType:"departamento" as const,propertyTypes:["departamento","ph"] as ("departamento"|"ph")[],checkIn:"2026-12-12",checkOut:"2026-12-16",maxTotalBudgetArs:800000}
 const p={localityKey:"ar:06:olivos",propertyType:"departamento" as "departamento"|"ph"|"casa",nightlyPriceArs:100000,availabilityStart:"2026-12-01",availabilityEnd:"2027-01-01",status:"published" as const}
 expect(evaluateTemporaryMatch(d,p).compatible).toBe(true)
 expect(evaluateTemporaryMatch(d,{...p,propertyType:"ph"}).compatible).toBe(true)
 expect(evaluateTemporaryMatch(d,{...p,propertyType:"casa"})).toEqual({compatible:false,reason:"different_property_type"})
 expect(evaluateTemporaryMatch({...d,propertyTypes:undefined},{...p,propertyType:"ph"}).compatible).toBe(false)
 expect(evaluateTemporaryMatch(d,{...p,propertyType:"ph",nightlyPriceArs:300000}).compatible).toBe(false)
})
test("Spanish sorting preserves stable georef IDs",()=>{
 const a=[{id:"3",name:"Ñandú"},{id:"1",name:"Almagro"},{id:"2",name:"Núñez"},{id:"4",name:"Belgrano"}]
 expect(sortSpanish(a,x=>x.name).map(x=>x.id)).toEqual(["1","4","2","3"])
 expect(a[0].id).toBe("3")
})
test("traditional engine checks both lead directions and uses current lead_intake",()=>{
 const c=src("app/api/lead-intake/route.ts")
 expect(c).toContain("tenantTypes.some")
 expect(c).toContain("tenantLead.desired_property_types")
 expect(c).toContain("lead.desired_property_types")
 expect(src("app/permanentes/page.tsx")).toContain('name="desired_property_types"')
})
test("temporarios preview and commit share multi-type matching",()=>{
 for(const p of ["app/api/temporarios/matches/preview/route.ts","app/api/temporarios/matches/commit/route.ts"]){
  expect(src(p)).toContain("property_types")
  expect(src(p)).toContain("evaluateTemporaryMatch")
 }
 expect(src("app/api/temporarios/demands/route.ts")).toContain("property_types: propertyTypes")
 expect(src("app/temporarios/publicar/TemporaryOwnerDraft.tsx")).toContain('value="ph"')
})
test("CABA has direct barrio selector and options sorted in all UIs",()=>{
 expect(src("components/ArgentinaLocationSelector.tsx")).toContain('provinceId !== "02"')
 for(const p of ["app/buscar/page.tsx","app/propietario/publicar-v2/page.tsx"]){
  expect(src(p)).toContain('draft.province_id !== "02"')
  expect(src(p)).toContain("sortGeorefNames")
 }
})
