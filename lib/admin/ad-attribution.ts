type Row = Record<string, unknown>
const s=(v:unknown)=>typeof v==='string'?v.trim():''
const id=(v:unknown)=>/^\d{5,30}$/.test(s(v))?s(v):''
export function attributionIds(row:Row) {
  const pairs=[['meta_campaign_id','utm_campaign'],['meta_adset_id','utm_term'],['meta_ad_id','utm_content']] as const
  const conflict=pairs.some(([a,b])=>id(row[a])&&id(row[b])&&id(row[a])!==id(row[b]))
  const [campaignId,adsetId,adId]=pairs.map(([a,b])=>id(row[a])||id(row[b]))
  return {campaignId,adsetId,adId,conflict}
}
export function realAdCounts(forms:Row[]) {
  const first=new Map<string,Row>()
  const sorted=[...forms].sort((a,b)=>s(a.created_at).localeCompare(s(b.created_at))||s(a.id).localeCompare(s(b.id)))
  for(const row of sorted){
    if(!['owner','tenant'].includes(s(row.role)))continue
    const key=s(row.role)+':'+(s(row.email).toLowerCase()||s(row.id))
    if(!first.has(key))first.set(key,row)
  }
  const groups=new Map<string,{adId:string;campaignId:string;adsetId:string;owner:number;tenant:number}>()
  let noId=0, conflicts=0
  for(const row of first.values()){
    const a=attributionIds(row)
    if(a.conflict){conflicts++;continue}
    if(!a.adId){noId++;continue}
    const key=[a.adId,a.adsetId,a.campaignId].join(':')
    const group=groups.get(key)||{adId:a.adId,adsetId:a.adsetId,campaignId:a.campaignId,owner:0,tenant:0}
    if(row.role==='owner')group.owner++;else group.tenant++
    groups.set(key,group)
  }
  return {groups:[...groups.values()],noId,conflicts,owners:[...first.values()].filter(r=>r.role==='owner').length,tenants:[...first.values()].filter(r=>r.role==='tenant').length}
}
