import { gymRoute } from '@/lib/gym/api'
import { listWorkouts } from '@/lib/gym/store'
import { isDate } from '@/lib/gym/workout.mjs'

// GET ?before=YYYY-MM-DD&limit=20 → { workouts }, newest first.
export default gymRoute({
  async GET(req, res, uid) {
    const before = isDate(req.query.before) ? req.query.before : undefined
    const limit = Number(req.query.limit) || 20
    return { workouts: await listWorkouts(uid, { before, limit }) }
  },
})
