// Shared by both owner intake forms. Does not change auth, push or matching.
export type UploadedOwnerMedia = {
  key: string; publicUrl: string | null; filename: string; contentType: string;
  size: number; mediaType: "photo" | "video"
}
const types: Record<string,string> = {
  jpg:"image/jpeg", jpeg:"image/jpeg", jfif:"image/jpeg", png:"image/png",
  webp:"image/webp", gif:"image/gif", avif:"image/avif", bmp:"image/bmp",
  heic:"image/heic", heif:"image/heif", tif:"image/tiff", tiff:"image/tiff",
  mp4:"video/mp4", mov:"video/quicktime", m4v:"video/mp4", webm:"video/webm",
  "3gp":"video/3gpp", ogv:"video/ogg",
}
const allowed = new Set(Object.values(types))
const fallbackLimit = 3_500_000
export function normalizeOwnerFile(file: File): File | null {
  const inferred = types[file.name.split(".").pop()?.toLowerCase() || ""]
  const input = file.type.toLowerCase()
  const type = input === "" || input === "application/octet-stream" ? inferred :
    input === "image/jpg" ? "image/jpeg" : input
  if (!file.size || !type || !allowed.has(type)) return null
  return type === input ? file : new File([file],file.name,{type,lastModified:file.lastModified})
}
export const ownerFileKey = (f: File) => JSON.stringify([f.name,f.size,f.lastModified,f.type])
export function selectOwnerFiles(files: File[]) {
  const accepted: File[] = [], rejected: string[] = []
  for (const file of files) {
    const normalized = normalizeOwnerFile(file)
    if (normalized) accepted.push(normalized)
    else rejected.push(file.name)
  }
  return {accepted,rejected}
}
export function mergeOwnerFiles(current: File[], next: File[]) {
  const seen = new Set(current.map(ownerFileKey))
  return [...current,...next.filter(file => {
    const key = ownerFileKey(file)
    if (seen.has(key)) return false
    seen.add(key); return true
  })]
}
async function optimizeOwnerUploadFile(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file
  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve,reject)=>{
      const img = new Image()
      const timer = setTimeout(()=>{img.src="";reject(new Error("Tiempo de lectura agotado"))},15000)
      img.onload=()=>{clearTimeout(timer);resolve(img)}
      img.onerror=()=>{clearTimeout(timer);reject(new Error("Formato no compatible"))}
      img.src=url
    })
    const mustConvert = !["image/jpeg","image/png","image/webp","image/gif","image/avif"].includes(file.type)
    if (!mustConvert && file.size < 1.5*1024*1024) return file
    const scale = Math.min(1,1920/Math.max(image.naturalWidth,image.naturalHeight))
    const canvas = document.createElement("canvas")
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale))
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
    const context=canvas.getContext("2d")
    if (!context) throw new Error("No se pudo preparar la imagen")
    context.drawImage(image,0,0,canvas.width,canvas.height)
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/webp",0.82))
    if (!blob) throw new Error("No se pudo preparar la imagen")
    if (!mustConvert && blob.size>=file.size) return file
    const extension=blob.type==="image/webp"?"webp":blob.type==="image/jpeg"?"jpg":"png"
    return new File([blob],(file.name.replace(/\.[^.]+$/,"")||"foto")+"."+extension,{type:blob.type,lastModified:file.lastModified})
  } catch {
    throw new Error("No pudimos leer "+file.name+". Probá con una foto JPG, PNG o WebP. Si es HEIC, convertí la foto a JPG y volvé a elegirla.")
  } finally {URL.revokeObjectURL(url)}
}
async function boundedFetch(url: string, init: RequestInit) {
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),60000)
  try {return await fetch(url,{...init,signal:controller.signal})}
  finally {clearTimeout(timer)}
}
async function uploadOwnerFileToR2(file: File, ownerLeadId: string): Promise<UploadedOwnerMedia> {
  const pre=await boundedFetch("/api/r2/presign",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({folder:"owner-media",id:ownerLeadId,filename:file.name,contentType:file.type}),
  })
  const data=await pre.json().catch(()=>null)
  if (!pre.ok || !data?.ok || !data.uploadUrl || !data.key) throw new Error("No se pudo preparar la carga")
  let ok=false
  try {ok=(await boundedFetch(data.uploadUrl,{method:"PUT",body:file})).ok} catch {}
  // HTTP rejection formerly skipped the same-origin fallback entirely.
  if (!ok && file.size<=fallbackLimit) {
    const fallback=await boundedFetch(
      "/api/owner-media-upload-fallback?lead_id="+encodeURIComponent(ownerLeadId)+"&key="+encodeURIComponent(data.key),
      {method:"POST",headers:{"Content-Type":file.type},body:file},
    )
    ok=fallback.ok
  }
  if (!ok) throw new Error("Carga interrumpida")
  return {key:String(data.key),publicUrl:data.publicUrl?String(data.publicUrl):null,filename:file.name,
    contentType:file.type,size:file.size,mediaType:file.type.startsWith("video/")?"video":"photo"}
}
export type OwnerUploadDraft={signature:string;leadId:string;media:Map<string,UploadedOwnerMedia>;response?:{meta_lead_suppressed?:boolean;event_id?:string;caucion_access_token?:string}}
export async function uploadOwnerFilesFast(files:File[],ownerLeadId:string,onProgress:(completed:number,total:number)=>void,cache=new Map<string,UploadedOwnerMedia>()) {
  const results=new Array<UploadedOwnerMedia>(files.length)
  let next=0,completed=0
  async function worker() {
    while (next<files.length) {
      const index=next++,original=files[index],key=ownerFileKey(original)
      let result=cache.get(key)
      if (!result) {
        const file=await optimizeOwnerUploadFile(original)
        try {result=await uploadOwnerFileToR2(file,ownerLeadId)}
        catch {throw new Error("No pudimos subir "+original.name+". Tus datos y fotos seleccionadas siguen acá. Intentá nuevamente con una buena conexión o desde Chrome o Safari.")}
        cache.set(key,result)
      }
      results[index]=result
      onProgress(++completed,files.length)
    }
  }
  const workers=await Promise.allSettled(Array.from({length:Math.min(3,files.length)},worker))
  const failure=workers.find(x=>x.status==="rejected")
  if (failure?.status==="rejected") throw failure.reason
  return results
}
