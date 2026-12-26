import { gymRoute } from '@/lib/gym/api'
import { friendsStore } from '@/lib/gym/friends-store.mjs'
import { notify } from '@/lib/gym/push'
import { command, transaction } from '@/lib/redis'

const friends = friendsStore({ command, transaction })

// POST { cards: [{ id, data }], session } → { ok }: pass your progress card on to friends, each
// copy encrypted for one of them. `session` is today's date while you train, else null: friends
// with notifications on hear about it once a day.
export default gymRoute({
  async POST(req, res, uid) {
    await notify(await friends.share(uid, req.body?.cards, req.body?.session))
    return { ok: true }
  },
})
