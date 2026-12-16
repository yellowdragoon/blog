import { gymRoute } from '@/lib/gym/api'
import { getKeys, putKeys } from '@/lib/gym/keys-store'

// GET → { v, envelopes }   PUT { base, envelopes } → { v, envelopes }
// The locked copies of your key. Locked on your device; nothing here can open them.
export default gymRoute({
  GET: (req, res, uid) => getKeys(uid),
  PUT: (req, res, uid) => putKeys(uid, req.body?.base, req.body?.envelopes),
})
