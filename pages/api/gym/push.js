import { gymRoute } from '@/lib/gym/api'
import { subscribe, unsubscribe } from '@/lib/gym/push'

// PUT { subscription }: notify this device when a friend trains.   DELETE { endpoint }: stop.
export default gymRoute({
  async PUT(req, res, uid) {
    await subscribe(uid, req.body?.subscription)
    return { ok: true }
  },
  async DELETE(req, res, uid) {
    await unsubscribe(uid, req.body?.endpoint)
    return { ok: true }
  },
})
