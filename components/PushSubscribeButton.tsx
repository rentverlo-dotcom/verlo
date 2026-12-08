'use client'

import PushNotificationCTA from './PushNotificationCTA'

import {
  useEffect,
  useState,
} from 'react'

type Props = {
  leadId: string
  role:
    | 'tenant'
    | 'owner'
}

type Status =
  | 'checking'
  | 'idle'
  | 'loading'
  | 'success'
  | 'install_required'
  | 'unsupported'
  | 'error'

const PUSH_LEAD_STORAGE_KEY =
  'verlo_push_lead_id'

const PUSH_ROLE_STORAGE_KEY =
  'verlo_push_role'

function savePushIdentity(
  leadId: string,
  role:
    | 'tenant'
    | 'owner'
) {
  try {
    window.localStorage.setItem(
      PUSH_LEAD_STORAGE_KEY,
      leadId
    )

    window.localStorage.setItem(
      PUSH_ROLE_STORAGE_KEY,
      role
    )
  } catch (
    error
  ) {
    console.error(
      'push identity storage error:',
      error
    )
  }
}

function urlBase64ToUint8Array(
  base64String: string
) {
  const padding =
    '='.repeat(
      (
        4 -
        (
          base64String.length %
          4
        )
      ) %
        4
    )

  const base64 =
    (
      base64String +
      padding
    )
      .replace(
        /-/g,
        '+'
      )
      .replace(
        /_/g,
        '/'
      )

  const rawData =
    window.atob(
      base64
    )

  const outputArray =
    new Uint8Array(
      rawData.length
    )

  for (
    let i = 0;
    i <
    rawData.length;
    i += 1
  ) {
    outputArray[i] =
      rawData.charCodeAt(
        i
      )
  }

  return outputArray
}

export default function PushSubscribeButton({
  leadId,
  role,
}: Props) {
  const [
    status,
    setStatus,
  ] =
    useState<Status>(
      'checking'
    )

  async function getRegistration() {
    if (
      !(
        'serviceWorker'
        in navigator
      )
    ) {
      throw new Error(
        'Este dispositivo no soporta notificaciones.'
      )
    }

    if (
      !(
        'PushManager'
        in window
      )
    ) {
      throw new Error(
        'Este navegador no soporta Web Push.'
      )
    }

    return (
      await navigator
        .serviceWorker
        .ready
    )
  }

  async function getBackendStatus(
    subscription:
      PushSubscription
  ) {
    const response =
      await fetch(
        '/api/push/status',
        {
          method:
            'POST',

          headers: {
            'Content-Type':
              'application/json',
          },

          body:
            JSON.stringify({
              lead_id:
                leadId,

              endpoint:
                subscription.endpoint,
            }),
        }
      )

    const result =
      await response
        .json()
        .catch(
          () => null
        )

    if (
      !response.ok ||
      !result?.ok
    ) {
      throw new Error(
        result?.error ||
          'No pudimos comprobar las notificaciones.'
      )
    }

    return {
      active: Boolean(result.active),
      revoked: Boolean(result.revoked),
    }
  }

  async function registerSubscription(
    subscription:
      PushSubscription
  ) {
    const response =
      await fetch(
        '/api/push/subscribe',
        {
          method:
            'POST',

          headers: {
            'Content-Type':
              'application/json',
          },

          body:
            JSON.stringify({
              lead_id:
                leadId,

              role,

              subscription:
                subscription
                  .toJSON(),
            }),
        }
      )

    const result =
      await response
        .json()
        .catch(
          () => null
        )

    if (
      !response.ok ||
      !result?.ok
    ) {
      throw new Error(
        result?.error ||
          'No se pudo registrar el dispositivo.'
      )
    }

    return result
  }

  async function createSubscription(
    registration:
      ServiceWorkerRegistration
  ) {
    const publicKey =
      process.env
        .NEXT_PUBLIC_VAPID_PUBLIC_KEY

    if (
      !publicKey
    ) {
      throw new Error(
        'Falta la clave pública VAPID.'
      )
    }

    return registration
      .pushManager
      .subscribe({
        userVisibleOnly:
          true,

        applicationServerKey:
          urlBase64ToUint8Array(
            publicKey
          ),
      })
  }

  // The user has already granted browser permission. Reconcile this exact
  // authenticated Mi VERLO lead instead of blindly trusting stale localStorage.
  // Keep a live endpoint when possible; replace only provider-revoked endpoints.
  async function ensureCurrentSubscription() {
    const registration = await getRegistration()
    let subscription = await registration.pushManager.getSubscription()
    if (!subscription) {
      subscription = await createSubscription(registration)
      await registerSubscription(subscription)
    } else {
      const backend = await getBackendStatus(subscription)
      if (!backend.active) {
        if (backend.revoked) {
          await subscription.unsubscribe()
          subscription = await createSubscription(registration)
        }
        await registerSubscription(subscription)
      }
    }
    savePushIdentity(leadId, role)
  }

  async function activatePush() {
    try {
      setStatus('loading')
      if (!('Notification' in window)) {
        throw new Error('Este navegador no soporta notificaciones.')
      }
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        throw new Error('No se habilitaron las notificaciones.')
      }
      await ensureCurrentSubscription()
      setStatus('success')
    } catch (error) {
      console.error('push activation error:', error)
      setStatus('error')
    }
  }

  useEffect(() => {
    let cancelled = false
    async function checkAndRepairPush() {
      try {
        const iosLike = /iphone|ipad|ipod/i.test(window.navigator.userAgent) ||
          (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
        const standalone = window.matchMedia('(display-mode: standalone)').matches ||
          (window.navigator as Navigator & {standalone?: boolean}).standalone === true
        if (iosLike && !standalone) {
          if (!cancelled) setStatus('install_required')
          return
        }
        if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
          if (!cancelled) setStatus('unsupported')
          return
        }
        // Never ask for notification permission in the background.
        if (Notification.permission !== 'granted') {
          if (!cancelled) setStatus('idle')
          return
        }
        // Existing consent: repair revoked/missing subscriptions automatically
        // for the CURRENT Mi VERLO account and role.
        await ensureCurrentSubscription()
        if (!cancelled) setStatus('success')
      } catch (error) {
        console.error('push subscription health check failed:', error)
        // Network/backend errors are not lack of user consent.
        if (!cancelled) setStatus('error')
      }
    }
    void checkAndRepairPush()
    return () => { cancelled = true }
  }, [leadId, role])

  return (
    <PushNotificationCTA
      status={status}
      onActivate={activatePush}
    />
  )
}
