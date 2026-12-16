import { randomBytes } from 'node:crypto'
import { getPrivateSession } from '@/lib/auth'
import { STATE_COOKIE, authorizeUrl, stravaConfigured } from '@/lib/gym/strava'

// GET → off to Strava to approve read access to your activities, then back to ./callback.
export default async function connect(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  const session = await getPrivateSession(req, res, 'gym')
  if (!session) return res.redirect(302, '/signin?callbackUrl=%2Fgym%2Fprogress')
  if (!stravaConfigured()) return res.redirect(302, '/gym/progress?strava=not-set-up')
  const state = randomBytes(16).toString('hex')
  const secure = (req.headers['x-forwarded-proto'] || '').startsWith('https') ? '; Secure' : ''
  res.setHeader(
    'Set-Cookie',
    `${STATE_COOKIE}=${state}; Path=/api/gym/strava; HttpOnly; SameSite=Lax; Max-Age=600${secure}`
  )
  res.redirect(302, authorizeUrl(req, state))
}
