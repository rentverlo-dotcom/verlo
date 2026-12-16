'use client'

type Props = {
  action: string
  loading: boolean
  loadingLabel: string
  renewal?: boolean
}

export default function IntakePushActions({ action, loading, loadingLabel, renewal = false }: Props) {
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
