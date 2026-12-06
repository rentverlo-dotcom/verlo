"use client"
import {useCallback,useEffect,useState} from "react"
import {supabase} from "@/lib/supabase/client"
import GuarantorDossier from "@/components/guarantors/GuarantorDossier"
import styles from "@/components/guarantors/GuarantorControls.module.css"

type Guarantee={id:string;contractId:string;fullName:string;guaranteeKind:string;status:string;reviewStatus:string}
export default function OwnerGuarantorReview(){
 const [items,setItems]=useState<Guarantee[]>([])
 const [error,setError]=useState("")
 const load=useCallback(async()=>{
  try{
   const {data}=await supabase.auth.getSession()
   if(!data.session)return
   const res=await fetch("/api/guarantors/owner",{
    headers:{Authorization:"Bearer "+data.session.access_token},cache:"no-store",
   })
   const result=await res.json().catch(()=>({}))
   if(!res.ok)throw new Error(result.error||"No pudimos consultar las garantías")
   setItems(Array.isArray(result.guarantees)?result.guarantees:[])
   setError("")
  }catch(e){setError(e instanceof Error?e.message:"No pudimos consultar las garantías")}
 },[])
 useEffect(()=>{
  void load()
  const check=()=>{if(document.visibilityState==="visible")void load()}
  window.addEventListener("focus",check)
  document.addEventListener("visibilitychange",check)
  return()=>{
   window.removeEventListener("focus",check)
   document.removeEventListener("visibilitychange",check)
  }
 },[load])
 if(!items.length&&!error)return null
 return <section className={styles.reviewSection} aria-label="Garantías de tus inquilinos">
  <span className={styles.kicker}>TU PRÓXIMA ACCIÓN</span>
  <h2 className={styles.panelTitle}>Garantías para revisar</h2>
  <p className={styles.para}>Los documentos del garante están disponibles en su expediente privado. Revisalos con tu gestor o escribano de confianza antes de aceptar la garantía.</p>
  {items.map(item=><GuarantorDossier key={item.id} guarantorId={item.id}/>)}
  {error&&<p role="alert" className={styles.feedbackError}>{error}</p>}
 </section>
}