// The server's side of sync: it stores your records and hands back what changed. It treats each
// record as an opaque string (encrypted, from the encryption step on) and never reads it.
// Keys, per person (uid):
//   gym:<uid>:rec    hash record id → { v, data } (JSON); data is the record as the device sent it
//   gym:<uid>:log    sorted set of record ids, scored by the version they were last written at
//   gym:<uid>:seq    the latest version (a counter)
import { command, transaction } from '@/lib/redis'

const k = (uid, part) => `gym:${uid}:${part}`
export const LIMITS = { batch: 25, page: 200, id: 200, data: 64 * 1024 }

const parse = (raw) => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/** Records changed after version `since`, oldest change first, a page at a time. */
export async function changesSince(uid, since) {
  const ids = await command([
    'ZRANGE',
    k(uid, 'log'),
    `(${Math.max(0, Number(since) || 0)}`,
    '+inf',
    'BYSCORE',
    'LIMIT',
    0,
    LIMITS.page + 1,
  ])
  const page = (ids || []).slice(0, LIMITS.page)
  const raw = page.length ? await command(['HMGET', k(uid, 'rec'), ...page]) : []
  const records = page
    .map((id, i) => ({ id, ...parse(raw[i]) }))
    .filter((r) => typeof r.data === 'string')
  const more = (ids || []).length > LIMITS.page
  const seq = more ? records.at(-1)?.v || 0 : Number(await command(['GET', k(uid, 'seq')])) || 0
  return { seq, records, more }
}

const validChange = (c) =>
  c &&
  typeof c.id === 'string' &&
  c.id.length > 0 &&
  c.id.length <= LIMITS.id &&
  typeof c.data === 'string' &&
  c.data.length <= LIMITS.data &&
  Number.isInteger(c.base) &&
  c.base >= 0

/**
 * Store changes [{ id, base, data }]. Each is written only if the record is still at version
 * `base` (0: new); otherwise its result is { id, conflict: { v, data } } so the device can merge.
 * Returns { seq, results } with results in the order given.
 */
export async function applyChanges(uid, changes, { encryptedOnly = false } = {}) {
  if (!Array.isArray(changes) || changes.length > LIMITS.batch || !changes.every(validChange))
    throw new RangeError(`Send up to ${LIMITS.batch} changes as { id, base, data }.`)
  // Once you've turned encryption on, nothing readable is accepted (an old copy of the app, say).
  if (encryptedOnly && !changes.every((c) => c.id.startsWith('h.') && c.data.startsWith('e1.')))
    throw new RangeError('Your data is encrypted now: reload the app to get the latest version.')
  if (!changes.length)
    return { seq: Number(await command(['GET', k(uid, 'seq')])) || 0, results: [] }
  const current = await command(['HMGET', k(uid, 'rec'), ...changes.map((c) => c.id)])
  const results = []
  for (const [i, c] of changes.entries()) {
    const now = parse(current[i])
    // A record the server doesn't have is taken as new, whatever base the device thought it had.
    if (now && now.v !== c.base) {
      results.push({ id: c.id, conflict: { v: now.v, data: now.data } })
      continue
    }
    const v = await command(['INCR', k(uid, 'seq')])
    await transaction([
      ['HSET', k(uid, 'rec'), c.id, JSON.stringify({ v, data: c.data })],
      ['ZADD', k(uid, 'log'), v, c.id],
    ])
    results.push({ id: c.id, v })
  }
  return { seq: Number(await command(['GET', k(uid, 'seq')])) || 0, results }
}

/** Remove records stored before encryption (readable ones, whose ids don't start with "h."). */
export async function purgeReadable(uid) {
  const ids = ((await command(['HKEYS', k(uid, 'rec')])) || []).filter((id) => !id.startsWith('h.'))
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100)
    await transaction([
      ['HDEL', k(uid, 'rec'), ...chunk],
      ['ZREM', k(uid, 'log'), ...chunk],
    ])
  }
  return ids.length
}
