import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  e1rmSeries,
  lastWeeks,
  weekOf,
  weeklySetsByMuscle,
  weeklyWorkouts,
  workingSets,
} from './progress.mjs'

const set = (kg, reps) => ({ kg, reps })

test('weeks start on Monday', () => {
  assert.equal(weekOf('2026-12-15'), '2026-12-14') // Tuesday
  assert.equal(weekOf('2026-12-14'), '2026-12-14') // Monday
  assert.equal(weekOf('2026-12-13'), '2026-12-07') // Sunday
  assert.deepEqual(lastWeeks('2026-12-15', 3), ['2026-11-30', '2026-12-07', '2026-12-14'])
})

test('weeklyWorkouts counts days with sets, per week', () => {
  const w = (date, sets = [set(10, 5)]) => ({ date, entries: [{ ex: 'a', sets }] })
  const out = weeklyWorkouts(
    [w('2026-12-15'), w('2026-12-14'), w('2026-12-08'), w('2026-12-09', []), w('2026-01-01')],
    '2026-12-15',
    3
  )
  assert.deepEqual(out, [
    { week: '2026-11-30', count: 0 },
    { week: '2026-12-07', count: 1 },
    { week: '2026-12-14', count: 2 },
  ])
})

test('workingSets ignores ramp-up sets', () => {
  assert.equal(workingSets([set(20, 8), set(30, 8), set(40, 8), set(40, 7)]), 2)
  assert.equal(workingSets([set(0, 10), set(0, 8)]), 2)
})

test('weeklySetsByMuscle averages working sets over the weeks', () => {
  const muscle = { bench: 'chest', curl: 'biceps' }
  const workouts = [
    {
      date: '2026-12-15',
      entries: [
        { ex: 'bench', sets: [set(20, 8), set(40, 8), set(40, 8)] },
        { ex: 'curl', sets: [set(8, 10)] },
      ],
    },
    {
      date: '2026-12-08',
      entries: [
        { ex: 'bench', sets: [set(40, 8), set(40, 8)] },
        { ex: 'mystery', sets: [set(5, 5)] },
      ],
    },
    { date: '2026-10-01', entries: [{ ex: 'bench', sets: [set(40, 8)] }] },
  ]
  assert.deepEqual(
    weeklySetsByMuscle(workouts, (id) => muscle[id], '2026-12-15', 2),
    {
      chest: 2,
      biceps: 0.5,
      other: 0.5,
    }
  )
})

test('e1rmSeries takes the best set per session, oldest first', () => {
  const out = e1rmSeries([
    { date: '2026-12-08', sets: [set(40, 8), set(45, 3)] },
    { date: '2026-12-01', sets: [set(40, 5)] },
    { date: '2026-11-01', sets: [set(10, 20)] },
  ])
  assert.deepEqual(
    out.map((p) => [p.date, p.e1rm]),
    [
      ['2026-12-01', 46.7],
      ['2026-12-08', 50.7],
    ]
  )
})
