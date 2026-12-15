// Upstash Redis through its REST API, shared by the private sections (/learn, /gym).
// Vercel's Upstash integration sets KV_REST_API_URL / KV_REST_API_TOKEN; plain Upstash sets
// UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN. Either pair works.

function config() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
  return url && token ? { url: url.replace(/\/$/, ''), token } : null
}

export const storeConfigured = () => Boolean(config())

async function post(path, body) {
  const c = config()
  const res = await fetch(c.url + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Redis answered ${res.status}`)
  return res.json()
}

/** Run one command, e.g. command(['GET', 'key']). Returns its result. */
export async function command(args) {
  return (await post('', args)).result
}

/** Run several commands as one transaction (all or nothing). Returns their results in order. */
export async function transaction(commands) {
  if (!commands.length) return []
  const out = await post('/multi-exec', commands)
  const failed = out.find((r) => r.error)
  if (failed) throw new Error(`Redis refused a command: ${failed.error}`)
  return out.map((r) => r.result)
}
