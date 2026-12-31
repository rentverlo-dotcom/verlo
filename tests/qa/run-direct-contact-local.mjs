// PGlite runs an ephemeral real PostgreSQL engine in WASM, without credentials,
// network calls, or any connection to production or QA.
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
const pkg = process.env.PGLITE_MODULE_PATH
if (!pkg) throw new Error("Set PGLITE_MODULE_PATH to the installed PGlite dist/index.js")
const { PGlite } = await import(pathToFileURL(pkg))
const db=new PGlite()
try{
 await db.exec(readFileSync("tests/qa/direct-contact-local-schema.sql","utf8"))
 await db.exec(readFileSync("supabase/migrations/20261231120000_direct_contact.sql","utf8"))
 await db.exec(readFileSync("supabase/migrations/20261231123000_direct_contact_eligibility.sql","utf8"))
 await db.exec(readFileSync("supabase/migrations/20261231133000_direct_contact_demand_and_followup.sql","utf8"))
 await db.exec(readFileSync("tests/qa/direct-contact-local-fixtures.sql","utf8"))
 const {rows} = await db.query("select count(*)::integer as leads from public.lead_intake")
 if(rows[0].leads!==0)throw new Error("Local fixture did not roll back")
 console.log("PASS: outsider denied, both consents, tenant identity, both WhatsApp links, idempotent contract, exact guarantee, telemetry, private RPC and rollback")
}finally{await db.close()}
