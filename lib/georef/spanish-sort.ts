/** Presentation-only sorting. Georef IDs are never changed. */
const collator = new Intl.Collator("es-AR",{sensitivity:"base",numeric:true})
export function sortSpanish<T>(items:readonly T[], label:(value:T)=>string):T[] {
 return [...items].sort((a,b)=>collator.compare(label(a),label(b)))
}
export const sortGeorefNames = <T extends {name:string}>(items:readonly T[]) => sortSpanish(items,x=>x.name)
export const sortGeorefApi = <T extends {nombre:string}>(items:readonly T[]) => sortSpanish(items,x=>x.nombre)
