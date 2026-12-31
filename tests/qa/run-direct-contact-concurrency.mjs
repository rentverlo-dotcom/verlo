// Real PostgreSQL, two sessions, isolated machine-local cluster. No Supabase.
import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const pkg=process.env.EMBEDDED_POSTGRES_MODULE_PATH
if(!pkg) throw new Error('Set EMBEDDED_POSTGRES_MODULE_PATH to the local embedded-postgres entrypoint')
const {default:EmbeddedPostgres}=await import(pathToFileURL(pkg))
const cluster=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'verlo-local-pg-')),user:'postgres',password:randomUUID(),port:55441,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-k',''],onLog:console.log,onError:console.error})
const clients=[]
try{
 await cluster.initialise();await cluster.start()
 const a=cluster.getPgClient(),b=cluster.getPgClient();clients.push(a,b);await Promise.all([a.connect(),b.connect()]);
 for(const file of ['tests/qa/direct-contact-local-schema.sql','supabase/migrations/20261231120000_direct_contact.sql','supabase/migrations/20261231123000_direct_contact_eligibility.sql','supabase/migrations/20261231133000_direct_contact_demand_and_followup.sql','tests/qa/direct-contact-local-fixtures.sql'])await a.query(readFileSync(file,'utf8'))
 const [t,o,tl,ol,m]=Array.from({length:5},()=>randomUUID())
 await a.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now()),($3,$4,now())',[t,`${t}@example.com`,o,`${o}@example.com`])
 await a.query(`insert into lead_intake(id,full_name,email,phone,role,intent,accepted_guarantee_types) values($1,'QA T',$2,'1100000001','tenant','tenant_search',null),($3,'QA O',$4,'1100000002','owner','owner_new_listing',array['any'])`,[tl,`${t}@example.com`,ol,`${o}@example.com`])
 await a.query('insert into lead_matches(id,tenant_lead_id,owner_lead_id) values($1,$2,$3)',[m,tl,ol])
 await a.query("insert into signatura_tenant_identity_bindings values($1,'verified',now(),'mock-doc','mock-signature')",[t])
 for(const u of [t,o])await a.query("select verlo_direct_contact($1,$2,'consent')",[m,u])
 const start=(db,user)=>db.query("select verlo_direct_contact($1,$2,'start',$3,$4,'personal') as result",[m,user,randomUUID(),randomUUID()])
 await a.query('begin')
 const first=(await start(a,t)).rows[0].result
 assert.equal(first.new_start,true)
 let done=false
 const pending=start(b,o).then(r=>{done=true;return r.rows[0].result})
 await new Promise(resolve=>setTimeout(resolve,120));assert.equal(done,false,'second session must wait for match lock')
 await a.query('commit')
 const second=await pending
 assert.equal(second.new_start,false);assert.equal(first.contract_id,second.contract_id);assert.notEqual(first.closing_token,second.closing_token)
 assert.equal((await a.query('select count(*)::int n from lead_contracts where lead_match_id=$1',[m])).rows[0].n,1)
 assert.equal((await a.query('select count(*)::int n from lead_contract_access_tokens where contract_id=$1',[first.contract_id])).rows[0].n,2)
 console.log('PASS: concurrent real PostgreSQL sessions serialized, one contract, two role-specific tokens; all local SQL fixtures passed')
}finally{await Promise.allSettled(clients.map(c=>c.end()));await cluster.stop().catch(()=>{})}
