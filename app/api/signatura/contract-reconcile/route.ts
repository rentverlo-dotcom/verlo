import {NextRequest} from "next/server"
import {requireSignaturaContractActor} from "@/lib/signatura/contract-auth"
import {reconcileSignaturaContractById} from "@/lib/signatura/contract-reconcile-service"

export const runtime="nodejs"
export const dynamic="force-dynamic"
export const maxDuration=60

/** Explicit authenticated maintenance path; normal completion runs on webhook. */
export async function POST(req:NextRequest){
  const actor=await requireSignaturaContractActor(req)
  if(!actor)return Response.json({ok:false,error:"Unauthorized"},{status:401})
  const body=await req.json().catch(()=>null)
  const id=String(body?.contractId||"")
  return reconcileSignaturaContractById(actor.db,id,actor.email,actor.user.id)
}
