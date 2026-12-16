import { gymRoute } from '@/lib/gym/api'
import { hasLegacy } from '@/lib/gym/legacy'
import { applyChanges, changesSince } from '@/lib/gym/vault-store'

export const config = { api: { bodyParser: { sizeLimit: '2mb' } } }

// GET ?since=<version> → { seq, records: [{ id, v, data }], more, legacy }
//   what changed after that version; `legacy` says data from before sync is waiting to move.
// POST { changes: [{ id, base, data }] } → { seq, results: [{ id, v } | { id, conflict }] }
export default gymRoute({
  async GET(req, res, uid) {
    const page = await changesSince(uid, req.query.since)
    return { ...page, legacy: page.more ? false : await hasLegacy(uid) }
  },
  POST: (req, res, uid) => applyChanges(uid, req.body?.changes),
})
