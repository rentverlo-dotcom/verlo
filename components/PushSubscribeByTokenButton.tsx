'use client'

import { useEffect, useState } from 'react'
import PushNotificationCTA from './PushNotificationCTA'
import { trackPostHog } from '@/lib/posthog-client'

type Props = {
  token: string
  role: 'tenant' | 'owner'
}

function urlBase64ToUint8Array(
  base64String: string
) {
  const padding =
    '='.repeat(
      (4 -
        (base64String.length %
          4)) %
        4
    )

  const base64 =
    (base64String + padding)
      .replace(/-/g, '+')
      .replace(/_/g, '/')

  const rawData =
    window.atob(base64)

  const outputArray =
    new Uint8Array(
      rawData.length
    )

  for (
    let i = 0;
    i < rawData.length;
    i += 1
  ) {
    outputArray[i] =
      rawData.charCodeAt(i)
  }

  return outputArray
}

export default function PushSubscribeByTokenButton({
  token,
  role,
}: Props) {
  const [status, setStatus] =
    useState<
      'idle' |
      'loading' |
      'success' |
      'error'
    >('idle')

  useEffect(() => {
    let cancelled = false
    async function checkExisting() {
      try {
        if (!('Notification' in window) || Notification.permission !== 'granted' ||
            !('serviceWorker' in navigator) || !('PushManager' in window)) return
        const registration = await navigator.serviceWorker.ready
        const existing = await registration.pushManager.getSubscription()
        if (!existing) return
        const response = await fetch('/api/push/status-by-token', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({token, role, endpoint:existing.endpoint}), cache:'no-store',
        })
        const result = await response.json().catch(() => ({}))
        if (!cancelled && response.ok && result.ok && result.active) setStatus('success')
      } catch {
        // Keep the opt-in available if this browser cannot confirm existing registration.
      }
    }
    void checkExisting()
    return () => { cancelled = true }
  }, [token, role])

  async function activatePush() {
    try {
      setStatus('loading')
      trackPostHog('push_activation_requested', { role })

      if (
        !('serviceWorker' in navigator)
      ) {
        throw new Error(
          'Service Worker no disponible'
        )
      }

      if (
        !('PushManager' in window)
      ) {
        throw new Error(
          'Web Push no disponible'
        )
      }

      const permission =
        await Notification.requestPermission()

      if (
        permission !== 'granted'
      ) {
        throw new Error(
          'Permiso de notificaciones rechazado'
        )
      }

      const registration =
        await navigator.serviceWorker.ready

      let subscription =
        await registration
          .pushManager
          .getSubscription()

      if (!subscription) {
        const publicKey =
          process.env
            .NEXT_PUBLIC_VAPID_PUBLIC_KEY

        if (!publicKey) {
          throw new Error(
            'Falta NEXT_PUBLIC_VAPID_PUBLIC_KEY'
          )
        }

        subscription =
          await registration
            .pushManager
            .subscribe({
              userVisibleOnly: true,
              applicationServerKey:
                urlBase64ToUint8Array(
                  publicKey
                ),
            })
      }

      const response =
        await fetch(
          '/api/push/subscribe-by-token',
          {
            method: 'POST',

            headers: {
              'Content-Type':
                'application/json',
            },

            body: JSON.stringify({
              token,
              role,
              subscription:
                subscription.toJSON(),
            }),
          }
        )

      const result =
        await response.json()

      if (
        !response.ok ||
        !result.ok
      ) {
        throw new Error(
          result.error ||
            'No se pudo registrar la notificación'
        )
      }

      setStatus('success')
      trackPostHog('push_activation_succeeded', { role })
    } catch (error) {
      console.error(
        'Push activation error',
        error
      )

      setStatus('error')
      trackPostHog('push_activation_failed', { role })
    }
  }

  return (
    <PushNotificationCTA
      status={status}
      onActivate={activatePush}
    />
  )
}
