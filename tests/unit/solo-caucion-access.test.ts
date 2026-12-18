import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {recoverSoloAccess,SOLO_ACCESS_DESTINATION} from '../../lib/solo-caucion/access.ts'
const user=(id:string,email:string)=>({id,email,email_confirmed_at:'2026-12-18T00:00:00Z',is_anonymous:false})
const session=(u:any)=>({user:u})
const noWait=async()=>{}
function authFor(u:any,initial=true){
 let current=initial?session(u):null
 const calls:string[]=[]
 const auth={
  async getSession(){return {data:{session:current},error:null}},
  async getUser(){return {data:{user:current?.user??null},error:null}},
  async setSession(){calls.push('setSession');current=session(u);return {data:{session:current},error:null}},
  async exchangeCodeForSession(){calls.push('exchange');current=session(u);return {data:{session:current},error:null}},
 } as any
 return {auth,calls}
}
for(const email of ['tenant@example.com','juancho12oddone@gmail.com','juanoddone29@gmail.com','partner@example.com']){
 test('verified access returns to caucion for '+email,async()=>{
   const {auth}=authFor(user('verified',email))
   assert.equal(await recoverSoloAccess(auth,'','',()=>false,noWait),true)
   assert.equal(SOLO_ACCESS_DESTINATION,'/caucion')
 })
}
test('recovers link tokens in another browser',async()=>{
 const {auth,calls}=authFor(user('other-browser','tenant@example.com'),false)
 const token='x.'+Buffer.from(JSON.stringify({sub:'other-browser'})).toString('base64url')+'.x'
 assert.equal(await recoverSoloAccess(auth,'','#access_token='+token+'&refresh_token=refresh',()=>false,noWait),true)
 assert.deepEqual(calls,['setSession'])
})
test('expired link fails closed even if previous session exists',async()=>{
 const {auth}=authFor(user('existing','tenant@example.com'))
 assert.equal(await recoverSoloAccess(auth,'','#error_code=otp_expired',()=>false,noWait),false)
})
test('unverified and anonymous users cannot complete access',async()=>{
 for(const patch of [{email_confirmed_at:null},{is_anonymous:true}]){
   const {auth}=authFor({...user('unverified','tenant@example.com'),...patch})
   assert.equal(await recoverSoloAccess(auth,'','',()=>false,noWait),false)
 }
})
test('new access endpoint sends links to the dedicated callback only',()=>{
 const route=readFileSync('app/api/caucion/access/route.ts','utf8')
 assert.match(route,/emailRedirectTo:'https:\/\/verlo\.lat\/caucion\/acceso'/)
 const normal=readFileSync('app/api/auth/request-registered-access/route.ts','utf8')
 assert.match(normal,/emailRedirectTo:'https:\/\/verlo\.lat\/auth\/callback'/)
 const callback=readFileSync('app/auth/callback/page.tsx','utf8')
 assert.match(callback,/router\.replace\("\/control"\)/)
 assert.match(callback,/router\.replace\("\/powermarket"\)/)
})
