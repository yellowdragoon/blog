// Everything the app shows, worked out from your records on your own device. Pure: the browser
// runs it on the data it holds, so the server never needs to read your training.
//
// `data` is your records, grouped: { workouts: { date: workout }, custom: { id: exercise },
// notes: { exerciseId: text }, profile, programme, draft, pastPlans: { key: programme },
// undo: { date, programme }, feedback: { date, text, answer? }, social }. For undo and feedback see
// feedback.mjs. `social` is there while you share with friends (friends-client.js):
// { name, publicKey, privateKey, lists: { friendId: listName } }.
import { summariseHistory } from './coach-prompt.mjs'
import { FEEDBACK_MAX, programmeOn, sessionText, undoFor } from './feedback.mjs'
import { nextDay, nextTarget } from './programme.mjs'
import { e1rmSeries, lastWeeks, weeklySetsByMuscle, weeklyWorkouts } from './progress.mjs'
import { summariseRuns } from './runs.mjs'
import { cleanWorkout, exerciseStats, hasSets, summariseSets } from './workout.mjs'

const DAY = 864e5
const daysBefore = (date, days) =>
  new Date(Date.parse(date) - days * DAY).toISOString().slice(0, 10)

export const emptyData = () => ({
  workouts: {},
  custom: {},
  notes: {},
  profile: null,
  programme: null,
  draft: null,
  pastPlans: {},
  undo: null,
  feedback: null,
  social: null,
})

/** The built-in exercises, yours, and your notes. `builtIn` is { exercises, muscles }. */
export function libraryOf(data, builtIn) {
  return {
    exercises: [...builtIn.exercises, ...Object.values(data.custom)],
    notes: { ...data.notes },
    muscles: builtIn.muscles,
  }
}

/** Days with at least one set, newest first. */
export const workoutsNewestFirst = (data) =>
  Object.values(data.workouts)
    .filter(hasSets)
    .sort((a, b) => (a.date < b.date ? 1 : -1))

/** Workouts before `before` (a date) when given, newest first, at most `limit`. */
export function listWorkouts(data, { before, limit = 20 } = {}) {
  return workoutsNewestFirst(data)
    .filter((w) => !before || w.date < before)
    .slice(0, limit)
}

/** Every exercise's sessions: { id: [{ date, sets: [{ kg, reps }] }] }, newest first. */
export function historiesOf(data) {
  const out = {}
  for (const w of workoutsNewestFirst(data)) {
    for (const e of w.entries) {
      if (!e.sets.length) continue
      ;(out[e.ex] ||= []).push({ date: w.date, sets: e.sets.map(({ kg, reps }) => ({ kg, reps })) })
    }
  }
  return out
}

/** Last time and bests for each exercise in `ids`, as of `date`. */
export function statsFor(histories, ids, date) {
  return Object.fromEntries(
    [...new Set(ids)].map((id) => [id, exerciseStats(histories[id] || [], { before: date })])
  )
}

/** Each planned exercise's target, by day then exercise, from the sessions `counts(date)` allows. */
function targetsFor(programme, histories, counts) {
  const one = (plan) =>
    nextTarget(
      plan,
      (histories[plan.ex] || []).filter((d) => counts(d.date))
    )
  return Object.fromEntries(
    (programme?.days || []).map((day) => [
      day.id,
      Object.fromEntries(day.exercises.map((plan) => [plan.ex, one(plan)])),
    ])
  )
}

/**
 * Profile, programme and draft, the next day, and targets (by day, then exercise): `upcoming` for
 * the next session of each, and `session` { programme, targets } for the one on `date`, which was
 * planned before any change you made because of it.
 */
export function planFor(data, histories, date) {
  const { profile, programme, draft } = data
  const planned = programmeOn(data, date)
  return {
    profile,
    programme,
    draft,
    next: planned && nextDay(planned, listWorkouts(data, { before: date, limit: 30 })),
    upcoming: targetsFor(programme, histories, (d) => d <= date),
    session: { programme: planned, targets: targetsFor(planned, histories, (d) => d < date) },
    undo: undoFor(data),
  }
}

/** Programmes you've used before, latest first: [{ key, programme }]. */
export const pastPlansOf = (data) =>
  Object.entries(data.pastPlans || {})
    .map(([key, programme]) => ({ key, programme }))
    .sort((a, b) => ((a.programme.endedAt || '') < (b.programme.endedAt || '') ? 1 : -1))

/**
 * The records to write to make `next` your programme. The one it replaces is kept as a past plan,
 * so a switch can always be undone. `from` is the past plan's key when you're going back to one:
 * it leaves the list, as it's your programme again.
 */
export function switchPlan(data, next, { now, from = null }) {
  const { endedAt: _, ...programme } = next
  const current = data.programme
  const entries = [['programme', { ...programme, approvedAt: now }]]
  if (from) entries.push([`plan:${from}`, null])
  if (data.undo) entries.push(['undo', null])
  if (current) {
    const key = current.approvedAt || current.createdAt || now
    entries.push([`plan:${key}`, { ...current, endedAt: now }])
  }
  return entries
}

const WEEKS = 12
const LIFTS = 6

