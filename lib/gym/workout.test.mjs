import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanWorkout,
  e1rm,
  exerciseChanges,
  exerciseStats,
  isDate,
  summariseSets,
} from './workout.mjs'

test('accepts only real calendar dates', () => {
  assert.equal(isDate('2026-12-15'), true)
  assert.equal(isDate('2026-02-30'), false)
  assert.equal(isDate('2026-1-5'), false)
  assert.equal(isDate(20261215), false)
})

test('cleanWorkout keeps good sets and drops junk', () => {
  const w = cleanWorkout(
    {
      date: '2026-12-15',
      entries: [
        { ex: 'barbell-bench-press', sets: [{ id: 'a', kg: 40.1, reps: 8, note: '  easy ' }] },
        { ex: 'barbell-bench-press', sets: [{ id: 'dup', kg: 40, reps: 8 }] },
        { ex: 'Bad Id!', sets: [{ id: 'b', kg: 10, reps: 5 }] },
        {
          ex: 'leg-curl',
          sets: [
            { id: 'c', kg: -5, reps: 5 },
            { id: 'd', kg: 30, reps: 2.5 },
          ],
        },
        {
          ex: 'push-up',
          sets: [
            { id: 'e', kg: 0, reps: 20 },
            { kg: 0, reps: 10 },
          ],
        },
      ],
    },
    (ex) => ex !== 'unknown'
  )
  assert.deepEqual(w.entries, [
    { ex: 'barbell-bench-press', sets: [{ id: 'a', kg: 40, reps: 8, note: 'easy' }] },
    { ex: 'leg-curl', sets: [] },
    { ex: 'push-up', sets: [{ id: 'e', kg: 0, reps: 20 }] },
  ])
  assert.ok(w.updated)
  assert.equal(w.day, undefined)
  assert.equal(cleanWorkout({ date: '2026-12-15', day: 'upper-a', entries: [] }).day, 'upper-a')
  assert.equal(cleanWorkout({ date: '2026-12-15', day: 'Bad Day!', entries: [] }).day, undefined)
})

test('cleanWorkout drops exercises the library does not know', () => {
  const w = cleanWorkout(
    { date: '2026-12-15', entries: [{ ex: 'mystery', sets: [{ id: 'a', kg: 1, reps: 1 }] }] },
    (ex) => ex !== 'mystery'
  )
  assert.deepEqual(w.entries, [])
  assert.equal(cleanWorkout({ date: 'today' }), null)
})

test('e1rm uses Epley and ignores high-rep sets', () => {
  assert.equal(e1rm(100, 1), 100)
  assert.equal(e1rm(60, 8), 76)
  assert.equal(e1rm(20, 15), null)
  assert.equal(e1rm(0, 10), null)
})

test('exerciseStats finds last session and bests, ignoring today', () => {
  const history = [
    {
      date: '2026-12-01',
      sets: [
        { kg: 40, reps: 8 },
        { kg: 40, reps: 8 },
      ],
    },
    {
      date: '2026-12-08',
      sets: [
        { kg: 42.5, reps: 6 },
        { kg: 40, reps: 10 },
      ],
    },
    { date: '2026-12-15', sets: [{ kg: 50, reps: 5 }] },
  ]
  const s = exerciseStats(history, { before: '2026-12-15' })
  assert.equal(s.sessions, 2)
  assert.equal(s.last.date, '2026-12-08')
  assert.deepEqual(s.best.heaviest, { kg: 42.5, reps: 6, date: '2026-12-08' })
  assert.equal(s.best.e1rm.kg, 40) // 40×10 ≈ 53.3 beats 42.5×6 = 51
  assert.equal(s.best.volume.date, '2026-12-08')
  assert.deepEqual(s.best.reps[8], { kg: 40, date: '2026-12-01' })
  assert.deepEqual(s.best.reps[6], { kg: 42.5, date: '2026-12-08' })
  assert.deepEqual(exerciseStats([]), { last: null, best: null, sessions: 0 })
})

test('a heavier set for more reps counts at fewer reps too', () => {
  const history = [
    { date: '2026-12-01', sets: [{ kg: 37.5, reps: 5 }] },
    { date: '2026-12-08', sets: [{ kg: 40, reps: 6 }] },
  ]
  const { reps } = exerciseStats(history).best
  assert.deepEqual(reps[5], { kg: 40, date: '2026-12-08' })
  assert.deepEqual(reps[6], { kg: 40, date: '2026-12-08' })
})

test('summariseSets groups runs of the same weight', () => {
  const sets = [
    { kg: 40, reps: 8 },
    { kg: 40, reps: 7 },
    { kg: 35, reps: 10 },
    { kg: 0, reps: 12 },
  ]
  assert.equal(summariseSets(sets), '40 kg × 8, 7 · 35 kg × 10 · BW × 12')
})

test('exerciseChanges reports dropped exercises', () => {
  const set = [{ kg: 1, reps: 1 }]
  const before = {
    entries: [
      { ex: 'a', sets: set },
      { ex: 'b', sets: set },
      { ex: 'd', sets: set },
    ],
  }
  const after = {
    entries: [
      { ex: 'b', sets: set },
      { ex: 'c', sets: set },
      { ex: 'd', sets: [] },
    ],
  }
  assert.deepEqual(exerciseChanges(before, after), { removed: ['a', 'd'], kept: ['b', 'c'] })
  assert.deepEqual(exerciseChanges(null, after), { removed: [], kept: ['b', 'c'] })
})
