import { test } from 'node:test'
import assert from 'node:assert/strict'
import { minutesOf, summariseSession } from './summary.mjs'

const at = (iso) => Date.parse(iso).toString(36) + 'abcdef'
const sets = (...pairs) => pairs.map(([kg, reps], i) => ({ id: `s${i}`, kg, reps }))
const plan = { sets: 2, repMin: 8, repMax: 10, startKg: 40, incrementKg: 2.5 }
const day = { id: 'push', exercises: [{ ex: 'bench', ...plan }] }
const workout = (date, s, extra = {}) => ({
  date,
  day: 'push',
  entries: [{ ex: 'bench', sets: s }],
  ...extra,
})

test('a finished session: totals, record, comparison and next time', () => {
  const before = workout('2026-12-10', sets([40, 9], [40, 9]))
  const today = workout('2026-12-14', sets([40, 10], [40, 10]))
  const s = summariseSession(today, {
    histories: { bench: [today, before].map((w) => ({ date: w.date, sets: w.entries[0].sets })) },
    workouts: [today, before],
    day,
  })
  assert.equal(s.complete, true)
  assert.equal(s.sets, 2)
  assert.equal(s.volume, 800)
  assert.deepEqual(s.compare, { date: '2026-12-10', volume: 720, sets: 2 })
  assert.equal(s.records[0].kind, 'reps')
  assert.deepEqual(s.next, [{ ex: 'bench', kg: 42.5, reps: [8, 8], up: 2.5 }])
})

test('a first session has no records and nothing to compare with', () => {
  const today = workout('2026-12-14', sets([40, 8]))
  const s = summariseSession(today, {
    histories: { bench: [{ date: today.date, sets: today.entries[0].sets }] },
    workouts: [today],
    day,
  })
  assert.deepEqual(s.records, [])
  assert.equal(s.compare, null)
  assert.equal(s.complete, false)
})

test('sets on a stand-in count towards finishing the day', () => {
  const today = workout('2026-12-14', sets([40, 8]))
  today.entries.push({ ex: 'dumbbells', for: 'bench', sets: sets([18, 8]) })
  const before = workout('2026-12-10', sets([40, 8], [40, 8]))
  const s = summariseSession(today, { histories: {}, workouts: [today, before], day })
  assert.equal(s.complete, true)
  assert.equal(s.compare, null)
  // The stand-in isn't in the plan, so it has no target for next time.
  assert.deepEqual(
    s.next.map((n) => n.ex),
    ['bench']
  )
})

test('a lighter set for enough reps is a record on estimated one-rep max only', () => {
  const s = summariseSession(workout('2026-12-14', sets([45, 10])), {
    histories: { bench: [{ date: '2026-12-10', sets: sets([50, 3]) }] },
  })
  assert.equal(s.records[0].kind, 'e1rm')
})

test('time comes from when sets were logged, and is left out when unknown', () => {
  const timed = (a, b) => [
    { id: at(a), kg: 1, reps: 1 },
    { id: at(b), kg: 1, reps: 1 },
  ]
  const w = workout('2026-12-14', timed('2026-12-14T18:00:00Z', '2026-12-14T18:52:00Z'))
  assert.equal(minutesOf(w), 52)
  // Filled in a week later, or imported.
  assert.equal(minutesOf({ ...w, date: '2026-12-07' }), null)
  assert.equal(minutesOf(workout('2026-12-14', sets([40, 8], [40, 8]))), null)
})
