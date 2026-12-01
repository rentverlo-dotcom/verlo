'use client'

import styles from './PushNotificationCTA.module.css'

export type PushCTAStatus =
  | 'checking'
  | 'idle'
  | 'loading'
  | 'success'
  | 'install_required'
  | 'unsupported'
  | 'error'

type Props = {
  status: PushCTAStatus
  onActivate: () => void
}

const copy: Record<PushCTAStatus, { title: string; description: string }> = {
  checking: {
    title: 'Comprobando notificaciones',
    description: 'Verificando este dispositivo',
  },
  idle: {
    title: 'Activar notificaciones',
    description: 'Enterate al instante de cada novedad',
  },
  loading: {
    title: 'Activando notificaciones',
    description: 'Registrando este dispositivo',
  },
  success: {
    title: 'Notificaciones activadas',
    description: 'Este dispositivo ya está registrado',
  },
  install_required: {
    title: 'Agregá VERLO a inicio',
    description: 'Después podrás activar las notificaciones',
  },
  unsupported: {
    title: 'Notificaciones no disponibles',
    description: 'Este navegador no es compatible',
  },
  error: {
    title: 'Reintentar notificaciones',
    description: 'Volvé a intentar o revisá los permisos',
  },
}

export default function PushNotificationCTA({ status, onActivate }: Props) {
  const activated = status === 'success'
  const unavailable = status === 'install_required' || status === 'unsupported'
  const disabled = activated || unavailable || status === 'loading' || status === 'checking'
  const message = copy[status]

  return (
    <button
      type="button"
      className={[
        styles.cta,
        activated ? styles.activated : '',
        unavailable ? styles.unavailable : '',
      ].filter(Boolean).join(' ')}
      onClick={onActivate}
      disabled={disabled}
      aria-live="polite"
      aria-busy={status === 'checking' || status === 'loading'}
    >
      <span className={styles.icon} aria-hidden="true">
        {activated ? (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 12 4.5 4.5L19 7" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" />
            <path d="M10 21h4" />
          </svg>
        )}
      </span>
      <span className={styles.copy}>
        <span className={styles.title}>{message.title}</span>
        <span className={styles.description}>{message.description}</span>
      </span>
      {!disabled && <span className={styles.arrow} aria-hidden="true">→</span>}
    </button>
  )
}
