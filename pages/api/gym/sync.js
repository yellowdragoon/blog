import { recordActive } from '@/lib/gym/activity.mjs'
import { gymRoute } from '@/lib/gym/api'
import { hasLegacy } from '@/lib/gym/legacy'
import { hasKeys } from '@/lib/gym/keys-store'
import { applyChanges, changesSince, purgeReadable } from '@/lib/gym/vault-store'
import { command } from '@/lib/redis'

export const config = { api: { bodyParser: { sizeLimit: '2mb' } } }

// GET ?since=<version> → { seq, records: [{ id, v, data }], more, legacy }
//   what changed after that version; `legacy` says data from before sync is waiting to move.
// POST { changes: [{ id, base, data }] } → { seq, results: [{ id, v } | { id, conflict }] }
//   (encrypted records only, once you have keys)
export default gymRoute({
  async GET(req, res, uid) {
    const page = await changesSince(uid, req.query.since)
    if (page.more) return { ...page, legacy: false }
    // Every sync ends its reading here, so this is where "last active" is noted, once.
    const [legacy] = await Promise.all([hasLegacy(uid), recordActive(uid, command)])
    return { ...page, legacy }
  },
  async POST(req, res, uid) {
    return applyChanges(uid, req.body?.changes, { encryptedOnly: await hasKeys(uid) })
  },
  // DELETE → { removed }: drop the readable records left from before encryption was turned on.
  async DELETE(req, res, uid) {
    if (!(await hasKeys(uid))) throw new RangeError('Turn on encryption first.')
    return { removed: await purgeReadable(uid) }
  },
})
