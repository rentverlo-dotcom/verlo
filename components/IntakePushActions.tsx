'use client'

import { useState } from 'react'
import { DIRECT_CONTACT_ENABLED, CONTACT_CONSENT_COPY, PUSH_CONSENT_COPY } from '@/lib/direct-contact/flow'

type Props = {
  action: string
  loading: boolean
  loadingLabel: string
  renewal?: boolean
  contactRole?: 'owner' | 'tenant'
}

export default function IntakePushActions({ action, loading, loadingLabel, renewal = false, contactRole }: Props) {
  const [push, setPush] = useState(false)
  if (DIRECT_CONTACT_ENABLED && contactRole && !renewal) return (
    <div style={{display:'grid',gap:12,minWidth:0}}>
      <label style={{display:'flex',alignItems:'flex-start',gap:10,lineHeight:1.45}}>
        <input type="checkbox" name="direct_contact_consent" required style={{width:19,height:19,flexShrink:0}} />
        <span>{CONTACT_CONSENT_COPY[contactRole]}</span>
      </label>
      <label style={{display:'flex',alignItems:'flex-start',gap:10,lineHeight:1.45}}>
        <input type="checkbox" name="push_opt_in" checked={push} onChange={e=>setPush(e.target.checked)} style={{width:19,height:19,flexShrink:0}} />
        <span>{PUSH_CONSENT_COPY}</span>
      </label>
      <small>Revisá también tu email, incluida la carpeta Spam. Si tu dispositivo no permite notificaciones, podés continuar.</small>
      <button type="submit" className="submit" data-push-opt-in={push?'yes':'no'} disabled={loading}>{loading?loadingLabel:action}</button>
    </div>
  )
  return (
    <div style={{display:'grid',gap:10,minWidth:0}}>
      <div role="note" style={{padding:'16px 18px',borderRadius:18,background:'#fff4e8',
        border:'1px solid #e7c776',color:'#241b18',lineHeight:1.5,display:'grid',gap:7}}>
        <strong style={{fontSize:16}}>¡No te pierdas ninguna novedad!</strong>
        <span>{renewal
          ? 'Activá los avisos para enterarte de las novedades de tu renovación.'
          : 'Activá los avisos para enterarte de nuevas coincidencias y novedades de tu alquiler.'}</span>
        <span>📩 Revisá también tu email, incluida la carpeta Spam.</span>
        <span style={{fontSize:13}}>Si tu dispositivo no permite notificaciones, podés continuar normalmente.</span>
      </div>
      <button type="submit" className="submit" data-push-opt-in="yes" disabled={loading}
        style={{width:'100%',minHeight:58,border:0,borderRadius:999,background:'#f2a8a9',
          color:'#050002',fontSize:16,fontWeight:900,padding:'12px 16px',boxShadow:'none',cursor:loading?'wait':'pointer'}}>
        {loading ? loadingLabel : action + ' y activar avisos'}
      </button>
      <button type="submit" className="submit" data-push-opt-in="no" disabled={loading}
        style={{width:'100%',minHeight:44,border:'1px solid #050002',borderRadius:999,background:'#fff',
          color:'#050002',fontSize:14,fontWeight:750,padding:'10px 16px',boxShadow:'none',cursor:loading?'wait':'pointer'}}>
        {action} sin activar avisos
      </button>
    </div>
  )
}
