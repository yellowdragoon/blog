// Progress storage: one JSON value per learning path in Upstash Redis, through its REST API.
// Vercel's Upstash integration sets KV_REST_API_URL / KV_REST_API_TOKEN; plain Upstash sets
// UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN. Either pair works.

const VALID_STATUS = new Set(['done', 'known', 'skip'])

function config() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
  return url && token ? { url: url.replace(/\/$/, ''), token } : null
}

export const storeConfigured = () => Boolean(config())

async function command(args) {
  const c = config()
  const res = await fetch(c.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Progress store answered ${res.status}`)
  return (await res.json()).result
}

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
