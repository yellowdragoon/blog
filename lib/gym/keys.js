// Setting up, unlocking and managing the ways to open your data. Browser only.
// Each way to unlock is an "envelope": your master secret locked by a passkey or your recovery
// code. Envelopes are stored on the server; it can't open any of them.
import {
  newMaster,
  newRecoveryCode,
  randomBytes,
  toB64u,
  unwrapWithCode,
  unwrapWithPrf,
  wrapWithCode,
  wrapWithPrf,
} from './crypto.mjs'
import { createPasskey, prfFromPasskeys } from './passkey'

const envelopeId = () => toB64u(randomBytes(9))
const now = () => new Date().toISOString()

/** A name for this device's passkey, from the browser: "iPhone", "Mac · Chrome" and so on. */
export function deviceLabel() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const device = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac OS X/.test(ua)
          ? 'Mac'
          : /Windows/.test(ua)
            ? 'Windows'
            : 'This device'
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : ''
  return browser ? `${device} · ${browser}` : device
}

/** A new master secret and recovery code, held by the setup screen until you finish. */
export const startSetup = () => ({ master: newMaster(), code: newRecoveryCode() })

/** Make a passkey on this device and lock `master` with it. */
export async function passkeyEnvelope(master, label = deviceLabel()) {
  const { credentialId, output } = await createPasskey(`Gym data key (${label})`)
  return {
    id: envelopeId(),
    kind: 'passkey',
    label,
    createdAt: now(),
    credentialId,
    wrapped: await wrapWithPrf(master, output),
  }
}

export async function recoveryEnvelope(master, code) {
  const { salt, wrapped } = await wrapWithCode(master, code)
  return {
    id: envelopeId(),
    kind: 'recovery',
    label: 'Recovery code',
    createdAt: now(),
    salt,
    wrapped,
  }
}

/** Save your envelopes and open your data with the new key. */
export async function finishSetup(vault, master, envelopes) {
  const keys = vault.getSnapshot().keys || (await vault.loadKeys())
  await vault.saveKeys(keys.v, envelopes)
  await vault.unlock(master)
}

const passkeysIn = (keys) => keys.envelopes.filter((e) => e.kind === 'passkey')

/** Open with any of your passkeys that this device has. */
export async function unlockWithPasskey(vault) {
  const keys = await vault.loadKeys()
  const envelopes = passkeysIn(keys)
  if (!envelopes.length) throw new Error('You haven’t added a passkey yet. Use your recovery code.')
  const { credentialId, output } = await prfFromPasskeys(envelopes.map((e) => e.credentialId))
  const envelope = envelopes.find((e) => e.credentialId === credentialId)
  if (!envelope) throw new Error('That passkey isn’t one of yours here. Use your recovery code.')
  let master
  try {
    master = await unwrapWithPrf(envelope.wrapped, output)
  } catch {
    throw new Error('That passkey couldn’t unlock your data. Use your recovery code.')
  }
  await vault.unlock(master)
}

/** Open with your recovery code. */
export async function unlockWithCode(vault, code) {
  const keys = await vault.loadKeys()
  const envelope = keys.envelopes.find((e) => e.kind === 'recovery')
  if (!envelope) throw new Error('There’s no recovery code set up. Use a passkey.')
  const master = await unwrapWithCode(envelope, code)
  if (!master)
    throw new Error('That code doesn’t match. Check it against the copy you saved and try again.')
  await vault.unlock(master)
}

function needMaster(vault) {
  const master = vault.master()
  if (!master) throw new Error('Unlock your data on this device first.')
  return master
}

/** Add a passkey on this device as another way to unlock. */
export async function addPasskey(vault) {
  const envelope = await passkeyEnvelope(needMaster(vault))
  const keys = await vault.loadKeys()
  return vault.saveKeys(keys.v, [...keys.envelopes, envelope])
}

/** Replace your recovery code with `code` (made by newRecoveryCode). The old one stops working. */
export async function replaceRecoveryCode(vault, code) {
  const envelope = await recoveryEnvelope(needMaster(vault), code)
  const keys = await vault.loadKeys()
  return vault.saveKeys(keys.v, [...keys.envelopes.filter((e) => e.kind !== 'recovery'), envelope])
}

/** Remove a passkey. Your recovery code can be replaced but not removed. */
export async function removePasskey(vault, id) {
  const keys = await vault.loadKeys()
  const rest = keys.envelopes.filter((e) => e.id !== id)
  if (!rest.some((e) => e.kind === 'recovery'))
    throw new Error('Keep a recovery code before removing your last other way in.')
  return vault.saveKeys(keys.v, rest)
}

export { newRecoveryCode }
