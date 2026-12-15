// Progress storage: one JSON value per learning path in Upstash Redis.
import { command, storeConfigured } from '@/lib/redis'

export { storeConfigured }

const VALID_STATUS = new Set(['done', 'known', 'skip'])

const key = (githubId, pathId) => `learn:progress:${githubId}:${pathId}`

/** Keep only known item ids with a valid status, so a bad request can't store junk. */
export function cleanProgress(input, validIds) {
  const out = {}
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out
  for (const [id, status] of Object.entries(input)) {
    if (validIds.has(id) && VALID_STATUS.has(status)) out[id] = status
  }
  return out
}

export async function readProgress(githubId, pathId) {
  const raw = await command(['GET', key(githubId, pathId)])
  if (!raw) return { progress: {}, updated: null }
  try {
    const parsed = JSON.parse(raw)
    return { progress: parsed.progress || {}, updated: parsed.updated || null }
  } catch {
    return { progress: {}, updated: null }
  }
}

export async function writeProgress(githubId, pathId, progress) {
  const body = { progress, updated: new Date().toISOString() }
  await command(['SET', key(githubId, pathId), JSON.stringify(body)])
  return body
}
