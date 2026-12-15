// Gym storage in Upstash Redis. Keys, per GitHub account id (uid):
//   gym:<uid>:workout:<date>   one day's workout (JSON) — the source of truth
//   gym:<uid>:dates            sorted set of dates with at least one set logged, scored 20261215
//   gym:<uid>:hist:<exercise>  hash date → that day's sets for one exercise (JSON), kept in step
//                              with the workouts so an exercise's history is a single read
//   gym:<uid>:custom           hash id → an exercise you added yourself (JSON)
//   gym:<uid>:notes            hash exercise id → your note on it (machine settings and so on)
//   gym:<uid>:profile          your goals, schedule and equipment, for drafting a programme (JSON)
//   gym:<uid>:programme        the programme you approved (JSON)
//   gym:<uid>:draft            a drafted programme waiting for your approval (JSON)
import { command, transaction } from '@/lib/redis'
import { BUILT_IN, MUSCLES, isBuiltIn } from './library'
import {
  cleanWorkout,
  dateScore,
  exerciseChanges,
  hasSets,
  isExerciseId,
  LIMITS,
} from './workout.mjs'

export { storeConfigured } from '@/lib/redis'

const k = (uid, ...parts) => ['gym', uid, ...parts].join(':')
const NOTE_MAX = 1000

