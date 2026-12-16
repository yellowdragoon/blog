import { coachConfigured } from './coach'
import { nextDay, nextTarget } from './programme.mjs'
import { getDraft, getExerciseHistory, getProfile, getProgramme, listWorkouts } from './store'

/**
 * Everything the app needs about your plan on a given date: profile, approved programme, draft,
 * which day is next, and today's target for every planned exercise (by day, then exercise).
 */
export async function planFor(uid, date) {
  const [profile, programme, draft, recent] = await Promise.all([
    getProfile(uid),
    getProgramme(uid),
    getDraft(uid),
    listWorkouts(uid, { before: date, limit: 30 }),
  ])
  let next = null
  const targets = {}
  if (programme) {
    next = nextDay(programme, recent)
    const ids = [...new Set(programme.days.flatMap((d) => d.exercises.map((e) => e.ex)))]
    const histories = Object.fromEntries(
      await Promise.all(ids.map(async (id) => [id, await getExerciseHistory(uid, id)]))
    )
    for (const day of programme.days) {
      targets[day.id] = {}
      for (const plan of day.exercises) {
        const before = histories[plan.ex].filter((d) => d.date < date)
        targets[day.id][plan.ex] = nextTarget(plan, before)
      }
    }
  }
  return { profile, programme, draft, next, targets, coach: coachConfigured() }
}
