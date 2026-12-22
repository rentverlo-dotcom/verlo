// Scoped acquisition data. No global lead/session attribution reused here.
export const ATTRIBUTION_KEYS=['utm_source','utm_medium','utm_campaign','utm_content','utm_term','meta_campaign_id','meta_adset_id','meta_ad_id','fbclid'] as const
type Key=typeof ATTRIBUTION_KEYS[number]
export type Attribution=Partial<Record<Key,string>>&{captured_at?:number}
const TTL=7*24*60*60*1000
let landingAttribution:Attribution|null=null
export function sanitizeAttribution(raw:unknown,now=Date.now()):Attribution|null {
  if(!raw||typeof raw!=='object')return null
  const obj=raw as Record<string,unknown>, result:Attribution={}
  for(const key of ATTRIBUTION_KEYS){
    const v=obj[key]
    if(typeof v!=='string'||v.length>300)continue
    if(key.startsWith('meta_')&&!/^\d{1,30}$/.test(v))continue
    if(key==='fbclid'&&!/^[A-Za-z0-9_-]{1,300}$/.test(v))continue
    if(key.startsWith('utm_')&&!/^[A-Za-z0-9_. -]{1,160}$/.test(v))continue
    result[key]=v
  }
  if(!Object.keys(result).length)return null
  const ts=Number(obj.captured_at)
  if(!Number.isFinite(ts)||ts>now+60000||now-ts>TTL||ts<=0)return null
  return {...result,captured_at:Math.min(ts,now)}
}
export function currentAttribution():Attribution|null{
  if(typeof window==='undefined')return null
  try{
    if(!/^\/caucion\/?$/.test(window.location.pathname))return null
    const params=new URLSearchParams(window.location.search)
    const raw=Object.fromEntries(ATTRIBUTION_KEYS.map(k=>[k,params.get(k)]))
    const same=landingAttribution&&ATTRIBUTION_KEYS.every(k=>(landingAttribution?.[k]||null)===(raw[k]||null))
    if(!same)landingAttribution=sanitizeAttribution({...raw,captured_at:Date.now()})
    return sanitizeAttribution(landingAttribution)
  }catch{return null}
}
export function clearAttribution(){landingAttribution=null}
export function parseAttribution(raw:unknown):Attribution|null{
  if(typeof raw!=='string'||raw.length>3000)return null
  try{return sanitizeAttribution(JSON.parse(raw))}catch{return null}
}
export function applicationPayload(id:string,createdAt:string,attribution:Attribution){
  const click=attribution.fbclid,ts=attribution.captured_at
  if(!click||!ts)return null
  const eventTime=Math.floor(new Date(createdAt).getTime()/1000)
  if(!Number.isFinite(eventTime))return null
  return {data:[{event_name:'SubmitApplication',event_time:eventTime,event_id:'solo_caucion:'+id,action_source:'website',event_source_url:'https://verlo.lat/caucion',user_data:{fbc:'fb.1.'+ts+'.'+click}}]}
}
