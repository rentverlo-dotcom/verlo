import {createHash} from "node:crypto"
import type {SupabaseClient} from "@supabase/supabase-js"

export const ANNEX_FILE_LIMIT=20*1024*1024
export const ANNEX_TOTAL_LIMIT=35*1024*1024
const allowedKinds=new Set(["deed","income","ownership_report","inhibition_report"])
const extensions:Record<string,string>={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png"}
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

export type AnnexMeta={
 id:string;kind:string;filename:string;originalName:string;
 mimeType:string;bytes:number;sha256:string;
}
export type Annex=AnnexMeta&{content:Buffer}

export function manifestMatches(saved:unknown,expected:AnnexMeta[]):boolean{
 return Array.isArray(saved)&&saved.length===expected.length&&
 expected.every((item,i)=>Object.keys(item).every(key=>{
  const field=key as keyof AnnexMeta
  return saved[i]?.[field]===item[field]
 }))
}
export function annexManifest(items:Annex[]):AnnexMeta[]{
 return items.map(({content,...fields})=>fields)
}
export function annexDescription(items:AnnexMeta[]):string{
 const labels:Record<string,string>={
  deed:"Escritura o título de propiedad",
  income:"Comprobante de ingresos",
  ownership_report:"Informe de dominio",
  inhibition_report:"Informe de inhibiciones",
 }
 return [
  "ANEXOS DOCUMENTALES DE LA GARANTÍA",
  "Integran este contrato los siguientes documentos respaldatorios de la garantía, revisados y aprobados por el propietario:",
  ...items.map((item,index)=>"Anexo "+String(index+1)+". "+(labels[item.kind]||"Documento de garantía")+"."),
  "Los documentos se encuentran adjuntos al archivo PDF de esta versión del contrato.",
 ].join("\n")
}
export async function loadApprovedAnnexes(db:SupabaseClient,guarantorId:string,revision:number):Promise<Annex[]>{
 if(!uuid.test(guarantorId)||!Number.isInteger(revision)||revision<1)
  throw new Error("La revisión del garante es inválida")
 const {data,error}=await db.from("guarantor_documents")
  .select("id,kind,storage_key,original_name,mime_type,bytes,document_revision")
  .eq("guarantor_id",guarantorId).lte("document_revision",revision)
  .order("document_revision",{ascending:true}).order("id",{ascending:true}).limit(100)
 if(error||!data)throw new Error("No se pudo consultar la documentación aprobada")
 const list=data.filter(d=>allowedKinds.has(d.kind))
 if(list.length<1||list.length>12)throw new Error("La garantía requiere entre 1 y 12 anexos")
 let total=0
 for(const d of list){
  if(!uuid.test(String(d.id))||typeof d.storage_key!=="string"||
    !d.storage_key.startsWith("guarantors/"+guarantorId+"/")||
    !extensions[d.mime_type]||!Number.isInteger(d.bytes)||
    d.bytes<100||d.bytes>ANNEX_FILE_LIMIT)
   throw new Error("Un documento aprobado excede el límite o tiene un formato inválido")
  total+=d.bytes
 }
 if(total>ANNEX_TOTAL_LIMIT)throw new Error("Los anexos superan 35 MB")
 const items:Annex[]=[]
 for(let i=0;i<list.length;i++){
  const d=list[i]
  const {data:blob,error:e}=await db.storage.from("private-documents").download(d.storage_key)
  if(e||!blob)throw new Error("No se pudo recuperar un documento aprobado")
  const content=Buffer.from(await blob.arrayBuffer())
  if(content.length!==d.bytes)throw new Error("El anexo no coincide con el archivo almacenado")
  if(d.mime_type==="application/pdf"&&content.subarray(0,5).toString("ascii")!=="%PDF-")
   throw new Error("El PDF anexo es inválido")
  if(d.mime_type==="image/png"&&content.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")
   throw new Error("La imagen PNG anexa es inválida")
  if(d.mime_type==="image/jpeg"&&content.subarray(0,3).toString("hex")!=="ffd8ff")
   throw new Error("La imagen JPG anexa es inválida")
  items.push({id:d.id,kind:d.kind,filename:"ANEXO_"+String(i+1).padStart(2,"0")+"."+extensions[d.mime_type],
   originalName:String(d.original_name||"Documento").replace(/[^\x20-\x7e\xa0-\xff]/g," ").slice(0,140),mimeType:d.mime_type,
   bytes:d.bytes,sha256:createHash("sha256").update(content).digest("hex"),content})
 }
 return items
}
