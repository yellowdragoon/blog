import { gymRoute } from '@/lib/gym/api'
import { e1rmSeries, lastWeeks, weeklySetsByMuscle, weeklyWorkouts } from '@/lib/gym/progress.mjs'
import { getHistories, getLibrary, getProgramme, listWorkouts } from '@/lib/gym/store'
import { isDate } from '@/lib/gym/workout.mjs'

const WEEKS = 12
const LIFTS = 6

// GET ?date= → { weeks: [{ week, count }], volume: { muscle: setsPerWeek }, muscles,
//                lifts: [{ id, name, series: [{ date, e1rm, kg, reps }] }] }
export default gymRoute({
  async GET(req, res, uid) {
    const today = String(req.query.date || '')
    if (!isDate(today)) throw new RangeError('Give a date as YYYY-MM-DD.')
    const [library, programme, workouts] = await Promise.all([
      getLibrary(uid),
      getProgramme(uid),
      listWorkouts(uid, { limit: 100 }),
    ])
    const recent = workouts.filter((w) => w.date <= today)
    const byId = Object.fromEntries(library.exercises.map((e) => [e.id, e]))

    // Lifts to chart: the plan's exercises first, then the ones you've done most in six months.
    const since = new Date(Date.parse(today) - 183 * 864e5).toISOString().slice(0, 10)
    const histories = await getHistories(
      uid,
      library.exercises.map((e) => e.id),
      { all: true }
    )
    const count = (id) =>
      (histories[id] || []).filter((d) => d.date >= since && d.date <= today).length
    const planned = [
      ...new Set((programme?.days || []).flatMap((d) => d.exercises.map((e) => e.ex))),
    ]
    const busiest = library.exercises
      .map((e) => e.id)
      .filter((id) => count(id) >= 4)
      .sort((a, b) => count(b) - count(a))
    const lifts = [...new Set([...planned, ...busiest])]
      .map((id) => ({
        id,
        name: byId[id]?.name || id,
        series: e1rmSeries((histories[id] || []).filter((d) => d.date >= since && d.date <= today)),
      }))
      .filter((l) => l.series.length >= 2)
      .slice(0, LIFTS)

    return {
      from: lastWeeks(today, WEEKS)[0],
      weeks: weeklyWorkouts(recent, today, WEEKS),
      volume: weeklySetsByMuscle(recent, (id) => byId[id]?.muscle, today, 4),
      muscles: library.muscles,
      lifts,
    }
  },
})
