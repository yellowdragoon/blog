// Notifications when a friend trains, through the browsers' push services (Web Push). Server only.
//   gym:<uid>:push   hash endpoint → a device's push subscription (JSON)
// They're sent empty: the device shows a fixed message (public/gym-sw.js), as names are encrypted.
import webpush from 'web-push'
import siteMetadata from '@/data/siteMetadata'
import { command } from '@/lib/redis'
import { cleanSubscription } from './friends.mjs'

const MAX_DEVICES = 10
const key = (uid) => `gym:${uid}:push`

/** The public key browsers subscribe with, or null when notifications aren't set up. */
export function pushKey() {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env
  return VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY ? VAPID_PUBLIC_KEY : null
}

/** Notify this device from now on. */
export async function subscribe(uid, input) {
  const subscription = cleanSubscription(input)
  if (!subscription) throw new RangeError('This browser’s notifications aren’t supported.')
  const { endpoint } = subscription
  const [known, count] = await Promise.all([
    command(['HEXISTS', key(uid), endpoint]),
    command(['HLEN', key(uid)]),
  ])
  if (!Number(known) && Number(count) >= MAX_DEVICES)
    throw new RangeError(`Notifications are already on for ${MAX_DEVICES} devices.`)
  await command(['HSET', key(uid), endpoint, JSON.stringify(subscription)])
}

export async function unsubscribe(uid, endpoint) {
  if (typeof endpoint !== 'string') throw new RangeError('Say which device, by its endpoint.')
  await command(['HDEL', key(uid), endpoint])
}

async function sendOne(uid, endpoint, raw, options) {
  try {
    await webpush.sendNotification(JSON.parse(raw), null, options)
  } catch (e) {
    // Gone: notifications were turned off in the browser, or it was removed.
    if (e.statusCode === 404 || e.statusCode === 410) await command(['HDEL', key(uid), endpoint])
    else console.error('gym push', e.name, e.statusCode || e.message)
  }
}

async function sendAll(uid, options) {
  const flat = (await command(['HGETALL', key(uid)])) || []
  const sends = []
  for (let i = 0; i < flat.length; i += 2) sends.push(sendOne(uid, flat[i], flat[i + 1], options))
  await Promise.allSettled(sends)
}

/** Notify every device of these people. Never fails: a lost push must not get in sharing's way. */
export async function notify(uids) {
  const publicKey = pushKey()
  if (!publicKey) return
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const options = {
    vapidDetails: { subject: siteMetadata.siteUrl, publicKey, privateKey },
    TTL: 4 * 60 * 60,
    timeout: 5000,
  }
  await Promise.allSettled(uids.map((uid) => sendAll(uid, options)))
}
