// Turn a FitNotes CSV export into workouts. Runs in the browser, so the file never leaves your
// device except as the cleaned workouts sent to your account.
//
// FitNotes columns: Date, Exercise, Category, Weight, Weight Unit, Reps, Distance, Distance Unit,
// Time, Comment. Only weight-and-reps sets are imported; cardio rows (distance/time) are skipped.

/** Parse CSV text (RFC 4180: quoted fields, doubled quotes, commas and newlines in quotes). */
export function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  const src = String(text).replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((f) => f !== ''))
}

const LB_TO_KG = 0.45359237
const MUSCLE_BY_CATEGORY = {
  chest: 'chest',
  shoulders: 'shoulders',
  back: 'back',
  biceps: 'biceps',
  triceps: 'triceps',
  legs: 'legs',
  abs: 'core',
  core: 'core',
}

/**
 * Read a FitNotes export.
 * `match(name)` returns the library exercise for a FitNotes exercise name, or null;
 * `custom(name, muscle)` returns the custom exercise to create for a name with no match.
 * Returns { workouts, exercises, newExercises, skipped }:
 *   exercises    FitNotes name → { id, name, sets, isNew }, to show what maps to what
 *   newExercises the custom exercises the workouts need
 */
export function readFitNotes(text, { match, custom }) {
  const [header, ...rows] = parseCsv(text)
  const col = Object.fromEntries((header || []).map((h, i) => [h.trim().toLowerCase(), i]))
  for (const need of ['date', 'exercise', 'weight', 'reps']) {
    if (!(need in col))
      throw new Error('This doesn’t look like a FitNotes export (no “' + need + '” column).')
  }
  const get = (r, name) => (col[name] === undefined ? '' : (r[col[name]] ?? '').trim())

  const exercises = {}
  const newExercises = {}
  const days = new Map() // date → Map(exercise id → sets)
  let skipped = 0
  for (const r of rows) {
    const date = get(r, 'date')
    const name = get(r, 'exercise')
    const reps = Number(get(r, 'reps'))
    let kg = Number(get(r, 'weight') || 0)
    if (/^lb/i.test(get(r, 'weight unit'))) kg *= LB_TO_KG
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !name ||
      !Number.isInteger(reps) ||
      reps < 1 ||
      !(kg >= 0)
    ) {
      skipped++
      continue
    }
    if (!exercises[name]) {
      const hit = match(name)
      const ex = hit || custom(name, MUSCLE_BY_CATEGORY[get(r, 'category').toLowerCase()])
      if (!ex) {
        skipped++
        continue
      }
      if (!hit) newExercises[ex.id] = ex
      exercises[name] = { id: ex.id, name: ex.name, sets: 0, isNew: !hit }
    }
    const id = exercises[name].id
    exercises[name].sets++
    if (!days.has(date)) days.set(date, new Map())
    const day = days.get(date)
    if (!day.has(id)) day.set(id, [])
    const sets = day.get(id)
    const set = { id: `fn${sets.length + 1}`, kg: Math.round(kg * 4) / 4, reps }
    const note = get(r, 'comment')
    if (note) set.note = note
    sets.push(set)
  }

  // Imported days count as older than anything logged here, so they never win over a newer edit.
  const updated = new Date(0).toISOString()
  const workouts = [...days.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, byEx]) => ({
      date,
      entries: [...byEx.entries()].map(([ex, sets]) => ({ ex, sets })),
      updated,
    }))
  return { workouts, exercises, newExercises: Object.values(newExercises), skipped }
}
