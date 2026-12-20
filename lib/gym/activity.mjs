// How many people use the gym app: one "last synced" time per account, and totals made from it.
//   gym:active   sorted set of account ids (uid), scored by when each last synced (ms)
// Only the latest time is kept, so there's no history of when anyone used it.
// `command` runs one Redis command (lib/redis.js); passed in so this can be tested without one.
const ACTIVE = 'gym:active'
const DAY = 24 * 60 * 60 * 1000
export const WINDOWS = [1, 7, 30]

/** Note that this account has just synced. Never fails: counting must not get in sync's way. */
export async function recordActive(uid, command, now = Date.now()) {
  try {
    await command(['ZADD', ACTIVE, now, uid])
  } catch (e) {
    console.error('gym activity', e.name, e.message)
  }
}

/** How many accounts have finished setup (they have keys). */
async function countAccounts(command) {
  // SCAN can return a key twice, so collect them rather than adding up.
  const found = new Set()
  let cursor = '0'
  do {
    const [next, keys] = await command(['SCAN', cursor, 'MATCH', 'gym:*:keys', 'COUNT', 1000])
    keys.forEach((key) => found.add(key))
    cursor = String(next)
  } while (cursor !== '0')
  return found.size
}

/** { accounts, active: [{ days, count }] }: totals only, never who. */
export async function activityStats(command, now = Date.now()) {
  const [accounts, ...counts] = await Promise.all([
    countAccounts(command),
    ...WINDOWS.map((days) => command(['ZCOUNT', ACTIVE, now - days * DAY, '+inf'])),
  ])
  return { accounts, active: WINDOWS.map((days, i) => ({ days, count: Number(counts[i]) || 0 })) }
}
