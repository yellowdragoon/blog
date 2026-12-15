import { getPrivateSession } from '@/lib/auth'
import { storeConfigured } from '@/lib/redis'

/**
 * Wrap a /api/gym handler: private, signed-in only, storage required.
 * `methods` maps HTTP method → async (req, res, uid) => body. A RangeError is the caller's fault.
 */
export function gymRoute(methods) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store')
    const session = await getPrivateSession(req, res)
    if (!session) return res.status(401).json({ error: 'Sign in first.' })
    const run = methods[req.method]
    if (!run) {
      res.setHeader('Allow', Object.keys(methods).join(', '))
      return res.status(405).json({ error: `Use ${Object.keys(methods).join(' or ')}.` })
    }
    if (!storeConfigured()) return res.status(503).json({ error: 'Gym storage is not set up.' })
    try {
      return res.status(200).json(await run(req, res, session.githubId))
    } catch (e) {
      if (e instanceof RangeError) return res.status(400).json({ error: e.message })
      console.error('gym api', e)
      return res.status(502).json({ error: 'Could not reach gym storage.' })
    }
  }
}
