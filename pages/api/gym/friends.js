import { gymRoute } from '@/lib/gym/api'
import { friendsStore } from '@/lib/gym/friends-store.mjs'
import { pushKey } from '@/lib/gym/push'
import { command, transaction } from '@/lib/redis'

const friends = friendsStore({ command, transaction })
const OK = { ok: true }

// GET → { me, friends: [{ id, publicKey, status, name, card }], pushKey }; names and cards are
//   encrypted for you. GET ?id= → { id, publicKey } of whoever an invite link is from.
// PUT { publicKey } → { id, publicKey }: start sharing.
// POST { id, name }: ask to be friends.   PATCH { id }: accept.
// DELETE { id }: unfriend, decline or cancel.   DELETE { all: true }: stop sharing.
export default gymRoute({
  async GET(req, res, uid) {
    if (req.query.id !== undefined) return friends.lookup(req.query.id)
    return { ...(await friends.overview(uid)), pushKey: pushKey() }
  },
  PUT: (req, res, uid) => friends.join(uid, req.body?.publicKey),
  async POST(req, res, uid) {
    await friends.add(uid, req.body?.id, req.body?.name)
    return OK
  },
  async PATCH(req, res, uid) {
    await friends.accept(uid, req.body?.id)
    return OK
  },
  async DELETE(req, res, uid) {
    if (req.body?.all === true) await friends.leave(uid)
    else if (req.body?.id) await friends.remove(uid, req.body.id)
    else throw new RangeError('Say who to remove, or all.')
    return OK
  },
})
