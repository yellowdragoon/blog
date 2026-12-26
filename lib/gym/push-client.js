// Notifications on this device when a friend trains. Browser only. The service worker
// (public/gym-sw.js) shows them; it does nothing else.
import { api, readLocal, writeLocal } from './client'
import { fromB64u } from './crypto.mjs'

const SCOPE = '/gym'

/** Can this browser do it? On an iPhone, only once the app is on the Home Screen. */
export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function currentSubscription() {
  if (!pushSupported()) return null
  const registration = await navigator.serviceWorker.getRegistration(SCOPE)
  return registration ? registration.pushManager.getSubscription() : null
}

const send = (subscription) =>
  api('push', { method: 'PUT', body: { subscription: subscription.toJSON() } })

/** Are notifications on here, for this person? If so, makes sure the server still knows. */
export async function pushOn(uid) {
  const subscription = await currentSubscription()
  if (!subscription || readLocal('push-for') !== uid) return false
  await send(subscription).catch(() => {})
  return true
}

/** Stop notifications here. The browser drops them even if the server can't be told. */
export async function turnOffPush() {
  const subscription = await currentSubscription()
  if (!subscription) return
  writeLocal('push-for', null)
  await subscription.unsubscribe()
  const body = { endpoint: subscription.endpoint }
  await api('push', { method: 'DELETE', body }).catch(() => {})
}

/** Start notifications here. Call it straight from a tap: browsers only ask permission then. */
export async function turnOnPush(key, uid) {
  if ((await Notification.requestPermission()) !== 'granted')
    throw new Error('Notifications are blocked. Allow them in your device’s settings first.')
  await navigator.serviceWorker.register('/gym-sw.js', { scope: SCOPE })
  const registration = await navigator.serviceWorker.ready
  // An old subscription could be someone else's, or made with another key.
  await turnOffPush()
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: fromB64u(key),
  })
  try {
    await send(subscription)
  } catch (e) {
    await subscription.unsubscribe()
    throw e
  }
  writeLocal('push-for', uid)
}
