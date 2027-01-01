import { notFound } from "next/navigation"
import { DIRECT_CONTACT_ENABLED } from "@/lib/direct-contact/flow"
import DirectClosingStart from "@/components/DirectClosingStart"

export const dynamic="force-dynamic"
export default async function Page({searchParams}:{searchParams:Promise<{match?:string}>}){
  if(!DIRECT_CONTACT_ENABLED)notFound()
  const {match}=await searchParams
  if(typeof match!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(match))notFound()
  return <DirectClosingStart matchId={match}/>
}
