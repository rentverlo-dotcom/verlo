"use client"
import {useCallback,useEffect,useState} from "react"
import {supabase} from "@/lib/supabase/client"
import styles from "@/components/guarantors/GuarantorControls.module.css"

type Document={id:string;kind:string;original_name:string;bytes:number;created_at:string;document_revision:number}
type Guarantee={
 id:string;fullName:string;guaranteeKind:string;status:string;reviewStatus:string;reviewReason:string|null;
 documentRevision:number;approvedRevision:number|null;
 collateralAddress:string|null;collateralJurisdiction:string|null;
 collateralRegistration:string|null;collateralOwner:string|null;
}
type Snapshot={ok:boolean;role:"guarantor"|"owner";guarantor:Guarantee;documents:Document[]}
type Details={collateralAddress:string;collateralJurisdiction:string;collateralRegistration:string;collateralOwner:string}
const names:Record<string,string>={
 deed:"Escritura o título de propiedad",identity:"DNI",income:"Comprobante de ingresos",
 ownership_report:"Informe de dominio",inhibition_report:"Informe de inhibiciones",other:"Otro documento",
}
const statuses:Record<string,string>={
 awaiting_documents:"Documentación pendiente",submitted:"Documentación enviada a revisión",
 under_review:"Documentación en revisión",changes_requested:"El propietario pidió correcciones",
 rejected:"Garantía rechazada",approved:"Garantía aprobada",
}
const propertyFields:ReadonlyArray<[keyof Details,string]>=[
 ["collateralAddress","Dirección del inmueble"],["collateralJurisdiction","Provincia / jurisdicción"],
 ["collateralRegistration","Matrícula registral"],["collateralOwner","Titular del inmueble"],
]
function unpack(g:Guarantee):Details{
 return {collateralAddress:g.collateralAddress||"",collateralJurisdiction:g.collateralJurisdiction||"",
  collateralRegistration:g.collateralRegistration||"",collateralOwner:g.collateralOwner||""}
}
async function bearer(){
 const {data}=await supabase.auth.getSession()
 if(!data.session)throw new Error("Iniciá sesión en Mi VERLO")
 return data.session.access_token
}
async function call(id:string,method:"GET"|"POST"|"PATCH",body?:object){
 const access=await bearer()
 const url="/api/guarantors/dossier"+(method==="GET"?"?guarantorId="+encodeURIComponent(id):"")
 const res=await fetch(url,{method,cache:"no-store",headers:{
  Authorization:"Bearer "+access,...(method!=="GET"?{"Content-Type":"application/json"}:{})
 },...(method!=="GET"?{body:JSON.stringify({guarantorId:id,...body})}:{})})
 const result=await res.json().catch(()=>({}))
 if(!res.ok)throw new Error(result.error||"No pudimos completar la operación")
 return result
}
export default function GuarantorDossier({guarantorId}:{guarantorId:string}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null)
 const [error,setError]=useState("")
 const [message,setMessage]=useState("")
 const [busy,setBusy]=useState(false)
 const [kind,setKind]=useState("deed")
 const [file,setFile]=useState<File|null>(null)
 const [reason,setReason]=useState("")
 const [editingDetails,setEditingDetails]=useState(false)
 const [addingFile,setAddingFile]=useState(false)
 const [details,setDetails]=useState<Details>({
  collateralAddress:"",collateralJurisdiction:"",collateralRegistration:"",collateralOwner:"",
 })
 const refresh=useCallback(async()=>{
  const result=await call(guarantorId,"GET") as Snapshot
  setSnapshot(result)
  setDetails(unpack(result.guarantor))
 },[guarantorId])
 useEffect(()=>{
  let active=true
  void call(guarantorId,"GET").then((result:Snapshot)=>{
   if(active){setSnapshot(result);setDetails(unpack(result.guarantor))}
  }).catch(e=>{if(active)setError(e instanceof Error?e.message:"Expediente no disponible")})
  return()=>{active=false}
 },[guarantorId])
 useEffect(()=>{
  let active=true
  const onReturn=()=>{
   if(!active||document.visibilityState!=="visible"||busy)return
   void refresh().catch(()=>{})
  }
  window.addEventListener("focus",onReturn)
  document.addEventListener("visibilitychange",onReturn)
  return()=>{active=false;window.removeEventListener("focus",onReturn);
   document.removeEventListener("visibilitychange",onReturn)}
 },[busy,refresh])
 async function execute(fn:()=>Promise<void>){
  if(busy)return
  setBusy(true);setError("");setMessage("")
  try{await fn();await refresh()}
  catch(e){setError(e instanceof Error?e.message:"No pudimos completar esta acción")}
  finally{setBusy(false)}
 }
 async function upload(){
  if(!file)throw new Error("Primero seleccioná un documento")
  if(file.size>20*1024*1024||file.size<100)throw new Error("El máximo es 20 MB por archivo")
  const type=file.type
  if(!["application/pdf","image/jpeg","image/png"].includes(type))
   throw new Error("El archivo tiene que ser PDF, JPG o PNG")
  const signed=await call(guarantorId,"POST",{
   action:"presign",kind,mimeType:type,bytes:file.size,name:file.name,
  })
  const {error:storageError}=await supabase.storage.from("private-documents")
   .uploadToSignedUrl(signed.path,signed.token,file,{contentType:type,upsert:false})
  if(storageError)throw new Error("No pudimos subir el archivo. Intentá nuevamente.")
  await call(guarantorId,"POST",{
   action:"confirm",path:signed.path,kind,mimeType:type,bytes:file.size,name:file.name,
  })
  setFile(null);setAddingFile(false)
  setMessage("¡Documento enviado! El propietario fue avisado y puede revisarlo desde Mi VERLO.")
 }
 async function openDocument(id:string){
  const tab=window.open("","_blank")
  try{
   const result=await call(guarantorId,"PATCH",{documentId:id})
   if(tab)tab.location.href=result.url
   else setError("Permití las ventanas emergentes para ver el documento")
  }catch(e){tab?.close();setError(e instanceof Error?e.message:"No pudimos abrir el documento")}
 }
 async function review(decision:string){
  const result=await call(guarantorId,"POST",{action:"decision",decision,reason})
  setMessage("Decisión guardada: "+(statuses[result.reviewStatus]||result.reviewStatus))
 }
 if(!snapshot)return <div className={styles.notice}>{error?<p role="alert" className={styles.feedbackError}>{error}</p>:<p className={styles.para}>Abriendo tu expediente privado…</p>}</div>
 const owner=snapshot.role==="owner"
 const g=snapshot.guarantor
 const choices=owner?["ownership_report","inhibition_report"]:["deed","identity","income","other"]
 const selected=choices.includes(kind)?kind:choices[0]
 const saved=propertyFields.every(([key])=>Boolean((g[key]||"").trim()))
 const edited=propertyFields.some(([key])=>(details[key]||"").trim()!==(g[key]||"").trim())
 const hasDocs=snapshot.documents.length>0
 const pendingReview=["submitted","under_review"].includes(g.reviewStatus)
 const needsCorrection=["changes_requested","rejected"].includes(g.reviewStatus)
 const approved=g.reviewStatus==="approved"&&g.approvedRevision===g.documentRevision
 const canUpload=!owner&&g.status==="accepted"&&(g.guaranteeKind!=="property"||saved)
 const showUploader=canUpload&&(!hasDocs||needsCorrection||addingFile)
 return <section className={styles.panel} aria-label={owner?"Revisión de garantía":"Documentación de garantía"}>
  <span className={styles.kicker}>{owner?"REVISIÓN DEL PROPIETARIO":"TU PRÓXIMA ETAPA"}</span>
  <h3 className={styles.panelTitle}>{owner?"Revisar documentación del garante":"Presentar documentación de garantía"}</h3>
  <p className={styles.meta}><strong className={styles.strong}>{g.fullName}</strong> · {g.guaranteeKind==="property"?"Garantía propietaria":g.guaranteeKind==="salary"?"Garante con recibo de sueldo":"Fianza personal"}</p>
  <span className={styles.statusPill+(approved?" "+styles.statusGood:"")}>{statuses[g.reviewStatus]||"Pendiente de revisión"}</span>
  {g.reviewReason&&<p className={styles.notice}><strong>Observaciones del propietario:</strong> {g.reviewReason}</p>}
  {!owner&&pendingReview&&<div className={styles.notice}>
   <strong>Ya presentaste documentación. Ahora la revisa el propietario.</strong>
   <p className={styles.para}>No necesitás tocar «Actualizar estado» ni volver a enviarla. Te avisaremos cuando haya una respuesta.</p>
  </div>}
  {!owner&&approved&&<div className={styles.notice+" "+styles.noticeGood}>
   <strong>¡El propietario aprobó tu garantía!</strong>
   <p className={styles.para}>La próxima etapa será revisar y firmar el contrato cuando las partes lo tengan listo.</p>
  </div>}
  {!owner&&needsCorrection&&<div className={styles.notice}>
   <strong>{g.reviewStatus==="changes_requested"?"El propietario te pidió cambios.":"El propietario no aceptó esta documentación."}</strong>
   <p className={styles.para}>Revisá las observaciones y presentá una nueva versión de los documentos.</p>
  </div>}
  {g.guaranteeKind==="property"&&<div className={styles.step}>
   <h4 className={styles.stepTitle}><span className={styles.stepNumber}>1</span>Datos del inmueble ofrecido</h4>
   {owner||saved&&!editingDetails?<div className={styles.summary}>
    {propertyFields.map(([key,label])=><p key={key} className={styles.summaryRow}><strong>{label}:</strong> {g[key]||"Pendiente"}</p>)}
   </div>:null}
   {!owner&&(saved&&!editingDetails?
    <button type="button" className={styles.textLink} onClick={()=>setEditingDetails(true)}>
     Corregir datos del inmueble
    </button>:
    <form onSubmit={e=>{e.preventDefault();void execute(async()=>{
      if(!edited){setEditingDetails(false);setMessage("Los datos del inmueble ya están guardados.");return}
      await call(guarantorId,"POST",{action:"details",...details})
      setEditingDetails(false)
      setMessage("Datos del inmueble guardados. Ya podés presentar la documentación.")
    })}} style={{display:"grid",gap:14,margin:"12px 0"}}>
     <div className={styles.fieldGrid}>
      {propertyFields.map(([key,label])=><label key={key} className={styles.field}>{label}
       <input className={styles.input} required value={details[key]} autoComplete={key==="collateralAddress"?"street-address":"off"}
        onChange={e=>setDetails(current=>({...current,[key]:e.target.value}))}/>
      </label>)}
     </div>
     {saved&&hasDocs&&<p className={styles.notice}>Si modificás estos datos, el propietario tendrá que revisar nuevamente la garantía.</p>}
     <button className={styles.primary} type="submit" disabled={busy||!edited}>
      {busy?"GUARDANDO…":saved?"GUARDAR CAMBIOS DEL INMUEBLE":"GUARDAR DATOS DEL INMUEBLE"}
     </button>
     {saved&&<button type="button" className={styles.textLink} onClick={()=>{setEditingDetails(false);setDetails(unpack(g))}}>Cancelar edición</button>}
    </form>)}
  </div>}
  <div className={styles.step}>
   <h4 className={styles.stepTitle}><span className={styles.stepNumber}>{g.guaranteeKind==="property"?"2":"1"}</span>{owner?"Documentos presentados":"Documentos para revisar"}</h4>
   <p className={styles.para}>Los archivos se guardan en el expediente privado de VERLO, no en tu teléfono. El propietario puede consultarlos para revisar la garantía.</p>
   {hasDocs?<ul className={styles.docList}>
    {snapshot.documents.map(doc=><li key={doc.id} className={styles.docItem}>
     <div style={{flex:"1 1 180px",minWidth:0}}>
      <span className={styles.docName}>{names[doc.kind]||"Documento"}</span>
      <span className={styles.docDetails}>{doc.original_name}</span>
     </div>
     <button type="button" className={styles.secondary} onClick={()=>void openDocument(doc.id)}>VER DOCUMENTO</button>
    </li>)}
   </ul>:<p className={styles.para}>Todavía no presentaste documentos.</p>}
   {showUploader&&<div style={{display:"grid",gap:13,marginTop:16}}>
    <label className={styles.field}>¿Qué documento vas a presentar?
     <select className={styles.select} value={selected} onChange={e=>setKind(e.target.value)}>
      {choices.map(choice=><option key={choice} value={choice}>{names[choice]||choice}</option>)}
     </select>
    </label>
    <label className={styles.filePicker}>
     <span className={styles.fileTitle}>{file?"CAMBIAR ARCHIVO":"SELECCIONAR ARCHIVO"}</span>
     <span className={styles.fileHint}>{file?file.name:"PDF, JPG o PNG · Hasta 20 MB"}</span>
     <input className={styles.hiddenFile} type="file"
      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
      onChange={e=>setFile(e.target.files?.[0]||null)}/>
    </label>
    <p className={styles.para}>Al presentar el documento, VERLO lo guarda y avisa al propietario automáticamente.</p>
    <button className={styles.primary} type="button" disabled={busy||!file}
     onClick={()=>void execute(upload)}>
     {busy?"ENVIANDO DOCUMENTO…":"PRESENTAR DOCUMENTO A REVISIÓN"}
    </button>
    {hasDocs&&<button type="button" className={styles.textLink} onClick={()=>{setAddingFile(false);setFile(null)}}>Cancelar</button>}
   </div>}
   {!owner&&canUpload&&!showUploader&&<div className={styles.actionRow}>
    <button type="button" className={styles.secondary}
     onClick={()=>setAddingFile(true)}>ADJUNTAR OTRO DOCUMENTO</button>
   </div>}
   {!owner&&!canUpload&&<p className={styles.notice}>Primero guardá los datos del inmueble para poder presentar su documentación.</p>}
  </div>
  {owner&&<div className={styles.step}>
   <h4 className={styles.stepTitle}>Tu decisión sobre la garantía</h4>
   <p className={styles.para}>Revisá la documentación y los informes correspondientes antes de aprobar. Tu decisión se notificará al garante.</p>
   <label className={styles.field}>Observaciones (necesarias si pedís correcciones o rechazás)
    <textarea className={styles.textarea} rows={3} value={reason}
     placeholder="Explicá qué falta o qué hay que corregir."
     onChange={e=>setReason(e.target.value)}/>
   </label>
   <div className={styles.actionRow}>
    <button type="button" className={styles.primary} disabled={busy||!hasDocs}
     onClick={()=>void execute(()=>review("approved"))}>APROBAR GARANTÍA</button>
    <button type="button" className={styles.secondary} disabled={busy||!hasDocs||reason.trim().length<5}
     onClick={()=>void execute(()=>review("changes_requested"))}>PEDIR CORRECCIONES</button>
    <button type="button" className={styles.danger} disabled={busy||!hasDocs||reason.trim().length<5}
     onClick={()=>void execute(()=>review("rejected"))}>RECHAZAR GARANTÍA</button>
   </div>
   <p className={styles.para}>La aprobación corresponde al propietario. La firma del contrato se habilita cuando también estén completos los demás requisitos.</p>
  </div>}
  {error&&<p role="alert" className={styles.feedbackError}>{error}</p>}
  {message&&<p role="status" className={styles.feedbackSuccess}>{message}</p>}
 </section>
}
