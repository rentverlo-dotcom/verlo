export function parseCommercialMail(input:unknown) {
  if(!input||typeof input!=='object')return null
  const {to,subject,body}=input as Record<string,unknown>
  if(typeof to!=='string'||typeof subject!=='string'||typeof body!=='string')return null
  const email=to.trim().toLowerCase(), title=subject.trim(), message=body.trim()
  if(email.length>254||! /^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(email))return null
  if(!title||title.length>180||/[\x00-\x1f\x7f]/.test(title)||!message||message.length>10000||message.includes('\x00'))return null
  return {to:email,subject:title,body:message}
}
export const escapeMailPattern=(email:string)=>email.replace(/[\\%_]/g,'\\$&')
