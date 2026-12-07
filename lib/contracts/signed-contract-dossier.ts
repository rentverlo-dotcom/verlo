import {createHash} from "node:crypto"
import {deflateRawSync} from "node:zlib"
import type {Annex} from "@/lib/contracts/guarantor-annexes"

/**
 * Package the untouched Signatura PDF and independently verified originals.
 * The ZIP is evidence storage, NOT a new signature on the annexes.
 */
const hash=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex")
const crcTable=Array.from({length:256},(_,n)=>{
 let c=n
 for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1
 return c>>>0
})
function crc32(bytes:Buffer){
 let crc=0xffffffff
 for(const b of bytes)crc=crcTable[(crc^b)&255]^(crc>>>8)
 return (crc^0xffffffff)>>>0
}
function zipEntries(entries:Array<{name:string;content:Buffer}>):Buffer {
 const parts:Buffer[]=[],central:Buffer[]=[]
 let offset=0
 const names=new Set<string>()
 for(const entry of entries){
  if(!/^[A-Za-z0-9_.-]{1,80}$/.test(entry.name)||names.has(entry.name)||
    entry.content.length>50*1024*1024)throw new Error("Invalid dossier ZIP entry")
  names.add(entry.name)
  const filename=Buffer.from(entry.name)
  const packed=deflateRawSync(entry.content)
  const crc=crc32(entry.content)
  const local=Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50,0)
  local.writeUInt16LE(20,4)
  local.writeUInt16LE(8,8)
  local.writeUInt32LE(crc,14)
  local.writeUInt32LE(packed.length,18)
  local.writeUInt32LE(entry.content.length,22)
  local.writeUInt16LE(filename.length,26)
  parts.push(local,filename,packed)
  const dir=Buffer.alloc(46)
  dir.writeUInt32LE(0x02014b50,0)
  dir.writeUInt16LE(20,4)
  dir.writeUInt16LE(20,6)
  dir.writeUInt16LE(8,10)
  dir.writeUInt32LE(crc,16)
  dir.writeUInt32LE(packed.length,20)
  dir.writeUInt32LE(entry.content.length,24)
  dir.writeUInt16LE(filename.length,28)
  dir.writeUInt32LE(offset,42)
  central.push(dir,filename)
  offset+=local.length+filename.length+packed.length
 }
 const directory=Buffer.concat(central)
 const trailer=Buffer.alloc(22)
 trailer.writeUInt32LE(0x06054b50,0)
 trailer.writeUInt16LE(entries.length,8)
 trailer.writeUInt16LE(entries.length,10)
 trailer.writeUInt32LE(directory.length,12)
 trailer.writeUInt32LE(offset,16)
 return Buffer.concat([...parts,directory,trailer])
}

export function createSignedContractDossier(input:{
 contractId:string;documentId:string;contractSha256:string;signedPdf:Buffer;
 annexes:Annex[];guarantorRevision:number|null;embeddedInSignedPdf:boolean;
}):{zip:Buffer;manifest:Buffer}{
 if(!/^[0-9a-f-]{36}$/i.test(input.contractId)||
    !/^[0-9a-f-]{36}$/i.test(input.documentId)||
    !/^[0-9a-f]{64}$/i.test(input.contractSha256)||
    input.signedPdf.subarray(0,5).toString("ascii")!=="%PDF-"||
    input.annexes.length>12)throw new Error("Invalid contract dossier")
 const attachments=input.annexes.map(item=>{
  if(!/^ANEXO_[0-9]{2}\.(pdf|jpg|png)$/.test(item.filename)||
    item.content.length!==item.bytes||hash(item.content)!==item.sha256)
   throw new Error("Approved annex differs from original")
  return {name:item.filename,content:item.content}
 })
 const manifest=Buffer.from(JSON.stringify({
  schema:"verlo-signed-dossier-v1",
  contract_id:input.contractId,
  signatura_document_id:input.documentId,
  contractual_text_sha256:input.contractSha256,
  signed_pdf_sha256:hash(input.signedPdf),
  guarantor_document_revision:input.guarantorRevision,
  annexes_embedded_in_signed_pdf_verified:input.embeddedInSignedPdf,
  disclaimer:"Anexos archivados junto al PDF firmado; su inclusión en el ZIP no equivale a una firma independiente sobre los anexos.",
  annexes:input.annexes.map(({content,...meta})=>meta),
 },null,2)+"\n")
 return {
  zip:zipEntries([{name:"CONTRATO_FIRMADO.pdf",content:input.signedPdf},
   ...attachments,{name:"MANIFIESTO_VERLO.json",content:manifest}]),
  manifest,
 }
}