function parse(raw, fallback = null) {
  if (!raw) return fallback
  try {
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

// Upstash returns HGETALL as a flat [field, value, field, value, …] list.
function pairs(flat) {
  const out = []
  for (let i = 0; i + 1 < (flat || []).length; i += 2) out.push([flat[i], flat[i + 1]])
  return out
}

export async function getCustomExercises(uid) {
  return pairs(await command(['HGETALL', k(uid, 'custom')]))
    .map(([, v]) => parse(v))
    .filter(Boolean)
}

/** The built-in exercises, yours, and your notes on them. */
export async function getLibrary(uid) {
  const [custom, notes] = await Promise.all([
    getCustomExercises(uid),
    command(['HGETALL', k(uid, 'notes')]),
  ])
  return {
    exercises: [...BUILT_IN, ...custom],
    notes: Object.fromEntries(pairs(notes)),
    muscles: MUSCLES,
  }
}

/** A check for "is this an exercise in your library", for cleanWorkout. */
async function knownExercises(uid) {
  const custom = new Set((await command(['HKEYS', k(uid, 'custom')])) || [])
  return (id) => isBuiltIn(id) || custom.has(id)
}

export async function addCustomExercise(uid, exercise) {
  await command(['HSETNX', k(uid, 'custom'), exercise.id, JSON.stringify(exercise)])
  return parse(await command(['HGET', k(uid, 'custom'), exercise.id]))
}

export async function setNote(uid, exerciseId, text) {
  if (!isExerciseId(exerciseId)) throw new RangeError('Unknown exercise.')
  const note = String(text ?? '')
    .trim()
    .slice(0, NOTE_MAX)
  if (note) await command(['HSET', k(uid, 'notes'), exerciseId, note])
  else await command(['HDEL', k(uid, 'notes'), exerciseId])
  return note
}

export async function getWorkout(uid, date) {
  return parse(await command(['GET', k(uid, 'workout', date)]))
}

/** The commands that store `workout` in place of `previous`, keeping the indexes in step. */
function writeCommands(uid, workout, previous) {
  const { removed } = exerciseChanges(previous, workout)
  const cmds = removed.map((ex) => ['HDEL', k(uid, 'hist', ex), workout.date])
  if (workout.entries.length) {
    cmds.push(['SET', k(uid, 'workout', workout.date), JSON.stringify(workout)])
  } else {
    cmds.push(['DEL', k(uid, 'workout', workout.date)])
  }
  // Only days with sets count as workouts in your history.
  if (hasSets(workout)) {
    cmds.push(['ZADD', k(uid, 'dates'), dateScore(workout.date), workout.date])
    for (const e of workout.entries.filter((e) => e.sets.length)) {
      const sets = e.sets.map(({ kg, reps }) => ({ kg, reps }))
      cmds.push(['HSET', k(uid, 'hist', e.ex), workout.date, JSON.stringify(sets)])
    }
  } else {
    cmds.push(['ZREM', k(uid, 'dates'), workout.date])
  }
  return cmds
}

/**
 * Save a day's workout. Last write wins by `updated`: a phone that was offline and comes back
 * with an older copy doesn't overwrite a newer one. Returns the copy that is now stored.
 */
export async function putWorkout(uid, input) {
  const workout = cleanWorkout(input, await knownExercises(uid))
  if (!workout) throw new RangeError('Not a workout.')
  const previous = await getWorkout(uid, workout.date)
  if (previous && previous.updated > workout.updated) return previous
  await transaction(writeCommands(uid, workout, previous))
  return workout.entries.length ? workout : null
}

/** Recent workouts, newest first, before `before` (a date) when given. */
export async function listWorkouts(uid, { before, limit = 20 } = {}) {
  const max = before ? `(${dateScore(before)}` : '+inf'
  const n = Math.min(Math.max(1, limit), 100)
  const dates = await command([
    'ZRANGE',
    k(uid, 'dates'),
    max,
    '-inf',
    'BYSCORE',
    'REV',
    'LIMIT',
    0,
    n,
  ])
  if (!dates?.length) return []
  const raw = await command(['MGET', ...dates.map((d) => k(uid, 'workout', d))])
  return raw.map((r) => parse(r)).filter(Boolean)
}

/** Every session of one exercise: [{ date, sets: [{ kg, reps }] }], newest first. */
export async function getExerciseHistory(uid, exerciseId) {
  if (!isExerciseId(exerciseId)) return []
  return pairs(await command(['HGETALL', k(uid, 'hist', exerciseId)]))
    .map(([date, v]) => ({ date, sets: parse(v, []) }))
    .sort((a, b) => (a.date < b.date ? 1 : -1))
}

/** Histories for several exercises at once, as { id: history }. */
export async function getHistories(uid, exerciseIds, { all = false } = {}) {
  const ids = [...new Set(exerciseIds)].filter(isExerciseId).slice(0, all ? 500 : LIMITS.entries)
  const lists = await Promise.all(ids.map((id) => getExerciseHistory(uid, id)))
  return Object.fromEntries(ids.map((id, i) => [id, lists[i]]))
}

/**
 * Store many workouts at once (an import). With `keepExisting`, days that already have a workout
 * are left alone; otherwise each one replaces that day outright. Custom exercises they use must
 * already be in the library. Returns { imported, kept }.
 */
export async function importWorkouts(uid, workouts, { keepExisting = false } = {}) {
  const known = await knownExercises(uid)
  const clean = workouts.map((w) => cleanWorkout(w, known)).filter(hasSets)
  let imported = 0
  // Small batches keep each request well under Upstash's size limits.
  for (let i = 0; i < clean.length; i += 25) {
    const batch = clean.slice(i, i + 25)
    const previous = (await command(['MGET', ...batch.map((w) => k(uid, 'workout', w.date))])).map(
      (r) => parse(r)
    )
    const todo = batch.filter((w, j) => !(keepExisting && previous[j]))
    await transaction(todo.flatMap((w) => writeCommands(uid, w, previous[batch.indexOf(w)])))
    imported += todo.length
  }
  return { imported, kept: clean.length - imported }
}

// Profile and programmes ---------------------------------------------------------------------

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

const getJson = async (key) => parse(await command(['GET', key]))
const setJson = (key, value) =>
  value ? command(['SET', key, JSON.stringify(value)]) : command(['DEL', key])

export const getProfile = (uid) => getJson(k(uid, 'profile'))
export const setProfile = (uid, profile) => setJson(k(uid, 'profile'), profile)
export const getProgramme = (uid) => getJson(k(uid, 'programme'))
export const getDraft = (uid) => getJson(k(uid, 'draft'))
export const setDraft = (uid, draft) => setJson(k(uid, 'draft'), draft)

/** Make the draft your programme. Returns it, or null if there was no draft. */
export async function approveDraft(uid) {
  const draft = await getDraft(uid)
  if (!draft) return null
  const programme = { ...draft, approvedAt: new Date().toISOString() }
  await transaction([
    ['SET', k(uid, 'programme'), JSON.stringify(programme)],
    ['DEL', k(uid, 'draft')],
  ])
  return programme
}
