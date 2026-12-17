// Shared browser-only Web Push registration. No business events are created here.
export type PushRole = 'tenant' | 'owner'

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

export async function getRegistration() {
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

export async function getBackendStatus(
  leadId: string,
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
  leadId: string,
  role: PushRole,
  subscription:
    PushSubscription,
  welcomeRequested = false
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
            welcome_requested: welcomeRequested,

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
export async function ensureCurrentSubscription(leadId: string, role: PushRole, welcomeRequested = false) {
  const registration = await getRegistration()
  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await createSubscription(registration)
    await registerSubscription(leadId, role, subscription, welcomeRequested)
  } else {
    const backend = await getBackendStatus(leadId, subscription)
    if (!backend.active) {
      if (backend.revoked) {
        await subscription.unsubscribe()
        subscription = await createSubscription(registration)
      }
      await registerSubscription(leadId, role, subscription, welcomeRequested)
    }
  }
  savePushIdentity(leadId, role)
}

// Called synchronously inside the explicit submit gesture, after validation.
// Never request permission from a background effect or from the skip action.
export function beginIntakePushPermission(submitter: EventTarget | null): Promise<boolean> | null {
  if (!(submitter instanceof HTMLButtonElement) || submitter.dataset.pushOptIn !== 'yes') return null
  try {
    const iosLike = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & {standalone?: boolean}).standalone === true
    if ((iosLike && !standalone) || !('Notification' in window) ||
      !('serviceWorker' in navigator) || !('PushManager' in window)) return null
    if (Notification.permission === 'granted') return Promise.resolve(true)
    if (Notification.permission === 'denied') return null
    return Notification.requestPermission().then(permission => permission === 'granted', () => false)
  } catch {
    return null
  }
}

// The lead is already saved when this is called. Bound the wait so a browser,
// permission or push-provider failure cannot strand the submission.
export async function finishIntakePushActivation(
  permission: Promise<boolean> | null, leadId: string, role: string, timeoutMs = 6000,
): Promise<void> {
  if (!permission || !leadId || (role !== 'tenant' && role !== 'owner')) return
  let timer: ReturnType<typeof setTimeout> | undefined
  let expired = false
  try {
    await Promise.race([
      (async () => {
        if (await permission && !expired) await ensureCurrentSubscription(leadId, role, true)
      })(),
      new Promise<void>(resolve => { timer = setTimeout(() => { expired = true; resolve() }, timeoutMs) }),
    ])
  } catch (error) {
    console.warn('Optional intake push activation failed:', error)
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
