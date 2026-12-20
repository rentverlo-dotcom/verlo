import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
const requestSource=readFileSync('app/api/auth/request-registered-access/route.ts','utf8');
const helperSource=readFileSync('lib/auth/access-email.ts','utf8');
const helperJs=stripTypeScriptTypes(helperSource.replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*/gm,'').replace(/export /g,'')).concat('\n;({requestAccessEmail,recordAccessLookupFailure})');
const helpers=vm.runInNewContext(helperJs,{randomUUID,console});
const completeSource=readFileSync('app/api/auth/complete-lead-profile/route.ts','utf8');
function load(src,createClient){
  const js=stripTypeScriptTypes(src.replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*/gm,'').replace(/export /g,'')).concat('\n;POST');
  return vm.runInNewContext(js,{createClient,NextResponse:{json:(body,opts={})=>({body,status:opts.status||200})},process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://qa.invalid',SUPABASE_SERVICE_ROLE_KEY:'mock-service',NEXT_PUBLIC_SUPABASE_ANON_KEY:'mock-anon'}},console,...helpers});
}
const lead=(role,email='exact@example.com')=>({id:role,role,email,full_name:'QA',intent:role+'-intent'});
async function access(email,leads,authError=null,patch={}){
  const calls=[],attempts=[];
  let q={select(){return this},ilike(col,pat){calls.push({pat});return this},order(){return this},limit(){return Promise.resolve({data:leads,error:patch.lookupError||null})}};
  const post=load(requestSource,()=>({from:(table)=>table==='lead_intake'?q:{upsert:async v=>{attempts.push(v);return {error:patch.auditError||null}}},auth:{signInWithOtp:async arg=>{calls.push(arg);if(patch.throwProvider)throw Error('network');return {error:authError}}}}));
  const response=await post({json:async()=>({email,role:'admin',source:'operator'})});
  return {response,calls,attempts};
}
for (const role of ['owner','tenant','both']) {
 const r=await access(' EXACT@example.com ',[lead(role)]);
 assert.equal(r.response.status,200);assert.equal(r.calls[1].options.shouldCreateUser,true);assert.equal(r.calls[1].options.data.role,role);
 assert.equal(r.attempts[0].status,'requested');assert.equal(r.attempts[1].status,'accepted');assert.equal(r.attempts[0].id,r.attempts[1].id);
}
const old=await access('guarantor@example.com',[]);assert.equal(old.calls[1].options.shouldCreateUser,true);assert.equal(old.response.status,200);assert.equal(old.calls[1].options.data,undefined);
const unknown=await access('unknown@example.com',[]);assert.equal(unknown.calls[1].options.shouldCreateUser,true);assert.equal(unknown.calls[1].options.data,undefined);assert.equal(JSON.stringify(unknown.response.body),JSON.stringify(old.response.body));
for(const privateEmail of ['juanoddone29@gmail.com','juanmanueloddone74@gmail.com','aedevincenzi@gmail.com','mpagoto@pmb.com.ar']){
 const r=await access(privateEmail,[]);assert.equal(r.calls[1].options.shouldCreateUser,false);assert.equal(r.response.status,200);
}
const rejected=await access('unknown@example.com',[],{code:'otp_disabled',status:422});assert.equal(rejected.response.status,502);assert.equal(rejected.response.body.ok,false);assert.equal(rejected.attempts[1].status,'rejected');assert.equal(rejected.attempts[1].error_code,'otp_disabled');
const wildcard=await access('a_b@example.com',[lead('owner','axb@example.com')]);assert.equal(wildcard.calls[0].pat,'a\\_b@example.com');assert.equal(wildcard.calls[1].options.data,undefined);
const invalid=await access('x',[]);assert.equal(invalid.response.status,400);assert.equal(invalid.calls.length,0);
const limited=await access('exact@example.com',[lead('owner')],{status:429});assert.equal(limited.response.status,429);assert.equal(limited.attempts[1].status,'rate_limited');
const limitedNew=await access('unknown@example.com',[],{status:429});assert.equal(limitedNew.response.status,429);assert.equal(limitedNew.response.body.ok,false);
const smtp=await access('unknown@example.com',[],{code:'unexpected_failure',status:500});assert.equal(smtp.response.status,502);assert.equal(smtp.attempts[1].status,'rejected');
const network=await access('unknown@example.com',[],null,{throwProvider:true});assert.equal(network.response.status,502);assert.equal(network.attempts[1].error_code,'request_exception');
const failedLookup=await access('unknown@example.com',[],null,{lookupError:{message:'offline'}});assert.equal(failedLookup.response.status,503);assert.equal(failedLookup.attempts[0].error_code,'lead_lookup_failed');
const noAudit=await access('unknown@example.com',[],null,{auditError:{message:'offline'}});assert.equal(noAudit.response.status,200);
async function complete(user,rows,linked=null){
 let upserted=[];
 const post=load(completeSource,(_url,key)=>key==='mock-anon'?{auth:{getUser:async()=>({data:{user},error:null})}}:{
   from(table){let filter;
    return {select(){return this},ilike(){return this},order(){return Promise.resolve({data:rows,error:null})},eq(k,v){filter=k;return this},maybeSingle(){return Promise.resolve({data:filter==='lead_id'?linked:null,error:null})},upsert(payload){upserted.push(payload);return Promise.resolve({error:null})}};
   }
 });
 const result=await post({headers:{get:()=> 'Bearer test'}});
 return {result,upserted};
}
const user={id:'auth-1',email:'exact@example.com',email_confirmed_at:'2026-12-16',user_metadata:{lead_id:'removed'}};
for(const role of ['owner','tenant']) {const r=await complete(user,[lead(role)]);assert.equal(r.result.status,200);assert.equal(r.upserted[0].lead_id,role);assert.equal(r.upserted[0].email,user.email);}
const malicious={...user,user_metadata:{lead_id:'other-id'}};
const safe=await complete(malicious,[{id:'other-id',email:'other@example.com'},lead('tenant')]);assert.equal(safe.upserted[0].lead_id,'tenant');
const unverified=await complete({...user,email_confirmed_at:null},[lead('owner')]);assert.equal(unverified.result.status,403);assert.equal(unverified.upserted.length,0);
const conflict=await complete(user,[lead('owner')],{user_id:'someone-else'});assert.equal(conflict.result.status,409);assert.equal(conflict.upserted.length,0);
const none=await complete(user,[]);assert.equal(none.result.status,404);assert.equal(none.upserted.length,0);
const controlSource=readFileSync('app/api/control/accesos/route.ts','utf8');
const guard=(user)=>Boolean(user?.email_confirmed_at&&['juanoddone29@gmail.com','juanmanueloddone74@gmail.com','aedevincenzi@gmail.com'].includes(user.email));
const controlJs=stripTypeScriptTypes(controlSource.replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*/gm,'').replace(/export /g,'')).concat('\n;GET');
async function control(user,token='Bearer token'){
 let rpc=0;
 const get=vm.runInNewContext(controlJs,{canAccessCommercial:guard,createClient:(_url,key)=>key==='anon'?{auth:{getUser:async()=>({data:{user},error:null})}}:{rpc:async()=>{++rpc;return {data:[],error:null}}},NextResponse:{json:(body,opts={})=>({body,status:opts.status||200})},process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://qa.invalid',SUPABASE_SERVICE_ROLE_KEY:'service',NEXT_PUBLIC_SUPABASE_ANON_KEY:'anon'}}});
 const result=await get({headers:{get:()=>token}});
 return {result,rpc};
}
for(const email of ['juanoddone29@gmail.com','aedevincenzi@gmail.com']){
 const z=await control({email,email_confirmed_at:'2026-12-20'});assert.equal(z.result.status,200);assert.equal(z.rpc,1);
}
for(const u of [{email:'mpagoto@pmb.com.ar',email_confirmed_at:'2026-12-20'},{email:'customer@example.com',email_confirmed_at:'2026-12-20'},{email:'juanoddone29@gmail.com',email_confirmed_at:null},{email:'juanoddone29@gmail.com',email_confirmed_at:'2026-12-20',is_anonymous:true}]){
 const z=await control(u);assert.equal(z.result.status,403);assert.equal(z.rpc,0);
}
const noToken=await control(null,'');assert.equal(noToken.result.status,401);assert.equal(noToken.rpc,0);
console.log('PASS: login and profile regression: onboarding, existing identities, reserved emails, no silent failure, rate limit, provider errors, private audit, stale metadata and identity isolation.');

