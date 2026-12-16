import { test } from 'node:test'
import assert from 'node:assert/strict'
import { draftWithGroq } from './coach.js'
import { planRequestText, readPastedPlan } from './coach-prompt.mjs'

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

const input = {
  profile: {
    goals: 'bigger chest',
    gymDays: 3,
    runDays: 2,
    sessionMinutes: 60,
    equipment: 'bench',
  },
  exercises: [
    { id: 'bench-press', name: 'Bench Press', muscle: 'chest', equipment: 'barbell' },
    { id: 'lat-pulldown', name: 'Lat Pulldown', muscle: 'back', equipment: 'cable' },
  ],
  historyText: 'Workouts per week: 0',
  current: null,
  feedback: '',
  mode: 'new',
}
const env = { GROQ_API_KEY: 'k' }
const reply = (status, body) => async (url, init) => {
  reply.last = { url, init: { ...init, body: JSON.parse(init.body) } }
  return new Response(JSON.stringify(body), { status })
}

test('the Groq coach sends the request and reads the plan out of the reply', async () => {
  const content = `Plan below.\n\`\`\`json\n${JSON.stringify(plan)}\n\`\`\``
  const fetch = reply(200, { choices: [{ finish_reason: 'stop', message: { content } }] })
  const programme = await draftWithGroq(input, { env, fetch })
  assert.equal(programme.name, 'Upper focus')
  assert.deepEqual(
    programme.days[0].exercises.map((e) => e.ex),
    ['bench-press']
  )
  assert.equal(reply.last.url, 'https://api.groq.com/openai/v1/chat/completions')
  assert.equal(reply.last.init.headers.Authorization, 'Bearer k')
  assert.equal(reply.last.init.body.model, 'openai/gpt-oss-120b')
  assert.match(reply.last.init.body.messages[0].content, /double progression/)
  assert.match(reply.last.init.body.messages[1].content, /JSON Schema/)
})

test('the Groq coach explains rate limits, refusals and unreadable replies', async () => {
  await assert.rejects(
    draftWithGroq(input, { env, fetch: reply(429, { error: { message: 'slow down' } }) }),
    (e) => e.expose && e.status === 429 && /rate limit/.test(e.message)
  )
  await assert.rejects(
    draftWithGroq(input, { env, fetch: reply(400, { error: { message: 'bad model' } }) }),
    /\(400\): bad model/
  )
  await assert.rejects(
    draftWithGroq(input, {
      env,
      fetch: reply(200, { choices: [{ finish_reason: 'length', message: { content: '{' } }] }),
    }),
    /cut short/
  )
  await assert.rejects(
    draftWithGroq(input, {
      env,
      fetch: reply(200, { choices: [{ finish_reason: 'stop', message: { content: 'no plan' } }] }),
    }),
    (e) => e.expose && /couldn’t be read/.test(e.message)
  )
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
