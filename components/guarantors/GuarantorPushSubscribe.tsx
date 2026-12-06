"use client"
import {useEffect,useState} from "react"
import {supabase} from "@/lib/supabase/client"
import PushNotificationCTA from "@/components/PushNotificationCTA"

function applicationKey(value:string){
 const padding="=".repeat((4-value.length%4)%4)
 const raw=atob((value+padding).replace(/-/g,"+").replace(/_/g,"/"))
 return Uint8Array.from(raw,c=>c.charCodeAt(0))
}
async function authorization(){
 const {data}=await supabase.auth.getSession()
 if(!data.session)throw new Error("Iniciá sesión")
 return data.session.access_token
}
export default function GuarantorPushSubscribe(){
 const [status,setStatus]=useState<"checking"|"idle"|"busy"|"active"|"unsupported"|"error">("checking")
 const [message,setMessage]=useState("")
 useEffect(()=>{
  let live=true
  void (async()=>{
   if(typeof window==="undefined"||!("PushManager" in window)||
    !("Notification" in window)||!("serviceWorker" in navigator)){
    if(live)setStatus("unsupported")
    return
   }
   try{
    const registration=await navigator.serviceWorker.getRegistration()
    const current=await registration?.pushManager.getSubscription()
    if(!current){if(live)setStatus("idle");return}
    const access=await authorization()
    const response=await fetch("/api/guarantors/push?endpoint="+encodeURIComponent(current.endpoint),{
     cache:"no-store",headers:{Authorization:"Bearer "+access},
    })
    const result=await response.json().catch(()=>({}))
    if(live)setStatus(response.ok&&result.active?"active":"idle")
   }catch{if(live)setStatus("idle")}
  })()
  return()=>{live=false}
 },[])
 async function activate(){
  setStatus("busy");setMessage("")
  try{
   const key=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
   if(!key)throw new Error("Notificaciones no configuradas")
   if(await Notification.requestPermission()!=="granted")
    throw new Error("No se autorizó el permiso de notificación")
   const registration=await navigator.serviceWorker.ready
   const existing=await registration.pushManager.getSubscription()
   const subscription=existing||await registration.pushManager.subscribe({
    userVisibleOnly:true,applicationServerKey:applicationKey(key),
   })
   const access=await authorization()
   const response=await fetch("/api/guarantors/push",{method:"POST",
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
    body:JSON.stringify({acknowledged:true,subscription:subscription.toJSON()}),
   })
   const body=await response.json().catch(()=>({}))
   if(!response.ok)throw new Error(body.error||"No se pudo registrar el dispositivo")
   setStatus("active")
  }catch(e){
   setStatus("error")
   setMessage(e instanceof Error?e.message:"No pudimos activar las notificaciones")
  }
 }
 const ctaStatus=status==="busy"?"loading":status==="active"?"success":status
 return <div style={{margin:"12px 0"}}>
  <PushNotificationCTA status={ctaStatus} onActivate={() => void activate()}/>
  {message&&<p role="alert" style={{color:"#8a2634",fontSize:13}}>{message}</p>}
 </div>
}
