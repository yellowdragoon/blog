import { gymRoute } from '@/lib/gym/api'
import { getHistories, getWorkout, putWorkout } from '@/lib/gym/store'
import { exerciseStats, isDate } from '@/lib/gym/workout.mjs'

function dateParam(req) {
  const date = String(req.query.date || '')
  if (!isDate(date)) throw new RangeError('Give a date as YYYY-MM-DD.')
  return date
}

// GET ?date=  → { workout, stats }: the day's workout, and for each exercise in it (plus any in
//               ?ex=a,b) the last session before that day and your bests.
// PUT ?date=  { workout } → { workout }: save the day (last write wins by `updated`).
export default gymRoute({
  async GET(req, res, uid) {
    const date = dateParam(req)
    const workout = await getWorkout(uid, date)
    const extra = String(req.query.ex || '')
      .split(',')
      .filter(Boolean)
    const ids = [...(workout?.entries || []).map((e) => e.ex), ...extra]
    const histories = await getHistories(uid, ids)
    const stats = Object.fromEntries(
      Object.entries(histories).map(([id, h]) => [id, exerciseStats(h, { before: date })])
    )
    return { workout, stats }
  },
  async PUT(req, res, uid) {
    const date = dateParam(req)
    const input = req.body?.workout
    if (input?.date !== date) throw new RangeError('The workout’s date doesn’t match.')
    return { workout: await putWorkout(uid, input) }
  },
})
