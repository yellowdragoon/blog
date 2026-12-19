import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alternatives, standIn, swapEntries } from './swap.mjs'
import { cleanWorkout } from './workout.mjs'

const ex = (id, muscle, equipment = 'dumbbell') => ({ id, name: id, muscle, equipment })
const library = [
  ex('barbell-bench-press', 'chest', 'barbell'),
  ex('dumbbell-bench-press', 'chest'),
  ex('incline-dumbbell-press', 'chest'),
  ex('machine-chest-fly', 'chest', 'machine'),
  ex('leg-curl', 'legs', 'machine'),
]
const ids = (list) => list.map((e) => e.id)
const set = (id, kg, reps) => ({ id, kg, reps })

test('the same movement comes first, the ones you do most at the top', () => {
  const { same, muscle } = alternatives(library[0], library, {
    exclude: new Set(),
    histories: { 'incline-dumbbell-press': [{}, {}] },
  })
  assert.deepEqual(ids(same), ['incline-dumbbell-press', 'dumbbell-bench-press'])
  assert.deepEqual(ids(muscle), ['machine-chest-fly'])
})

test('exercises already in the day are not offered', () => {
  const { same } = alternatives(library[0], library, {
    exclude: new Set(['dumbbell-bench-press']),
  })
  assert.deepEqual(ids(same), ['incline-dumbbell-press'])
})

test('an untouched exercise is replaced where it stands, and can be swapped back', () => {
  const day = [
    { ex: 'a', sets: [] },
    { ex: 'b', sets: [] },
    { ex: 'c', sets: [] },
  ]
  const swapped = swapEntries(day, 'b', 'x')
  assert.deepEqual(swapped[1], { ex: 'x', sets: [], for: 'b' })
  // Swapping again still stands in for the planned one.
  assert.deepEqual(swapEntries(swapped, 'x', 'y')[1], { ex: 'y', sets: [], for: 'b' })
  assert.deepEqual(swapEntries(swapped, 'x', 'b'), day)
})

test('logged sets stay, and the stand-in covers what is left', () => {
  const day = [
    { ex: 'a', sets: [set('s1', 40, 8)] },
    { ex: 'b', sets: [] },
  ]
  const swapped = swapEntries(day, 'a', 'x')
  assert.deepEqual(
    swapped.map((e) => e.ex),
    ['a', 'x', 'b']
  )
  assert.deepEqual(swapEntries(swapped, 'x', 'a'), day)
  const plan = { ex: 'a', sets: 3, repMin: 8, repMax: 12, startKg: 40, incrementKg: 2.5 }
  assert.equal(standIn(plan, { exercise: library[1], done: 1 }).target.reps.length, 2)
})

test('the weight comes from your history with the stand-in, never from the planned exercise', () => {
  const plan = { ex: 'a', sets: 2, repMin: 8, repMax: 10, startKg: 60, incrementKg: 2.5, maxKg: 99 }
  assert.equal(standIn(plan, { exercise: library[1] }).target.kg, null)
  const history = [{ date: '2026-12-01', sets: [set('1', 20, 10), set('2', 20, 10)] }]
  assert.equal(standIn(plan, { exercise: library[1], history }).target.kg, 21)
  // The heaviest dumbbell is 20 kg.
  assert.equal(standIn(plan, { exercise: library[1], history, maxKg: 20 }).target.kg, 20)
})

test('a workout keeps what each entry stands in for', () => {
  const w = cleanWorkout({
    date: '2026-12-01',
    entries: [
      { ex: 'x', sets: [], for: 'a' },
      { ex: 'y', sets: [], for: 'Not an id!' },
    ],
  })
  assert.equal(w.entries[0].for, 'a')
  assert.equal('for' in w.entries[1], false)
})
