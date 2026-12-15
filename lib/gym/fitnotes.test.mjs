import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv, readFitNotes } from './fitnotes.mjs'

const HEADER = 'Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time,Comment'

test('parseCsv handles quotes, commas and CRLF', () => {
  assert.deepEqual(parseCsv('a,"b, c","say ""hi"""\r\n1,,"x\ny"\n'), [
    ['a', 'b, c', 'say "hi"'],
    ['1', '', 'x\ny'],
  ])
})

test('readFitNotes groups sets by day and exercise, keeping notes', () => {
  const csv = [
    HEADER,
    '2024-04-25,Flat Barbell Bench Press,Chest,20.0,kgs,6,,,,""',
    '2024-04-25,Pull Up,Back,0.0,kgs,6,,,,"With band, blue"',
    '2024-04-25,Flat Barbell Bench Press,Chest,42.5,kgs,1,,,,""',
    '2024-04-30,Mystery Machine,Legs,100,lbs,5,,,,""',
    '2024-04-30,Treadmill,Cardio,,,,5.0,km,30:00,""',
  ].join('\n')
  const library = { 'flat barbell bench press': 'barbell-bench-press', 'pull up': 'pull-up' }
  const out = readFitNotes(csv, {
    match: (name) =>
      library[name.toLowerCase()] ? { id: library[name.toLowerCase()], name } : null,
    custom: (name, muscle) => ({ id: 'c-mystery-machine', name, muscle }),
  })
  assert.equal(out.skipped, 1)
  assert.deepEqual(out.workouts[0].entries, [
    {
      ex: 'barbell-bench-press',
      sets: [
        { id: 'fn1', kg: 20, reps: 6 },
        { id: 'fn2', kg: 42.5, reps: 1 },
      ],
    },
    { ex: 'pull-up', sets: [{ id: 'fn1', kg: 0, reps: 6, note: 'With band, blue' }] },
  ])
  assert.deepEqual(out.workouts[1].entries, [
    { ex: 'c-mystery-machine', sets: [{ id: 'fn1', kg: 45.25, reps: 5 }] },
  ])
  assert.deepEqual(out.newExercises, [
    { id: 'c-mystery-machine', name: 'Mystery Machine', muscle: 'legs' },
  ])
  assert.equal(out.exercises['Flat Barbell Bench Press'].sets, 2)
})

test('readFitNotes refuses files that are not FitNotes exports', () => {
  assert.throws(() => readFitNotes('name,score\na,1', { match: () => null, custom: () => null }))
})
