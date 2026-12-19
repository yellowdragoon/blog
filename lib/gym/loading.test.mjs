import { test } from 'node:test'
import assert from 'node:assert/strict'
import { platesFor, warmUps } from './loading.mjs'

test('plates for each side add up to the weight', () => {
  assert.deepEqual(platesFor(20), { side: [], short: 0 })
  assert.deepEqual(platesFor(62.5), { side: [20, 1.25], short: 0 })
  assert.deepEqual(platesFor(100), { side: [25, 15], short: 0 })
  assert.deepEqual(platesFor(35, 10), { side: [10, 2.5], short: 0 })
})

test('a weight the plates cannot make says how far short they fall', () => {
  assert.deepEqual(platesFor(21), { side: [], short: 1 })
  assert.equal(platesFor(15), null)
  assert.equal(platesFor(NaN), null)
})

test('warm-ups climb from the empty bar and stop short of the working weight', () => {
  assert.deepEqual(warmUps(100, { bar: 20 }), [
    { kg: 20, reps: 10 },
    { kg: 50, reps: 8 },
    { kg: 70, reps: 5 },
    { kg: 85, reps: 2 },
  ])
  for (let kg = 20; kg <= 200; kg += 2.5) {
    const sets = [...warmUps(kg, { bar: 20 }), { kg }]
    for (let i = 1; i < sets.length; i++) assert.ok(sets[i].kg > sets[i - 1].kg, `at ${kg}`)
  }
})

test('light weights need little or no warm-up', () => {
  assert.deepEqual(warmUps(20, { bar: 20 }), [])
  assert.deepEqual(warmUps(22.5, { bar: 20 }), [{ kg: 20, reps: 10 }])
  assert.deepEqual(warmUps(0), [])
  assert.deepEqual(warmUps(12, { step: 1 }), [
    { kg: 6, reps: 8 },
    { kg: 9, reps: 4 },
  ])
})
