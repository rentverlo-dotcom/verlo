import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const source=path=>readFileSync(path,'utf8');
const helperSource=source('lib/admin/commercial-login-destination.ts');
const partnerSource=source('lib/powermarket/login-destination.ts');
const strip=s=>stripTypeScriptTypes(s.replace(/export /g,''));
const helpers=vm.runInNewContext(strip(helperSource)+'\n;({commercialLoginDestination,requestedCommercialLogin,isCommercialLoginIdentity})');
const partner=vm.runInNewContext(strip(partnerSource)+'\n;({isPowerMarketPartnerIdentity})');
const user=email=>({email,email_confirmed_at:'2026-12-17',is_anonymous:false});
const juan=user('juanoddone29@gmail.com'),ale=user('aedevincenzi@gmail.com'),maxi=user('mpagoto@pmb.com.ar');
const other=user('client@example.com'),old=user('juanmanueloddone74@gmail.com');
for(const who of [juan,ale,user(' AEDEVINCENZI@GMAIL.COM ')]){
 for(const path of ['/control','/control/seguimiento']) assert.equal(helpers.commercialLoginDestination(who,path),'/control/seguimiento');
 for(const path of [null,'/mi-verlo','/mi-alquiler','/powermarket','//evil.example','/control?token=anything','/control/other']) assert.equal(helpers.commercialLoginDestination(who,path),null);
}
for(const who of [maxi,other,old,null,{...juan,email_confirmed_at:null},{...ale,is_anonymous:true}]){
 assert.equal(helpers.commercialLoginDestination(who,'/control/seguimiento'),null);
}
const cb=source('app/auth/callback/page.tsx');
const begin=cb.indexOf('if (isPowerMarketPartnerIdentity(session.user))');
const end=cb.indexOf('const source =',begin);
assert(begin>=0&&end>begin);
const branch=strip(cb.slice(begin,end));
function runCallback(user,stored,{blocked=false}={}){
 let next=null,cleared=false;
 vm.runInNewContext('(function(){'+branch+'\nrouter.replace("UNCHANGED_NORMAL_FLOW")})()',{
    session:{user},...helpers,...partner,router:{replace(v){next=v}},
    window:{localStorage:{getItem(){if(blocked)throw Error('blocked');return stored},removeItem(){if(blocked)throw Error('blocked');cleared=true}}}
 });
 return {next,cleared};
}
for(const who of [juan,ale]) {
 assert.deepEqual(runCallback(who,'/control/seguimiento'),{next:'/control/seguimiento',cleared:true});
 assert.equal(runCallback(who,'/mi-verlo').next,'UNCHANGED_NORMAL_FLOW');
 assert.equal(runCallback(who,null).next,'UNCHANGED_NORMAL_FLOW');
 assert.equal(runCallback(who,'/control/seguimiento',{blocked:true}).next,'UNCHANGED_NORMAL_FLOW');
}
for(const who of [other,old,{...ale,is_anonymous:true},{...juan,email_confirmed_at:null}]) assert.equal(runCallback(who,'/control/seguimiento').next,'UNCHANGED_NORMAL_FLOW');
for(const path of [null,'/mi-verlo','/control/seguimiento']) assert.equal(runCallback(maxi,path).next,'/powermarket');
const login=source('app/login/page.tsx');
const a=login.indexOf('const next = isPowerMarketPartnerIdentity(verified.data.user)');
const z=login.indexOf('} catch {',a);
assert(a>=0&&z>a);
const loginBranch=strip(login.slice(a,z));
function runLogin(user,requested){
 let next=null;
 vm.runInNewContext('(function(){'+loginBranch+'})()',{
   verified:{data:{user}},...helpers,...partner,getNext:()=>requested,
   clearLoginNext(){},router:{replace(v){next=v}}
 });
 return next;
}
for(const who of [juan,ale]) assert.equal(runLogin(who,'/control/seguimiento'),'/control/seguimiento');
for(const who of [other,old,{...juan,email_confirmed_at:null}]) assert.equal(runLogin(who,'/control/seguimiento'),'/mi-verlo');
assert.equal(runLogin(maxi,'/control/seguimiento'),'/powermarket');
assert.equal(runLogin(juan,'/mi-verlo'),'/mi-verlo');
assert.equal(runLogin(other,'/mi-verlo'),'/mi-verlo');
assert.equal(runLogin(other,'/mi-alquiler'),'/mi-alquiler');
assert(cb.includes('return { ...data.session, user: verified.data.user }'));
assert(cb.includes('"/mi-alquiler"'));
console.log('PASS: verified Juan/Ale commercial opt-in, other customers unchanged, Maxi preserved, invalid and storage-blocked cases. Mocked, no provider requests.');
