// Strava: connect your account (OAuth), keep its tokens fresh, and copy your runs into gym storage.
// Strava stays where runs are recorded; this only reads them.
//   gym:<uid>:strava   { athleteId, accessToken, refreshToken, expiresAt (epoch s), lastSync }
//   gym:<uid>:runs     hash activity id → a run (JSON, see runs.mjs)
import { command } from '@/lib/redis'
import { cleanActivity } from './runs.mjs'

// STRAVA_BASE_URL is only for pointing at a local stand-in when testing.
const BASE = process.env.STRAVA_BASE_URL || 'https://www.strava.com'
const SCOPE = 'activity:read_all'
export const STATE_COOKIE = 'gym_strava_state'
const FIRST_SYNC_DAYS = 365
const k = (uid, part) => `gym:${uid}:${part}`

export const stravaConfigured = () =>
  Boolean(process.env.STRAVA_CLIENT_ID && process.env.STRAVA_CLIENT_SECRET)

function stravaError(message, status = 502) {
  return Object.assign(new Error(message), { expose: true, status })
}

/** Where Strava sends you back: this deployment's callback route. */
export function redirectUri(req) {
  const proto = req.headers['x-forwarded-proto']?.split(',')[0] || 'http'
  const host = req.headers['x-forwarded-host'] || req.headers.host
  return `${proto}://${host}/api/gym/strava/callback`
}

export function authorizeUrl(req, state) {
  const q = new URLSearchParams({
    client_id: process.env.STRAVA_CLIENT_ID,
    redirect_uri: redirectUri(req),
    response_type: 'code',
    approval_prompt: 'auto',
    scope: SCOPE,
    state,
  })
  return `${BASE}/oauth/authorize?${q}`
}

async function tokenRequest(params) {
  const res = await fetch(`${BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      ...params,
    }),
  })
  if (!res.ok) throw stravaError(`Strava refused the sign-in (${res.status}).`)
  return res.json()
}

async function getLink(uid) {
  const raw = await command(['GET', k(uid, 'strava')])
  return raw ? JSON.parse(raw) : null
}
const setLink = (uid, link) => command(['SET', k(uid, 'strava'), JSON.stringify(link)])

/** Finish connecting: swap the code Strava gave for tokens and keep them. */
export async function connect(uid, code) {
  const t = await tokenRequest({ code, grant_type: 'authorization_code' })
  await setLink(uid, {
    athleteId: t.athlete?.id ?? null,
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: t.expires_at,
    lastSync: null,
  })
}

/** A working access token, refreshed if it expires within the next minute. */
async function accessToken(uid, link) {
  if (link.expiresAt - 60 > Date.now() / 1000) return link
  const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: link.refreshToken })
  const fresh = {
    ...link,
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: t.expires_at,
  }
  await setLink(uid, fresh)
  return fresh
}

/** Copy runs since the last sync (or the past year) from Strava. Returns how many were new or changed. */
export async function syncRuns(uid) {
  let link = await getLink(uid)
  if (!link) throw new RangeError('Strava isn’t connected.')
  link = await accessToken(uid, link)
  const started = Math.floor(Date.now() / 1000)
  // Go back two days past the last sync so edits to recent runs come through.
  const after = link.lastSync ? link.lastSync - 2 * 86400 : started - FIRST_SYNC_DAYS * 86400

  const runs = []
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(
      `${BASE}/api/v3/athlete/activities?after=${after}&per_page=100&page=${page}`,
      { headers: { Authorization: `Bearer ${link.accessToken}` } }
    )
    if (res.status === 401) throw stravaError('Strava access was revoked. Connect again.', 401)
    if (res.status === 429) throw stravaError('Strava is rate-limiting. Try again later.', 429)
    if (!res.ok) throw stravaError(`Couldn’t read runs from Strava (${res.status}).`)
    const batch = await res.json()
    for (const a of batch) {
      const run = cleanActivity(a)
      if (run) runs.push(run)
    }
    if (batch.length < 100) break
  }
  if (runs.length) {
    await command(['HSET', k(uid, 'runs'), ...runs.flatMap((r) => [r.id, JSON.stringify(r)])])
  }
  await setLink(uid, { ...link, lastSync: started })
  return runs.length
}

export async function getRuns(uid) {
  const flat = (await command(['HGETALL', k(uid, 'runs')])) || []
  const runs = []
  for (let i = 1; i < flat.length; i += 2) {
    try {
      runs.push(JSON.parse(flat[i]))
    } catch {
      // skip a damaged entry
    }
  }
  return runs.sort((a, b) => (a.date < b.date ? 1 : -1))
}

/** { connected, lastSync } without the tokens. */
export async function stravaStatus(uid) {
  const link = await getLink(uid)
  return { connected: Boolean(link), lastSync: link?.lastSync ?? null }
}

/** Disconnect: tell Strava (best effort) and forget the tokens. Runs already copied stay. */
export async function disconnect(uid) {
  const link = await getLink(uid)
  if (link) {
    await fetch(`${BASE}/oauth/deauthorize`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${link.accessToken}` },
    }).catch(() => {})
  }
  // Your runs go too: they're only kept while Strava is connected.
  await command(['DEL', k(uid, 'strava'), k(uid, 'runs')])
}
