import type { SupabaseClient } from "@supabase/supabase-js"
type Row = Record<string, unknown>

/** Pure read-only Supabase mock. Models the chained filters used by the real
 * production preflight, including the linked approved payment and partner policy. */
export function mockSigningDb(rowsByTable: Record<string, Row[]>, failTable?: string): SupabaseClient {
  return {
    from(table: string) {
      let rows = (rowsByTable[table] || []).slice()
      const result = (n: number) => Promise.resolve({
        data: rows.slice(0,n),
        error: table === failTable ? {code:"SIMULATED_UNAVAILABLE"} : null,
      })
      const query = {
        select(_cols: string) { return query },
        eq(field: string,value: unknown) {
          rows=rows.filter(row=>row[field]===value);return query
        },
        neq(field: string,value: unknown) {
          rows=rows.filter(row=>row[field]!==value);return query
        },
        in(field: string, values: unknown[]) {
          rows=rows.filter(row=>values.includes(row[field]));return query
        },
        or(expr: string) {
          const conditions=expr.split(",").map(raw=>{
            const marker=".eq.",i=raw.indexOf(marker)
            return i<0?null:{key:raw.slice(0,i),value:raw.slice(i+marker.length)}
          }).filter((x): x is {key:string,value:string} => x!==null)
          rows=rows.filter(row=>conditions.some(c=>row[c.key]===c.value))
          return query
        },
        order(field: string, options: {ascending:boolean}) {
          rows.sort((a,b)=>options.ascending
            ? String(a[field]).localeCompare(String(b[field]))
            : String(b[field]).localeCompare(String(a[field])))
          return query
        },
        limit(n: number) { return result(n) },
        maybeSingle() {return result(1).then(x=>({...x,data:x.data[0]||null}))},
      }
      return query
    },
  } as unknown as SupabaseClient
}
