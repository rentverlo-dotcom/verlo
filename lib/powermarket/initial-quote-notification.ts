import {after} from "next/server"
import {supabaseAdmin} from "@/lib/supabase/admin"
import {sendPushToLead} from "@/lib/push"
import {enqueueVerloEmailSafely} from "@/lib/notifications/verlo-email-outbox"
export async function notifyInitialQuote(leadId:string,quoteId:string){
 const title="Tenés una cotización inicial de caución",body="PowerMarket preparó un precio estimado. Revisalo en Mi VERLO e indicá si querés avanzar. No implica aprobación ni pago."
 try{
  const {data,error}=await supabaseAdmin.from("lead_intake").select("email,role").eq("id",leadId).maybeSingle()
  if(error||data?.role!=="tenant"||!data.email)return
  await enqueueVerloEmailSafely({area:"powermarket",eventType:"quote_offered",eventKey:"powermarket:initial_quote:"+quoteId,recipientEmail:data.email,recipientRole:"tenant",title,body,url:"/mi-verlo"})
  if(process.env.VERCEL_ENV==="production"&&process.env.POWERMARKET_PUSH_ENABLED==="true"&&process.env.POWERMARKET_PUSH_LIVE_ENABLED==="true")after(async()=>{try{await sendPushToLead(leadId,{title,body,url:"/mi-verlo"})}catch{console.error("Initial quote push failed")}})
 }catch{console.error("Initial quote notification failed")}
}
