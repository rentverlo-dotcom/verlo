import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source = path => readFileSync(path, 'utf8');
const routeSource = source('app/api/powermarket/access/route.ts');
const helperSource = source('lib/powermarket/login-destination.ts');
const normalize = src => stripTypeScriptTypes(src.replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*/gm,'').replace(/export /g,''));
const maxi = {id:'maxi',email:'mpagoto@pmb.com.ar',email_confirmed_at:'2026-12-11'};
const juan = {id:'juan',email:'juanoddone29@gmail.com',email_confirmed_at:'2026-12-11'};
const helpers = vm.runInNewContext(normalize(helperSource)+'\n;({isPowerMarketPartnerEmail,isPowerMarketPartnerIdentity})');
assert(helpers.isPowerMarketPartnerIdentity(maxi));
assert(!helpers.isPowerMarketPartnerIdentity(juan));
assert(!helpers.isPowerMarketPartnerIdentity({...maxi,email_confirmed_at:null}));
assert(!helpers.isPowerMarketPartnerIdentity({...maxi,is_anonymous:true}));
assert(!helpers.isPowerMarketPartnerIdentity({email:'other@example.com',email_confirmed_at:'2026-12-11'}));
assert(helpers.isPowerMarketPartnerEmail(' MPAGOTO@PMB.COM.AR '));

async function request(email,{environment='production',members=[maxi,juan],authError=null,dbError=null}={}){
  const sent=[];
  const queries=[];
  const createClient=(_url,key)=>{
    if(key==='service')return {
      from(table){queries.push(table);return {
        select(){return this}, eq(col,val){queries.push([col,val]);return this},
        then(resolve){return Promise.resolve({data:members.map(u=>({user_id:u.id})),error:dbError}).then(resolve)}
      }},
      auth:{admin:{getUserById:async id=>({data:{user:members.find(u=>u.id===id)},error:null})}}
    };
    assert.equal(key,'anon');
    return {auth:{signInWithOtp:async data=>{sent.push(data);return {error:authError}}}};
  };
  const post=vm.runInNewContext(normalize(routeSource)+'\n;POST',{
    createClient,NextResponse:{json:(body,opts)=>({body,status:opts.status})},
    process:{env:{VERCEL_ENV:environment,NEXT_PUBLIC_SUPABASE_URL:'https://bmgrpcqrdvwculrisasi.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'service',NEXT_PUBLIC_SUPABASE_ANON_KEY:'anon'}},
    console:{error(){}}
  });
  const result=await post({json:async()=>({email})});
  return {result,sent,queries};
}
for(const account of [maxi,juan]){
  const x=await request(account.email);
  assert.equal(x.result.status,200);
  assert.equal(x.sent.length,1);
  assert.equal(x.sent[0].options.shouldCreateUser,false);
  assert.equal(x.sent[0].options.emailRedirectTo,'https://verlo.lat/auth/callback');
  assert(x.queries.some(q=>Array.isArray(q)&&q[0]==='active'&&q[1]===true));
}
for(const [email,options,status] of [
  ['unknown@example.com',{},403], [maxi.email,{members:[juan]},403],
  [maxi.email,{members:[{...maxi,email_confirmed_at:null}]},403],
  [maxi.email,{environment:'preview'},404], [maxi.email,{dbError:{message:'db fail'}},503],
]){
 const x=await request(email,options);assert.equal(x.result.status,status);assert.equal(x.sent.length,0);
}
for(const [code,status] of [[429,429],[500,502]]){
 const x=await request(maxi.email,{authError:{status:code}});assert.equal(x.result.status,status);assert.equal(x.sent.length,1);
}
const page=source('app/powermarket/page.tsx');
const requestSection=page.slice(page.indexOf('async function requestVerloAccess'),page.indexOf('async function runUiAction'));
assert(requestSection.includes('fetch("/api/powermarket/access"'));
assert(!requestSection.includes('auth.signOut'));
assert(requestSection.includes('body.sent!==true'));
const cb=source('app/auth/callback/page.tsx');
assert(cb.includes('isPowerMarketPartnerIdentity(session.user)'));
assert(cb.includes('return { ...data.session, user: verified.data.user }'));
assert(cb.indexOf('if (isPowerMarketPartnerIdentity(session.user))') < cb.indexOf('const source ='));
const login=source('app/login/page.tsx');
assert(login.includes('isPowerMarketPartnerIdentity(verified.data.user) ? "/powermarket" : getNext()'));
assert(login.includes('partnerAccess ? "/api/powermarket/access" : "/api/auth/request-registered-access"'));
console.log('PASS: partner identity, active membership, dedicated email request, explicit provider errors, no signup and cross-browser routing; entirely mocked.');
