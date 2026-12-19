// Workouts and the numbers worked out from them. No I/O here, so it can be tested on its own.
//
// A workout is one day's training:
//   { date: 'YYYY-MM-DD', day?: programme day id, updated,
//     entries: [{ ex: exerciseId, for?: the planned exercise it stands in for, sets: [{ id, kg, reps, note? }] }] }
// Only sets you actually did are stored; an exercise with no sets yet is one you've added to the
// day but not started. Weights are in kg; 0 kg means bodyweight only.

const DATE = /^\d{4}-\d{2}-\d{2}$/
const EXERCISE_ID = /^[a-z0-9][a-z0-9-]{0,79}$/
const SET_ID = /^[A-Za-z0-9_-]{1,40}$/
export const LIMITS = { entries: 40, sets: 50, kg: 1000, reps: 1000, note: 300 }

export function isDate(s) {
  if (typeof s !== 'string' || !DATE.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

export const isExerciseId = (s) => typeof s === 'string' && EXERCISE_ID.test(s)

/** Score used to sort dates in Redis: 2026-12-15 → 20261215. */
export const dateScore = (date) => Number(date.replaceAll('-', ''))

/** Round to the nearest 0.25 kg, the smallest plate step anyone uses. */
export const roundKg = (kg) => Math.round(kg * 4) / 4

function cleanSet(s) {
  if (!s || typeof s !== 'object') return null
  const kg = Number(s.kg)
  const reps = Number(s.reps)
  if (!Number.isFinite(kg) || kg < 0 || kg > LIMITS.kg) return null
  if (!Number.isInteger(reps) || reps < 1 || reps > LIMITS.reps) return null
  const out = { id: SET_ID.test(s.id) ? s.id : null, kg: roundKg(kg), reps }
  if (!out.id) return null
  if (typeof s.note === 'string' && s.note.trim()) out.note = s.note.trim().slice(0, LIMITS.note)
  return out
}

/**
 * The workout as it should be stored, or null if it isn't one.
 * Drops anything malformed and exercises the library doesn't know (per `knownExercise`).
 */
export function cleanWorkout(input, knownExercise = isExerciseId) {
  if (!input || typeof input !== 'object' || !isDate(input.date)) return null
  const seen = new Set()
  const entries = []
  for (const e of Array.isArray(input.entries) ? input.entries : []) {
    if (!e || !isExerciseId(e.ex) || !knownExercise(e.ex) || seen.has(e.ex)) continue
    const sets = (Array.isArray(e.sets) ? e.sets : []).map(cleanSet).filter(Boolean)
    seen.add(e.ex)
    const entry = { ex: e.ex, sets: sets.slice(0, LIMITS.sets) }
    if (isExerciseId(e.for) && e.for !== e.ex) entry.for = e.for
    entries.push(entry)
    if (entries.length === LIMITS.entries) break
  }
  const updated = typeof input.updated === 'string' && !Number.isNaN(Date.parse(input.updated))
  const out = {
    date: input.date,
    entries,
    updated: updated ? input.updated : new Date().toISOString(),
  }
  if (typeof input.day === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(input.day))
    out.day = input.day
  return out
}

/** Estimated one-rep max (Epley). Only trusted up to 12 reps; beyond that it's not a strength set. */
export function e1rm(kg, reps) {
  if (!kg || reps > 12) return null
  return reps === 1 ? kg : Math.round(kg * (1 + reps / 30) * 10) / 10
}

/**
 * Stats for one exercise from its history: [{ date, sets: [{ kg, reps }] }] in any order.
 * `before` (a date) leaves out that day and later, so today's sets don't count as "last time".
 */
export function exerciseStats(history, { before } = {}) {
  const days = history
    .filter((d) => d.sets?.length && (!before || d.date < before))
    .sort((a, b) => (a.date < b.date ? 1 : -1))
  if (!days.length) return { last: null, best: null, sessions: 0 }

  let heaviest = null
  let bestE1rm = null
  let mostVolume = null
  const repBests = {} // reps → heaviest kg lifted for exactly that many reps, then filled down below
  for (const d of days) {
    let volume = 0
    for (const s of d.sets) {
      volume += s.kg * s.reps
      if (!heaviest || s.kg > heaviest.kg || (s.kg === heaviest.kg && s.reps > heaviest.reps)) {
        heaviest = { kg: s.kg, reps: s.reps, date: d.date }
      }
      const est = e1rm(s.kg, s.reps)
      if (est && (!bestE1rm || est > bestE1rm.e1rm)) {
        bestE1rm = { e1rm: est, kg: s.kg, reps: s.reps, date: d.date }
      }
      if (s.reps <= 20 && (!repBests[s.reps] || s.kg > repBests[s.reps].kg)) {
        repBests[s.reps] = { kg: s.kg, date: d.date }
      }
    }
    if (!mostVolume || volume > mostVolume.volume) mostVolume = { volume, date: d.date }
  }
  // A heavier set for more reps also beats a lighter one for fewer: 40 kg × 6 counts at 5 reps too.
  const counts = Object.keys(repBests)
    .map(Number)
    .sort((a, b) => b - a)
  for (let i = 1; i < counts.length; i++) {
    const more = repBests[counts[i - 1]]
    if (more.kg > repBests[counts[i]].kg) repBests[counts[i]] = more
  }
  return {
    last: days[0],
    best: { heaviest, e1rm: bestE1rm, volume: mostVolume, reps: repBests },
    sessions: days.length,
  }
}

/** "40 kg × 8, 8, 7" — a compact summary of a day's sets for one exercise. */
export function summariseSets(sets) {
  if (!sets?.length) return ''
  const groups = []
  for (const s of sets) {
    const g = groups[groups.length - 1]
    if (g && g.kg === s.kg) g.reps.push(s.reps)
    else groups.push({ kg: s.kg, reps: [s.reps] })
  }
  return groups.map((g) => `${g.kg ? `${g.kg} kg` : 'BW'} × ${g.reps.join(', ')}`).join(' · ')
}

/** True if any set was logged that day. */
export const hasSets = (workout) => Boolean(workout?.entries.some((e) => e.sets.length))

/** Which exercises with sets a write adds or drops, to keep the per-exercise history in step. */
export function exerciseChanges(before, after) {
  const done = (w) => (w?.entries || []).filter((e) => e.sets.length).map((e) => e.ex)
  const was = new Set(done(before))
  const now = new Set(done(after))
  return { removed: [...was].filter((ex) => !now.has(ex)), kept: [...now] }
}
