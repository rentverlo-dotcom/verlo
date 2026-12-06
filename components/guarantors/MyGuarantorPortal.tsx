"use client"
import {useCallback,useEffect,useState} from "react"
import {supabase} from "@/lib/supabase/client"
import VerloBrand from "@/components/VerloBrand"
import MySignaturaContractSigning from "@/components/signatura/MySignaturaContractSigning"
import GuarantorPushSubscribe from "@/components/guarantors/GuarantorPushSubscribe"
import GuarantorDossier from "@/components/guarantors/GuarantorDossier"
import styles from "@/components/guarantors/GuarantorControls.module.css"

type Guarantee={
 id:string;contractId:string;fullName:string;guaranteeKind:string;
 status:string;acceptedAt:string|null;signedAt:string|null
}
async function token(){
 const {data}=await supabase.auth.getSession()
 return data.session?.access_token||""
}
const names:Record<string,string>={
 property:"Garantía propietaria",salary:"Garante con recibo de sueldo",personal:"Fianza personal",
}
export default function MyGuarantorPortal({onLogout,embedded=false,hideWhenEmpty=false}:{
 onLogout:()=>Promise<void>;embedded?:boolean;hideWhenEmpty?:boolean
}){
 const [items,setItems]=useState<Guarantee[]>([])
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState("")
 const load=useCallback(async(silent=false)=>{
  if(!silent)setBusy(true)
  try{
   const access=await token()
   if(!access)throw new Error("Iniciá sesión para consultar tu garantía")
   const response=await fetch("/api/guarantors/mine",{
    headers:{Authorization:"Bearer "+access},cache:"no-store",
   })
   const result=await response.json().catch(()=>({}))
   if(!response.ok||!result.ok)throw new Error(result.error||"No pudimos consultar tu garantía")
   setItems(Array.isArray(result.guarantees)?result.guarantees:[])
   setError("")
  }catch(e){setError(e instanceof Error?e.message:"No pudimos consultar tu cuenta")}
  finally{if(!silent)setBusy(false)}
 },[])
 useEffect(()=>{
  void load()
  const onReturn=()=>{
   if(document.visibilityState==="visible")void load(true)
  }
  window.addEventListener("focus",onReturn)
  document.addEventListener("visibilitychange",onReturn)
  return()=>{
   window.removeEventListener("focus",onReturn)
   document.removeEventListener("visibilitychange",onReturn)
  }
 },[load])
 async function accept(id:string){
  if(busy)return
  setBusy(true);setError("")
  try{
   const access=await token()
   const response=await fetch("/api/guarantors/mine",{
    method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
    body:JSON.stringify({guarantorId:id,acknowledged:true}),
   })
   const result=await response.json().catch(()=>({}))
   if(!response.ok)throw new Error(result.error||"No pudimos registrar tu aceptación")
   await load(true)
  }catch(e){setError(e instanceof Error?e.message:"No pudimos registrar tu aceptación")}
  finally{setBusy(false)}
 }
 if(hideWhenEmpty&&items.length===0&&!error)return null
 return <section className={styles.portal} aria-label="Mi VERLO para garantes">
  {!embedded&&<header className={styles.header} style={{position:"static",background:"transparent",border:0,backdropFilter:"none",padding:0}}>
   <VerloBrand width={40} />
  </header>}
  <span className={styles.kicker}>TU EXPEDIENTE PRIVADO</span>
  <h1 className={styles.pageTitle}>{embedded?"Mis garantías":"Mi VERLO · Garante"}</h1>
  <p className={styles.intro}>Acá presentás la documentación de tu garantía y seguís el avance del alquiler. El contrato se firma más adelante, cuando esté listo.</p>
  {error&&<p role="alert" className={styles.feedbackError}>{error}</p>}
  {busy&&items.length===0&&<p role="status" className={styles.para}>Consultando tu expediente…</p>}
  {!items.length&&!busy&&<div className={styles.panel}>
   <p className={styles.para}>No encontramos invitaciones de garantía para esta cuenta.</p>
  </div>}
  {items.map(item=><section key={item.id} className={styles.panel}>
   <span className={styles.kicker}>GARANTÍA DE ALQUILER</span>
   <h2 className={styles.panelTitle}>{names[item.guaranteeKind]||"Garantía del alquiler"}</h2>
   <p className={styles.meta}>Garante: <strong className={styles.strong}>{item.fullName}</strong></p>
   {item.signedAt?<span className={styles.statusPill+" "+styles.statusGood}>Contrato firmado</span>
    :item.status==="accepted"?<span className={styles.statusPill}>Participación aceptada</span>
    :item.status==="invited"?<span className={styles.statusPill}>Invitación por aceptar</span>
    :<span className={styles.statusPill}>Invitación sin confirmar</span>}
   {item.status==="invited"&&<>
    <div className={styles.notice}>
     <strong>Primero, confirmá que querés ser garante.</strong>
     <p className={styles.para}>Esto solo confirma tu participación: no firma el contrato ni te obliga a aceptar condiciones que todavía no viste.</p>
    </div>
    <button type="button" className={styles.primary} disabled={busy}
      onClick={()=>void accept(item.id)}>{busy?"GUARDANDO…":"ACEPTAR SER GARANTE"}</button>
   </>}
   {item.status==="accepted"&&<GuarantorDossier guarantorId={item.id}/>}
   {item.signedAt&&<p className={styles.para}>Tu firma del contrato quedó registrada. Podés consultar la documentación firmada cuando esté disponible.</p>}
  </section>)}
  {items.some(item=>item.status==="accepted")&&
   <MySignaturaContractSigning variant="guarantor" canPrepare={false}
    contracts={items.filter(item=>item.status==="accepted").map(item=>({id:item.contractId}))}/>}
  {items.length>0&&<aside className={styles.panel} aria-label="Notificaciones de VERLO">
   <h2 className={styles.sectionTitle}>Recibí avisos sobre tu garantía</h2>
   <p className={styles.para}>Es opcional. Te avisaremos cuando el propietario tome una decisión o tengas que firmar el contrato.</p>
   <GuarantorPushSubscribe/>
  </aside>}
  {!embedded&&<footer className={styles.footer}>
   <button type="button" className={styles.textLink} onClick={()=>void onLogout()}>Cerrar sesión</button>
  </footer>}
 </section>
}