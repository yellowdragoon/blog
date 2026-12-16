import { getPrivateSession } from '@/lib/auth'
import { PATHS, itemIds } from '@/lib/learn/paths'
import {
  cleanProgress,
  readProgress,
  storeConfigured,
  writeProgress,
} from '@/lib/learn/progress-store'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  const session = await getPrivateSession(req, res, 'learn')
  if (!session) return res.status(401).json({ error: 'Sign in to save progress.' })

  const pathId = String(req.query.path || '')
  const path = PATHS[pathId]
  if (!path) return res.status(404).json({ error: 'No such learning path.' })
  if (!storeConfigured()) return res.status(503).json({ error: 'Progress storage is not set up.' })

  try {
    if (req.method === 'GET') {
      return res.status(200).json(await readProgress(session.githubId, pathId))
    }
    if (req.method === 'PUT') {
      const progress = cleanProgress(req.body?.progress, itemIds(path))
      return res.status(200).json(await writeProgress(session.githubId, pathId, progress))
    }
    res.setHeader('Allow', 'GET, PUT')
    return res.status(405).json({ error: 'Use GET or PUT.' })
  } catch (e) {
    return res.status(502).json({ error: 'Could not reach progress storage.' })
  }
}