/** The progress page's charts. */
export function progressOf(data, library, histories, today) {
  const recent = listWorkouts(data, { limit: 100 }).filter((w) => w.date <= today)
  const byId = Object.fromEntries(library.exercises.map((e) => [e.id, e]))
  // Lifts to chart: the plan's exercises first, then the ones you've done most in six months.
  const since = daysBefore(today, 183)
  const inRange = (id) => (histories[id] || []).filter((d) => d.date >= since && d.date <= today)
  const count = (id) => inRange(id).length
  const planned = [
    ...new Set((data.programme?.days || []).flatMap((d) => d.exercises.map((e) => e.ex))),
  ]
  const busiest = library.exercises
    .map((e) => e.id)
    .filter((id) => count(id) >= 4)
    .sort((a, b) => count(b) - count(a))
  const lifts = [...new Set([...planned, ...busiest])]
    .map((id) => ({ id, name: byId[id]?.name || id, series: e1rmSeries(inRange(id)) }))
    .filter((l) => l.series.length >= 2)
    .slice(0, LIFTS)
  return {
    from: lastWeeks(today, WEEKS)[0],
    weeks: weeklyWorkouts(recent, today, WEEKS),
    volume: weeklySetsByMuscle(recent, (id) => byId[id]?.muscle, today, 4),
    muscles: library.muscles,
    lifts,
  }
}

const RECENT_DAYS = 90
export const PLAN_MODES = ['new', 'review', 'revise']

/** What the coach may choose from: your own exercises only if done lately (old gyms' aren't). */
const offered = (library, histories, today, isBuiltIn) => {
  const cutoff = daysBefore(today, RECENT_DAYS)
  return library.exercises.filter(
    (e) => isBuiltIn(e.id) || (histories[e.id] || []).some((d) => d.date >= cutoff)
  )
}

/** What the coach is told after a session (see feedback.mjs): `feedback` is what you said. */
export function feedbackInput(data, library, histories, { date, feedback, isBuiltIn }) {
  if (!data.programme) throw new RangeError('There’s no plan to change yet.')
  const said = String(feedback || '')
    .trim()
    .slice(0, FEEDBACK_MAX)
  if (!said) throw new RangeError('Say or type how it went first.')
  const planned = new Set(data.programme.days.flatMap((d) => d.exercises.map((e) => e.ex)))
  const names = Object.fromEntries(library.exercises.map((e) => [e.id, e.name]))
  const allowed = new Set(offered(library, histories, date, isBuiltIn).map((e) => e.id))
  const exercises = library.exercises
    .filter((e) => allowed.has(e.id) || planned.has(e.id))
    .map((e) => {
      const last = histories[e.id]?.[0]
      return { ...e, last: last ? `${last.date} ${summariseSets(last.sets)}` : '' }
    })
  const workout = data.workouts[date]
  const day = programmeOn(data, date).days.find((d) => d.id === workout.day)
  return {
    profile: data.profile || {},
    exercises,
    plan: data.programme,
    session: sessionText(workout, { day, histories, names }),
    feedback: said,
  }
}

/**
 * What the coach is told about you (the input to planRequestText / the coach route).
 *   new     a fresh programme from your profile and history
 *   review  revise your approved programme in light of how it's going
 *   revise  redo the current draft with your feedback
 * `isBuiltIn(id)` says which exercises come with the app; `runs` are your Strava runs, if any.
 * Throws a RangeError, with a message for you, when there's nothing to go on.
 */
export function coachInput(
  data,
  library,
  histories,
  { mode, feedback = '', runs = [], today, isBuiltIn }
) {
  if (!data.profile) throw new RangeError('Fill in “About you” first.')
  const current = mode === 'review' ? data.programme : mode === 'revise' ? data.draft : null
  if (mode !== 'new' && !current) throw new RangeError('There is no plan to revise.')
  const exercises = offered(library, histories, today, isBuiltIn)
  const workouts = listWorkouts(data, { limit: 100 })
  const historyText = `${summariseHistory({ exercises: library.exercises, histories, workouts, now: Date.parse(`${today}T12:00:00Z`) })}\n\n### Running (from Strava)\n${summariseRuns(runs, today)}`
  return {
    profile: data.profile,
    exercises,
    historyText,
    current,
    feedback: String(feedback || '')
      .trim()
      .slice(0, 2000),
    mode: mode === 'review' ? 'review' : 'new',
  }
}

/**
 * Workouts from an import, cleaned, leaving alone days you've already logged.
 * Returns the workouts to store.
 */
export function importable(data, workouts, knownExercise) {
  return workouts
    .map((w) => cleanWorkout(w, knownExercise))
    .filter((w) => hasSets(w) && !data.workouts[w.date])
}

const PROFILE_FIELDS = { goals: 2000, equipment: 2000, notes: 2000 }

/** Your goals, schedule and equipment, cleaned. */
export function cleanProfile(input = {}) {
  const out = {}
  for (const [f, max] of Object.entries(PROFILE_FIELDS)) {
    out[f] = typeof input[f] === 'string' ? input[f].trim().slice(0, max) : ''
  }
  const n = (v, lo, hi) =>
    Number.isFinite(Number(v)) && v !== '' && v !== null
      ? Math.min(hi, Math.max(lo, Number(v)))
      : null
  out.gymDays = n(input.gymDays, 1, 7) ?? 3
  out.runDays = n(input.runDays, 0, 7) ?? 0
  out.sessionMinutes = n(input.sessionMinutes, 20, 180) ?? 60
  out.bodyweightKg = n(input.bodyweightKg, 30, 250)
  return out
}
