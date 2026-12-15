// Numbers for the progress page: consistency, volume per muscle, strength trends.
// No I/O here, so it can be tested on its own.
import { e1rm } from './workout.mjs'

const DAY_MS = 24 * 60 * 60 * 1000
const toDate = (d) => new Date(`${d}T00:00:00Z`)
const iso = (t) => new Date(t).toISOString().slice(0, 10)

/** The Monday of the week a date falls in, as YYYY-MM-DD. */
export function weekOf(date) {
  const d = toDate(date)
  return iso(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY_MS)
}

/** The Mondays of the last `n` weeks up to and including `today`'s, oldest first. */
export function lastWeeks(today, n) {
  const current = toDate(weekOf(today)).getTime()
  return Array.from({ length: n }, (_, i) => iso(current - (n - 1 - i) * 7 * DAY_MS))
}

/** Workouts per week for the last `weeks` weeks: [{ week, count }], oldest first. */
export function weeklyWorkouts(workouts, today, weeks = 12) {
  const counts = Object.fromEntries(lastWeeks(today, weeks).map((w) => [w, 0]))
  for (const w of workouts) {
    const week = weekOf(w.date)
    if (week in counts && w.entries.some((e) => e.sets.length)) counts[week]++
  }
  return Object.entries(counts).map(([week, count]) => ({ week, count }))
}

/**
 * Working sets in one exercise's day: sets at 80% or more of that day's top weight, so ramp-up
 * and warm-up sets don't count. Bodyweight sets always count.
 */
export function workingSets(sets) {
  const top = Math.max(0, ...sets.map((s) => s.kg))
  return sets.filter((s) => top === 0 || s.kg >= top * 0.8).length
}

/**
 * Average working sets per week for each muscle over the last `weeks` full-or-current weeks.
 * `muscleOf(exerciseId)` names the muscle. Returns { muscle: setsPerWeek } (one decimal).
 */
export function weeklySetsByMuscle(workouts, muscleOf, today, weeks = 4) {
  const from = lastWeeks(today, weeks)[0]
  const totals = {}
  for (const w of workouts) {
    if (w.date < from || w.date > today) continue
    for (const e of w.entries) {
      if (!e.sets.length) continue
      const m = muscleOf(e.ex) || 'other'
      totals[m] = (totals[m] || 0) + workingSets(e.sets)
    }
  }
  return Object.fromEntries(
    Object.entries(totals).map(([m, n]) => [m, Math.round((n / weeks) * 10) / 10])
  )
}

/** Best estimated 1RM per session, oldest first: [{ date, e1rm, kg, reps }]. Sessions with none are skipped. */
export function e1rmSeries(history) {
  const out = []
  for (const d of history) {
    let best = null
    for (const s of d.sets) {
      const est = e1rm(s.kg, s.reps)
      if (est && (!best || est > best.e1rm))
        best = { date: d.date, e1rm: est, kg: s.kg, reps: s.reps }
    }
    if (best) out.push(best)
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1))
}
