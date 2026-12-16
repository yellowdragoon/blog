import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planRequestText, readPastedPlan } from './coach.js'

const known = (id) => ['bench-press', 'lat-pulldown'].includes(id)
const plan = {
  name: 'Upper focus',
  summary: 's',
  rationale: 'r',
  notes: [],
  days: [
    {
      id: 'upper-a',
      name: 'Upper A',
      focus: 'chest',
      exercises: [
        {
          ex: 'bench-press',
          sets: 3,
          repMin: 6,
          repMax: 10,
          startKg: 40,
          incrementKg: 2.5,
          maxKg: null,
          restSec: 150,
          note: '',
        },
        {
          ex: 'cable-crossover',
          sets: 3,
          repMin: 10,
          repMax: 15,
          startKg: 10,
          incrementKg: 2.5,
          maxKg: null,
          restSec: 90,
          note: '',
        },
      ],
    },
  ],
  rotation: ['upper-a'],
  running: null,
}

test('reads a plan from a reply with prose around a json code block', () => {
  const reply = `Here's your plan.\n\n\`\`\`json\n${JSON.stringify(plan, null, 2)}\n\`\`\`\n\nGood luck!`
  const { programme, skipped } = readPastedPlan(reply, known)
  assert.equal(programme.name, 'Upper focus')
  assert.deepEqual(
    programme.days[0].exercises.map((e) => e.ex),
    ['bench-press']
  )
  assert.deepEqual(skipped, ['cable-crossover'])
  assert.ok(programme.createdAt)
})

test('reads bare JSON too', () => {
  assert.equal(readPastedPlan(JSON.stringify(plan), known).programme.days.length, 1)
})

test('explains what is wrong with a bad paste', () => {
  assert.throws(() => readPastedPlan('no plan here', known), RangeError)
  assert.throws(() => readPastedPlan('{"days": [}', known), /couldn’t be read/)
  assert.throws(() => readPastedPlan('{"days": []}', known), /no days/)
})

test('the copied request carries the rules, the person, and the answer schema', () => {
  const text = planRequestText({
    profile: {
      goals: 'bigger chest',
      gymDays: 3,
      runDays: 2,
      sessionMinutes: 60,
      equipment: 'bench',
    },
    exercises: [{ id: 'bench-press', name: 'Bench Press', muscle: 'chest', equipment: 'barbell' }],
    historyText: 'Workouts per week: 0',
    current: null,
    feedback: '',
    mode: 'new',
  })
  assert.match(text, /double progression/)
  assert.match(text, /Goals: bigger chest/)
  assert.match(text, /bench-press \| Bench Press/)
  const schema = JSON.parse(text.slice(text.indexOf('{', text.indexOf('JSON Schema'))))
  assert.deepEqual(schema.properties.days.items.properties.exercises.items.properties.ex.enum, [
    'bench-press',
  ])
  assert.ok(schema.required.includes('running'))
})
