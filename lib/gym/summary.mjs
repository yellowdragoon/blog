// What a session added up to: size, records, how it compares, and what it earned you next time.
// No I/O here, so it can be tested on its own.
import { nextTarget } from './programme.mjs'
import { exerciseStats } from './workout.mjs'

const volumeOf = (entries) =>
  Math.round(entries.reduce((n, e) => n + e.sets.reduce((m, s) => m + s.kg * s.reps, 0), 0))
const setsOf = (entries) => entries.reduce((n, e) => n + e.sets.length, 0)

/** When a set was logged (ms), from its id (see newId), or null for imported sets. */
function loggedAt(id, date) {
  if (!/^[0-9a-z]{9,14}$/.test(id)) return null
  const t = parseInt(id.slice(0, 8), 36)
  // Only believe it if it's around the workout's own day (sets can be filled in days later).
  return Math.abs(t - Date.parse(`${date}T12:00:00Z`)) < 36 * 36e5 ? t : null
}

/** Minutes from the first set to the last, or null when that isn't known or isn't believable. */
export function minutesOf(workout) {
  const times = workout.entries.flatMap((e) => e.sets.map((s) => loggedAt(s.id, workout.date)))
  if (times.length < 2 || times.includes(null)) return null
  const minutes = Math.round((Math.max(...times) - Math.min(...times)) / 6e4)
  return minutes >= 5 && minutes <= 240 ? minutes : null
}

/** A record set today for one exercise, or null. A first session has nothing to beat. */
function recordFor(sets, before) {
  const { best } = exerciseStats(before)
  if (!best) return null
  const today = exerciseStats([{ date: 'today', sets }]).best
  const was = best.heaviest
  if (today.heaviest.kg > was.kg) {
    return { kind: 'weight', kg: today.heaviest.kg, reps: today.heaviest.reps, was }
  }
  if (today.heaviest.kg === was.kg && today.heaviest.reps > was.reps) {
    return { kind: 'reps', kg: was.kg, reps: today.heaviest.reps, was }
  }
  if (today.e1rm && best.e1rm && today.e1rm.e1rm > best.e1rm.e1rm) {
    return { kind: 'e1rm', ...today.e1rm, was: best.e1rm }
  }
  return null
}

/**
 * Sum up `workout`. `histories` is every exercise's sessions, `workouts` every workout newest
 * first, `day` the programme day it was, if any, and `upcoming` that day as the plan has it now
 * (it differs once you've changed the plan after the session). Returns
 *   { sets, volume, minutes, complete, records: [{ ex, kind, kg, reps, was }],
 *     compare: { date, volume, sets } | null, next: [{ ex, kg, up, reps }] }
 * `complete` means every planned set is done; `compare` is the last time you did the same day.
 */
export function summariseSession(
  workout,
  { histories, workouts = [], day = null, upcoming = day }
) {
  const done = workout.entries.filter((e) => e.sets.length)
  const earlier = (ex) => (histories[ex] || []).filter((d) => d.date < workout.date)

  const records = done
    .map((e) => ({ ex: e.ex, ...recordFor(e.sets, earlier(e.ex)) }))
    .filter((r) => r.kind)

  // With a stand-in on either side the weights aren't like for like, so there's no comparison.
  const alike = (w) => !w.entries.some((e) => e.for && e.sets.length)
  const last = day
    ? workouts.find((w) => w.date < workout.date && w.day === workout.day && setsOf(w.entries)) ||
      null
    : null

  const previous = last && alike(last) && alike(workout) ? last : null

  const planned = day?.exercises || []
  const setsFor = (ex) => done.find((e) => e.ex === ex)?.sets || []
  // An entry can stand in for a planned exercise (`for`): its sets count towards finishing.
  const setsTowards = (ex) => setsOf(done.filter((e) => e.ex === ex || e.for === ex))
  const next = (upcoming?.exercises || [])
    .filter((p) => setsFor(p.ex).length)
    .map((p) => {
      const sets = setsFor(p.ex)
      const target = nextTarget(p, [{ date: workout.date, sets }, ...earlier(p.ex)])
      const top = Math.max(...sets.map((s) => s.kg))
      return {
        ex: p.ex,
        kg: target.kg,
        reps: target.reps,
        up: Math.round((target.kg - top) * 100) / 100,
      }
    })

  return {
    sets: setsOf(done),
    volume: volumeOf(done),
    minutes: minutesOf(workout),
    complete: planned.length > 0 && planned.every((p) => setsTowards(p.ex) >= p.sets),
    records,
    compare: previous && {
      date: previous.date,
      volume: volumeOf(previous.entries),
      sets: setsOf(previous.entries),
    },
    next,
  }
}
