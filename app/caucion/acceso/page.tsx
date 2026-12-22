'use client'

import {useEffect,useState} from 'react'
import {useRouter} from 'next/navigation'
import VerloBrand from '@/components/VerloBrand'
import {supabase} from '@/lib/supabase/client'
import {recoverSoloAccess,SOLO_ACCESS_DESTINATION} from '@/lib/solo-caucion/access'
import styles from '@/components/solo-caucion/SoloCaucion.module.css'

export default function SoloCaucionAccess(){
  const router=useRouter()
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    let cancelled=false
    const search=window.location.search,hash=window.location.hash
    async function finish(){
      try{
        const ok=await recoverSoloAccess(supabase.auth,search,hash,()=>cancelled)
        if(cancelled)return
        // Use a fixed first-party destination. The normal auth callback and
        // all role redirects are untouched.
        if(ok){
          // Prefill only after explicitly verifying the standalone caucion access.
          try{
            const {data:{session}}=await supabase.auth.getSession()
            if(session)sessionStorage.setItem('verlo:solo-caucion:verified',session.user.id)
          }catch{/* Access works even without sessionStorage. */}
          if(cancelled)return
          window.history.replaceState(null,'','/caucion/acceso')
          router.replace(SOLO_ACCESS_DESTINATION)
        }else setFailed(true)
      }catch{if(!cancelled)setFailed(true)}
    }
    void finish()
    return()=>{cancelled=true}
  },[router])
  return <main className={styles.page}><div className={styles.container}><section className={styles.panel}>
    <VerloBrand/><h1>{failed?'No pudimos confirmar tu acceso':'Confirmando tu acceso a Solo Caución'}</h1>
    <p>{failed?'Pedí un enlace nuevo desde el formulario y abrí únicamente el último correo recibido.':'En unos segundos vas a volver al formulario de caución.'}</p>
    {failed&&<a className={styles.button+' '+styles.primary} href="/caucion">Volver a Solo Caución</a>}
  </section></div></main>
}
