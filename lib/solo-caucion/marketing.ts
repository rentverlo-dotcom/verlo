import {createHmac} from 'node:crypto'
import {database,live} from '@/lib/solo-caucion/server'
import {sanitizeAttribution,applicationPayload,type Attribution} from '@/lib/solo-caucion/attribution'
type DB=ReturnType<typeof database>
const keyFor=(email:string)=>createHmac('sha256',process.env.SUPABASE_SERVICE_ROLE_KEY!).update('solo-caucion-attribution:'+email.trim().toLowerCase()).digest('hex')
export async function rememberAttribution(email:string,raw:unknown){
  const attribution=sanitizeAttribution(raw)
  if(!attribution)return
  const {error}=await database().from('solo_caucion_attribution').upsert({email_key:keyFor(email),attribution,captured_at:new Date().toISOString()})
  if(error)throw new Error('Attribution persistence failed')
}
export async function recoverAttribution(db:DB,email:string,current:Attribution|null):Promise<Attribution|null>{
  if(current)return current
  const {data,error}=await db.from('solo_caucion_attribution').select('attribution').eq('email_key',keyFor(email)).gte('captured_at',new Date(Date.now()-7*86400000).toISOString()).maybeSingle()
  if(error)throw new Error('Attribution recovery failed')
  return sanitizeAttribution(data?.attribution)
}
export async function consumeAttribution(db:DB,email:string,attribution:Attribution|null){
  if(!attribution)return
  await db.from('solo_caucion_attribution').delete().eq('email_key',keyFor(email)).eq('attribution',JSON.stringify(attribution))
}
export async function deliverApplication(db:DB,id:string,createdAt:string,attribution:Attribution|null,consent:boolean){
  const ledger=db.from('solo_caucion_meta_events')
  const {data:claimed,error}=await ledger.update({attempted_at:new Date().toISOString()}).eq('request_id',id).eq('status','pending').is('attempted_at',null).select('request_id').maybeSingle()
  if(error||!claimed)return
  const record=async(status:string,http_status:number|null=null)=>{const {error}=await db.from('solo_caucion_meta_events').update({status,http_status,sent_at:status==='sent'?new Date().toISOString():null}).eq('request_id',id);if(error)console.error('Solo caución conversion ledger update failed')}
  if(!live())return record('qa_blocked')
  // Activate only after verifying the dataset permits insurance application events.
  if(process.env.SOLO_CAUCION_META_ENABLED!=='true')return record('disabled')
  if(!consent)return record('no_consent')
  const payload=attribution&&applicationPayload(id,createdAt,attribution)
  if(!payload)return record('no_click')
  const pixel=process.env.META_PIXEL_ID,token=process.env.META_CAPI_ACCESS_TOKEN
  if(!pixel||!token||process.env.META_CAPI_TEST_EVENT_CODE)return record('missing_configuration')
  try{
    const response=await fetch('https://graph.facebook.com/v21.0/'+encodeURIComponent(pixel)+'/events',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(payload),signal:AbortSignal.timeout(5000)})
    const result=await response.json().catch(()=>null)
    await record(response.ok&&result?.events_received===1?'sent':'failed',response.status)
  }catch{await record('failed')}
}
