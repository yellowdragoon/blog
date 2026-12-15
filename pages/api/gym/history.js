import { gymRoute } from '@/lib/gym/api'
import { getExerciseHistory } from '@/lib/gym/store'
import { exerciseStats } from '@/lib/gym/workout.mjs'

// GET ?ex=<exercise id> → { history, stats }: every session of one exercise, newest first.
export default gymRoute({
  async GET(req, res, uid) {
    const history = await getExerciseHistory(uid, String(req.query.ex || ''))
    return { history, stats: exerciseStats(history) }
  },
})
