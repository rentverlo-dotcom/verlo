import type { SupabaseClient } from '@supabase/supabase-js'

type Auth = Pick<SupabaseClient['auth'],'getSession'|'setSession'|'exchangeCodeForSession'|'getUser'>

// This route handles only standalone caucion. There is no role-based
// redirect, profile creation or use of user metadata for authorization.
export const SOLO_ACCESS_DESTINATION = '/caucion'

export async function recoverSoloAccess(auth:Auth,search:string,hash:string,cancelled:()=>boolean=()=>false,wait:(ms:number)=>Promise<unknown>=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  const query=new URLSearchParams(search)
  const fragment=new URLSearchParams(hash.replace(/^#/,''))
  if(query.has('error')||fragment.has('error')||query.has('error_code')||fragment.has('error_code'))return false
  const access=fragment.get('access_token'),refresh=fragment.get('refresh_token'),code=query.get('code')
  let expected:string|null=null
  if(access){
    try {
      const raw=access.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')
      expected=JSON.parse(atob(raw)).sub
      if(typeof expected!=='string'||!expected||!refresh)return false
    }catch{return false}
  }
  const existing=await auth.getSession()
  if(cancelled())return false
  if(access&&refresh&&(!existing.data.session||existing.data.session.user.id!==expected)){
    const result=await auth.setSession({access_token:access,refresh_token:refresh})
    if(result.error)return false
  }else if(code&&!existing.data.session){
    const result=await auth.exchangeCodeForSession(code)
    if(result.error)return false
  }
  for(let attempt=0;attempt<25;attempt++){
    if(cancelled())return false
    const {data}=await auth.getSession()
    if(data.session){
      const verified=await auth.getUser()
      const user=verified.data.user
      if(!verified.error&&user&&user.id===data.session.user.id&&(!expected||user.id===expected)&&!user.is_anonymous&&Boolean(user.email&&user.email_confirmed_at))return true
    }
    await wait(400)
  }
  return false
}
