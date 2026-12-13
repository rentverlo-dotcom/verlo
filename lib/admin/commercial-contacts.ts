// Contact links are constructed locally, without sending messages or querying a provider.
export function whatsappNumber(value:unknown):string|null {
  const raw=String(value??'').trim()
  if(!raw||!/^\+?[0-9().\s-]+$/.test(raw))return null
  let digits=raw.replace(/\D/g,'')
  const international=raw.startsWith('+')||digits.startsWith('00')
  if(digits.startsWith('00'))digits=digits.slice(2)
  if(/^549[1-9]\d{9}$/.test(digits))return digits
  if(/^54[1-9]\d{9}$/.test(digits))return '549'+digits.slice(2)
  if(international) return !digits.startsWith('54')&&/^[1-9]\d{7,14}$/.test(digits)?digits:null
  if(/^9[1-9]\d{9}$/.test(digits))return '54'+digits
  if(/^0[1-9]\d{9}$/.test(digits))return '549'+digits.slice(1)
  if(/^[1-9]\d{9}$/.test(digits))return '549'+digits
  return null
}
export function mailtoLink(value:unknown):string|null {
  const email=String(value??'').trim()
  return /^[^\s@?&#<>:]+@[^\s@?&#<>:]+\.[^\s@?&#<>:]+$/.test(email)?'mailto:'+encodeURIComponent(email).replace('%40','@'):null
}

// Direct HTTPS link bypasses the browser's mailto protocol handler.
export function zohoComposeLink(value:unknown):string|null {
  const mail=mailtoLink(value)
  if(!mail)return null
  const url=new URL('https://mail.zoho.com/mail/compose.do')
  url.searchParams.set('extsrc','mailto')
  url.searchParams.set('mode','compose')
  url.searchParams.set('ct','mailto:'+String(value).trim())
  return url.toString()
}
