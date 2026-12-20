import {NextRequest,NextResponse} from 'next/server'
import {createClient} from '@supabase/supabase-js'
import {canAccessCommercial} from '@/lib/admin/commercial-followup'

export const runtime='nodejs'
export const dynamic='force-dynamic'
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})

export async function GET(req:NextRequest){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,key=process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!url||!anon||!key)return json({ok:false,error:'Configuración no disponible'},503)
 const auth=req.headers.get('authorization')||''
 if(!auth.startsWith('Bearer '))return json({ok:false,error:'Iniciá sesión'},401)
 const options={auth:{persistSession:false,autoRefreshToken:false}}
 const {data,error}=await createClient(url,anon,options).auth.getUser(auth.slice(7).trim())
 if(error||!data.user)return json({ok:false,error:'Sesión inválida'},401)
 // Only the existing named commercial administrators, not an operator or any customer.
 if(data.user.is_anonymous||!canAccessCommercial(data.user))return json({ok:false,error:'Acceso comercial no autorizado'},403)
 const {data:attempts,error:readError}=await createClient(url,key,options).rpc('verlo_recent_auth_access_attempts')
 if(readError)return json({ok:false,error:'No se pudo consultar el historial de acceso'},503)
 return json({ok:true,attempts:attempts||[]})
}
