// A copy of your data in a file you keep, and putting one back. No I/O here, so it can be tested
// on its own. The file is readable: it's the one copy that doesn't need your key.
import { cleanProfile } from './derive.mjs'
import { cleanProgramme } from './programme.mjs'
import { cleanWorkout, hasSets } from './workout.mjs'

const FORMAT = 'gym-backup'
const VERSION = 1

/** The backup file's contents. `now` is an ISO time. */
export function makeBackup(data, now) {
  const { workouts, custom, notes, profile, programme, pastPlans } = data
  const body = { workouts, custom, notes, profile, programme, pastPlans }
  return JSON.stringify({ format: FORMAT, version: VERSION, createdAt: now, ...body }, null, 2)
}

const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x)

/**
 * Read a backup file into records for the vault: { createdAt, records: [[id, value]] }. Everything
 * is cleaned as if it were new. `cleanExercise` cleans one of your own exercises and `isBuiltIn(id)`
 * knows the app's. Throws a RangeError, with a message for you, if it isn't a backup.
 */
export function readBackup(text, { cleanExercise, isBuiltIn }) {
  let file = null
  try {
    file = JSON.parse(text)
  } catch {
    // Not JSON: the check below says so.
  }
  if (!isObject(file) || file.format !== FORMAT)
    throw new RangeError('That isn’t a backup from this app.')
  if (file.version !== VERSION)
    throw new RangeError('That backup is from a newer version of the app. Reload and try again.')

  const part = (name) => (isObject(file[name]) ? file[name] : {})
  const custom = Object.values(part('custom')).map(cleanExercise).filter(Boolean)
  const customIds = new Set(custom.map((e) => e.id))
  const known = (id) => isBuiltIn(id) || customIds.has(id)

  const records = custom.map((e) => [`custom:${e.id}`, e])
  for (const w of Object.values(part('workouts'))) {
    const clean = cleanWorkout(w, known)
    if (hasSets(clean)) records.push([`workout:${clean.date}`, clean])
  }
  for (const [id, note] of Object.entries(part('notes'))) {
    if (known(id) && typeof note === 'string' && note.trim())
      records.push([`note:${id}`, note.trim().slice(0, 1000)])
  }
  if (isObject(file.profile)) records.push(['profile', cleanProfile(file.profile)])
  const programme = cleanProgramme(file.programme, known)
  if (programme) records.push(['programme', programme])
  for (const [key, plan] of Object.entries(part('pastPlans'))) {
    const clean = cleanProgramme(plan, known)
    if (clean && typeof plan.endedAt === 'string' && !Number.isNaN(Date.parse(key)))
      records.push([`plan:${key}`, { ...clean, endedAt: plan.endedAt }])
  }
  return {
    createdAt: typeof file.createdAt === 'string' ? file.createdAt : null,
    records,
  }
}

const cell = (v) => {
  const s = String(v ?? '')
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

/** Every set as a spreadsheet row, oldest first. `byId` is the exercise library by id. */
export function setsCsv(data, byId) {
  const rows = [['Date', 'Exercise', 'Muscle', 'Set', 'Weight (kg)', 'Reps', 'Note']]
  const days = Object.values(data.workouts).sort((a, b) => (a.date < b.date ? -1 : 1))
  for (const w of days) {
    for (const e of w.entries) {
      const exercise = byId[e.ex]
      e.sets.forEach((s, i) =>
        rows.push([
          w.date,
          exercise?.name || e.ex,
          exercise?.muscle || '',
          i + 1,
          s.kg,
          s.reps,
          s.note,
        ])
      )
    }
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}
