import {chromium} from 'playwright'
import {readFileSync} from 'node:fs'
const dir='/mnt/data/verlo-qa'
const logo='data:image/png;base64,'+readFileSync('public/logo-verlo.png').toString('base64')
const browser=await chromium.launch({executablePath:'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage']})
try{
 const p=await browser.newPage({viewport:{width:540,height:560}})
 await p.route('**/*',r=>r.abort())
 for(const stage of ['','-completed']){
 for(const role of ['owner','tenant']){
  await p.setContent(readFileSync(dir+'/email'+stage+'-'+role+'.html','utf8').replaceAll('https://verlo.lat/logo-verlo.png',logo))
  await p.screenshot({path:dir+'/mail'+stage+'-'+role+'.png',fullPage:true})
 }
 const data=JSON.parse(readFileSync(dir+(stage?'/push-completed.json':'/push-payloads.json'),'utf8'))
 for(const [i,role] of ['tenant','owner'].entries()){
  const n=data[i]
  await p.setContent('<html><body style="margin:0;background:#f2eeeb;font-family:Arial;color:#111;padding:24px"><p style="font-size:13px;color:#6e5760;font-weight:700">SIMULACIÓN QA · NO ENVIADA</p><div style="background:white;border-radius:22px;padding:24px;box-shadow:0 6px 24px #0001"><div style="display:flex;align-items:center;gap:10px"><img width="30" height="30" src="'+logo+'"><b>VERLO</b><span style="margin-left:auto;color:#777">Ahora</span></div><h3 style="margin:18px 0 8px">'+n.title+'</h3><p style="line-height:1.5;margin:0">'+n.body+'</p></div></body></html>')
  await p.screenshot({path:dir+'/push'+stage+'-'+role+'.png',clip:{x:0,y:0,width:540,height:265}})
 }
 }
}finally{await browser.close()}
