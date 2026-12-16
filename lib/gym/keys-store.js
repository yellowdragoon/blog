// The locked copies of your master secret ("envelopes"), one per way to unlock: each passkey,
// and your recovery code. Each is encrypted on your device; the server can't open any of them.
//   gym:<uid>:keys   { v, envelopes: [{ id, kind, label, createdAt, credentialId?, salt?, wrapped }] }
import { command } from '@/lib/redis'

const key = (uid) => `gym:${uid}:keys`
const KINDS = ['passkey', 'recovery']
const str = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max

export async function getKeys(uid) {
  try {
    return JSON.parse(await command(['GET', key(uid)])) || { v: 0, envelopes: [] }
  } catch {
    return { v: 0, envelopes: [] }
  }
}

export const hasKeys = async (uid) => (await getKeys(uid)).envelopes.length > 0

function cleanEnvelope(e) {
  if (!e || !KINDS.includes(e.kind) || !str(e.id, 40) || !str(e.wrapped, 400)) return null
  if (e.kind === 'passkey' && !str(e.credentialId, 1400)) return null
  if (e.kind === 'recovery' && !str(e.salt, 40)) return null
  return {
    id: e.id,
    kind: e.kind,
    label: typeof e.label === 'string' ? e.label.slice(0, 60) : '',
    createdAt: typeof e.createdAt === 'string' ? e.createdAt.slice(0, 30) : '',
    ...(e.credentialId ? { credentialId: e.credentialId } : {}),
    ...(e.salt ? { salt: e.salt } : {}),
    wrapped: e.wrapped,
  }
}

/**
 * Replace your envelopes, if they're still at version `base` (another device may have changed
 * them). There must be at least one, so you can't lock yourself out by accident.
 */
export async function putKeys(uid, base, envelopes) {
  const clean = (Array.isArray(envelopes) ? envelopes : []).slice(0, 20).map(cleanEnvelope)
  if (!clean.length || clean.some((e) => !e))
    throw new RangeError('Keep at least one way to unlock, each one complete.')
  const now = await getKeys(uid)
  if (now.v !== base)
    throw Object.assign(
      new Error('Your unlock methods changed on another device. Reload and try again.'),
      {
        expose: true,
        status: 409,
      }
    )
  const next = { v: now.v + 1, envelopes: clean }
  await command(['SET', key(uid), JSON.stringify(next)])
  return next
}
