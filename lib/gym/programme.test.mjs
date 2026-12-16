import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanProgramme, nextDay, nextTarget, cleanRunning } from './programme.mjs'

const plan = { sets: 3, repMin: 8, repMax: 12, startKg: 30, incrementKg: 2.5 }
const day = (date, sets) => ({ date, sets: sets.map(([kg, reps]) => ({ kg, reps })) })

test('starts from the plan when there is no history', () => {
  assert.deepEqual(nextTarget(plan, []), {
    kg: 30,
    reps: [8, 8, 8],
    reason: 'First session on this plan: starting weight from the plan.',
  })
})

test('adds weight once every set reaches the top of the range', () => {
  const t = nextTarget(plan, [
    day('2026-12-10', [
      [30, 12],
      [30, 12],
      [30, 12],
    ]),
  ])
  assert.equal(t.kg, 32.5)
  assert.deepEqual(t.reps, [8, 8, 8])
})

test('warm-up sets at lighter weights do not count', () => {
  const t = nextTarget(plan, [
    day('2026-12-10', [
      [20, 8],
      [30, 12],
      [30, 12],
      [30, 12],
    ]),
  ])
  assert.equal(t.kg, 32.5)
})

test('adds a rep per set inside the range', () => {
  const t = nextTarget(plan, [
    day('2026-12-10', [
      [30, 10],
      [30, 9],
      [30, 8],
    ]),
  ])
  assert.equal(t.kg, 30)
  assert.deepEqual(t.reps, [11, 10, 9])
})

test('repeats the weight after one miss, deloads after two', () => {
  const miss = day('2026-12-10', [
    [30, 8],
    [30, 7],
    [30, 6],
  ])
  const once = nextTarget(plan, [
    miss,
    day('2026-12-07', [
      [30, 9],
      [30, 8],
      [30, 8],
    ]),
  ])
  assert.equal(once.kg, 30)
  const twice = nextTarget(plan, [
    miss,
    day('2026-12-07', [
      [30, 7],
      [30, 6],
      [30, 6],
    ]),
  ])
  assert.equal(twice.kg, 27.5)
  assert.deepEqual(twice.reps, [12, 12, 12])
})

test('fewer sets than planned does not count as hitting the range', () => {
  const t = nextTarget(plan, [
    day('2026-12-10', [
      [30, 12],
      [30, 12],
    ]),
  ])
  assert.equal(t.kg, 30)
})

test('a ramp to one top set means build the sets at that weight, not deload', () => {
  const ramp = (date) =>
    day(date, [
      [35, 8],
      [40, 8],
      [45, 8],
    ])
  const t = nextTarget({ ...plan, startKg: 40 }, [ramp('2026-12-08'), ramp('2026-12-01')])
  assert.equal(t.kg, 45)
  assert.deepEqual(t.reps, [9, 8, 8])
  assert.match(t.reason, /all 3 sets/)
})

test('cleanRunning keeps a short weekly template and drops junk', () => {
  assert.equal(cleanRunning(null), null)
  assert.equal(cleanRunning({ sessions: [] }), null)
  const r = cleanRunning({
    summary: 'Two runs a week.',
    sessions: [
      { name: 'Easy', kind: 'easy', minutes: 30.4, description: 'Conversational pace.' },
      { name: 'Odd', kind: 'sprint', minutes: 500 },
    ],
  })
  assert.deepEqual(r.sessions[0], {
    name: 'Easy',
    kind: 'easy',
    minutes: 30,
    description: 'Conversational pace.',
  })
  assert.equal(r.sessions[1].kind, 'easy')
  assert.equal(r.sessions[1].minutes, 180)
})

test('stops at the heaviest dumbbell', () => {
  const db = { ...plan, incrementKg: 2, maxKg: 20 }
  const t = nextTarget(db, [
    day('2026-12-10', [
      [20, 12],
      [20, 12],
      [20, 12],
    ]),
  ])
  assert.equal(t.kg, 20)
  assert.match(t.reason, /heaviest/)
})

test('bodyweight exercises progress by reps', () => {
  const bw = { sets: 3, repMin: 5, repMax: 10, startKg: 0, incrementKg: 2.5 }
  const t = nextTarget(bw, [
    day('2026-12-10', [
      [0, 6],
      [0, 5],
      [0, 5],
    ]),
  ])
  assert.deepEqual(t, { kg: 0, reps: [7, 6, 6], reason: 'Add a rep to each set.' })
})

test('cleanProgramme keeps valid days and exercises and clamps numbers', () => {
  const p = cleanProgramme(
    {
      name: 'Upper focus',
      days: [
        {
          id: 'Upper A',
          name: 'Upper A',
          exercises: [
            {
              ex: 'barbell-bench-press',
              sets: 30,
              repMin: 6,
              repMax: 4,
              startKg: 31.3,
              incrementKg: 2.5,
            },
            { ex: 'not-in-library', sets: 3, repMin: 8, repMax: 12 },
          ],
        },
        { id: 'empty', exercises: [] },
      ],
      rotation: ['upper-a', 'nope'],
    },
    (ex) => ex !== 'not-in-library'
  )
  assert.equal(p.days.length, 1)
  assert.equal(p.days[0].id, 'upper-a')
  assert.deepEqual(p.days[0].exercises[0], {
    ex: 'barbell-bench-press',
    sets: 10,
    repMin: 6,
    repMax: 6,
    startKg: 31.25,
    incrementKg: 2.5,
    restSec: 120,
    note: '',
  })
  assert.deepEqual(p.rotation, ['upper-a'])
  assert.equal(cleanProgramme({ days: [] }), null)
})

test('nextDay follows the rotation from the last day trained', () => {
  const p = { rotation: ['upper-a', 'lower', 'upper-b'] }
  assert.equal(nextDay(p, []), 'upper-a')
  assert.equal(nextDay(p, [{ day: 'lower' }, { day: 'upper-a' }]), 'upper-b')
  assert.equal(nextDay(p, [{}, { day: 'upper-b' }]), 'upper-a')
})
