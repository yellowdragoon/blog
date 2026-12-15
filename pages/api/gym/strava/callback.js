import { getPrivateSession } from '@/lib/auth'
import { STATE_COOKIE, connect, syncRuns } from '@/lib/gym/strava'

const back = (res, outcome) => res.redirect(302, `/gym/progress?strava=${outcome}`)

// GET ?code&state&scope (from Strava) → keep the tokens, copy your runs, back to /gym/progress.
export default async function callback(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Set-Cookie', `${STATE_COOKIE}=; Path=/api/gym/strava; HttpOnly; Max-Age=0`)
  const session = await getPrivateSession(req, res)
  if (!session) return res.redirect(302, '/signin?callbackUrl=%2Fgym%2Fprogress')

  const { code, state, scope = '', error } = req.query
  if (error) return back(res, 'cancelled')
  if (!code || !state || state !== req.cookies[STATE_COOKIE]) return back(res, 'expired')
  if (!String(scope).split(',').includes('activity:read_all')) return back(res, 'no-access')
  try {
    await connect(session.githubId, String(code))
    await syncRuns(session.githubId)
    return back(res, 'connected')
  } catch (e) {
    console.error('strava callback', e)
    return back(res, 'failed')
  }
}
