import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const requestSource=readFileSync('app/api/auth/request-registered-access/route.ts','utf8');
const completeSource=readFileSync('app/api/auth/complete-lead-profile/route.ts','utf8');
function load(src,createClient){
  const js=stripTypeScriptTypes(src.replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*/gm,'').replace(/export /g,'')).concat('\n;POST');
  return vm.runInNewContext(js,{createClient,NextResponse:{json:(body,opts={})=>({body,status:opts.status||200})},process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://qa.invalid',SUPABASE_SERVICE_ROLE_KEY:'mock-service',NEXT_PUBLIC_SUPABASE_ANON_KEY:'mock-anon'}},console});
}
const lead=(role,email='exact@example.com')=>({id:role,role,email,full_name:'QA',intent:role+'-intent'});
async function access(email,leads,authError=null){
  const calls=[];
  let q={select(){return this},ilike(col,pat){calls.push({pat});return this},order(){return this},limit(){return Promise.resolve({data:leads,error:null})}};
  const post=load(requestSource,()=>({from:()=>q,auth:{signInWithOtp:async arg=>{calls.push(arg);return {error:authError}}}}));
  const response=await post({json:async()=>({email})});
  return {response,calls};
}
for (const role of ['owner','tenant']) {
 const r=await access(' EXACT@example.com ',[lead(role)]); assert.equal(r.response.status,200);assert.equal(r.calls[1].options.shouldCreateUser,true);assert.equal(r.calls[1].options.data.role,role);
}
const old=await access('guarantor@example.com',[]);assert.equal(old.calls[1].options.shouldCreateUser,false);assert.equal(old.response.status,200);
const unknown=await access('unknown@example.com',[],{code:'otp_disabled',status:400});assert.equal(unknown.calls[1].options.shouldCreateUser,false);assert.equal(JSON.stringify(unknown.response.body),JSON.stringify(old.response.body));
const wildcard=await access('a_b@example.com',[lead('owner','axb@example.com')],{code:'otp_disabled'});assert.equal(wildcard.calls[0].pat,'a\\_b@example.com');assert.equal(wildcard.calls[1].options.shouldCreateUser,false);
const invalid=await access('x',[]);assert.equal(invalid.response.status,400);assert.equal(invalid.calls.length,0);
const limited=await access('exact@example.com',[lead('owner')],{status:429});assert.equal(limited.response.status,429);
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
console.log('PASS: 13 mocked auth regression cases (tenant, owner, legacy Auth-only, unknown, wildcard, invalid address, rate limit, stale metadata, wrong identity, unverified and conflict).');

