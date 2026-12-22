import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  coachInput,
  emptyData,
  historiesOf,
  importable,
  libraryOf,
  listWorkouts,
  pastPlansOf,
  planFor,
  progressOf,
  switchPlan,
} from './derive.mjs'

const day = (date, ex, sets) => ({
  date,
  entries: [{ ex, sets: sets.map(([kg, reps], i) => ({ id: `s${i}x`, kg, reps })) }],
  updated: `${date}T10:00:00.000Z`,
})

function sample() {
  const data = emptyData()
  data.workouts['2026-12-01'] = day('2026-12-01', 'bench-press', [
    [30, 8],
    [30, 8],
  ])
  data.workouts['2026-12-05'] = day('2026-12-05', 'bench-press', [
    [30, 10],
    [30, 10],
  ])
  data.workouts['2026-12-06'] = { date: '2026-12-06', entries: [{ ex: 'lat-pulldown', sets: [] }] }
  data.custom['c-deadlift'] = { id: 'c-deadlift', name: 'Deadlift', muscle: 'back' }
  data.notes['bench-press'] = 'seat 4'
  return data
}
const builtIn = {
  exercises: [
    { id: 'bench-press', name: 'Bench Press', muscle: 'chest' },
    { id: 'lat-pulldown', name: 'Lat Pulldown', muscle: 'back' },
  ],
  muscles: { chest: 'Chest', back: 'Back' },
}

test('the library adds your exercises and notes to the built-in ones', () => {
  const lib = libraryOf(sample(), builtIn)
  assert.deepEqual(
    lib.exercises.map((e) => e.id),
    ['bench-press', 'lat-pulldown', 'c-deadlift']
  )
  assert.equal(lib.notes['bench-press'], 'seat 4')
})

test('only days with sets count, newest first', () => {
  const data = sample()
  assert.deepEqual(
    listWorkouts(data).map((w) => w.date),
    ['2026-12-05', '2026-12-01']
  )
  assert.deepEqual(
    listWorkouts(data, { before: '2026-12-05' }).map((w) => w.date),
    ['2026-12-01']
  )
  assert.deepEqual(
    historiesOf(data)['bench-press'].map((d) => d.date),
    ['2026-12-05', '2026-12-01']
  )
})

test('the plan gives the next day and a target from history', () => {
  const data = sample()
  data.programme = {
    name: 'p',
    days: [
      {
        id: 'a',
        name: 'A',
        exercises: [
          { ex: 'bench-press', sets: 2, repMin: 6, repMax: 10, startKg: 25, incrementKg: 2.5 },
        ],
      },
    ],
    rotation: ['a'],
  }
  const plan = planFor(data, historiesOf(data), '2026-12-10')
  assert.equal(plan.next, 'a')
  // Hit the top of the range at 30 kg last time, so the target goes up.
  assert.equal(plan.session.targets.a['bench-press'].kg, 32.5)
})

test('progress counts recent workouts', () => {
  const data = sample()
  const p = progressOf(data, libraryOf(data, builtIn), historiesOf(data), '2026-12-10')
  assert.equal(
    p.weeks.reduce((n, w) => n + w.count, 0),
    2
  )
})

test('the coach input needs a profile and offers recent custom exercises only', () => {
  const data = sample()
  const lib = libraryOf(data, builtIn)
  const opts = { mode: 'new', today: '2026-12-10', isBuiltIn: (id) => id !== 'c-deadlift' }
  assert.throws(() => coachInput(data, lib, historiesOf(data), opts), /About you/)
  data.profile = { goals: 'chest', gymDays: 3, runDays: 0, sessionMinutes: 60 }
  const input = coachInput(data, lib, historiesOf(data), opts)
  assert.deepEqual(
    input.exercises.map((e) => e.id),
    ['bench-press', 'lat-pulldown']
  )
  assert.match(input.historyText, /Bench Press|bench-press/)
  assert.throws(
    () => coachInput(data, lib, historiesOf(data), { ...opts, mode: 'revise' }),
    /no plan to revise/
  )
})

test('an import leaves days you already logged alone', () => {
  const data = sample()
  const incoming = [
    day('2026-12-01', 'bench-press', [[50, 5]]),
    day('2026-11-20', 'bench-press', [[25, 8]]),
  ]
  assert.deepEqual(
    importable(data, incoming, () => true).map((w) => w.date),
    ['2026-11-20']
  )
})

/** Write records the way the vault does, for plans only. */
function applyPlans(data, entries) {
  const next = { ...data, pastPlans: { ...data.pastPlans } }
  for (const [id, value] of entries) {
    if (id === 'programme') next.programme = value
    else if (value) next.pastPlans[id.slice('plan:'.length)] = value
    else delete next.pastPlans[id.slice('plan:'.length)]
  }
  return next
}

test('a new plan keeps the old one, and going back swaps them', () => {
  const A = { name: 'A', approvedAt: '2026-12-01T10:00:00.000Z' }
  const start = { ...emptyData(), programme: A }
  const onB = applyPlans(
    start,
    switchPlan(start, { name: 'B' }, { now: '2026-12-10T10:00:00.000Z' })
  )
  assert.equal(onB.programme.name, 'B')
  const [past] = pastPlansOf(onB)
  assert.equal(past.programme.name, 'A')
  assert.equal(past.programme.endedAt, '2026-12-10T10:00:00.000Z')

  const now = '2026-12-12T10:00:00.000Z'
  const back = applyPlans(onB, switchPlan(onB, past.programme, { now, from: past.key }))
  assert.deepEqual(back.programme, { name: 'A', approvedAt: now })
  assert.deepEqual(
    pastPlansOf(back).map((p) => p.programme.name),
    ['B']
  )
})

test('the first plan has nothing to keep', () => {
  const entries = switchPlan(emptyData(), { name: 'A' }, { now: '2026-12-10T10:00:00.000Z' })
  assert.deepEqual(
    entries.map(([id]) => id),
    ['programme']
  )
})
