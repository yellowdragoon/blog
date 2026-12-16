import { getPrivateSession } from '@/lib/auth'
import { storeConfigured } from '@/lib/redis'

/**
 * Wrap a /api/gym handler: private, signed-in only, storage required.
 * `methods` maps HTTP method → async (req, res, uid) => body, where uid is your internal id
 * (see lib/auth/users.mjs). A RangeError is the caller's fault;
 * an error with `expose: true` is shown to you as it is (status `e.status`, else 502).
 */
export function gymRoute(methods) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store')
    const session = await getPrivateSession(req, res, 'gym')
    if (!session) return res.status(401).json({ error: 'Sign in first.' })
    const run = methods[req.method]
    if (!run) {
      res.setHeader('Allow', Object.keys(methods).join(', '))
      return res.status(405).json({ error: `Use ${Object.keys(methods).join(' or ')}.` })
    }
    if (!storeConfigured()) return res.status(503).json({ error: 'Gym storage is not set up.' })
    try {
      return res.status(200).json(await run(req, res, session.uid))
    } catch (e) {
      if (e instanceof RangeError) return res.status(400).json({ error: e.message })
      if (e.expose) return res.status(e.status || 502).json({ error: e.message })
      // The error's name and message only: never request bodies or stored data.
      console.error('gym api', req.method, e.name, e.message)
      return res.status(502).json({ error: 'Could not reach gym storage.' })
    }
  }
}
