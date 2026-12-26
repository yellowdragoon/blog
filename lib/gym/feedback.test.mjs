import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answerFeedback, cleanFeedbackInput, transcribe } from './coach.js'
import { emptyData, feedbackInput, historiesOf, planFor, switchPlan } from './derive.mjs'
import {
  adjustmentRecords,
  applyChanges,
  cleanAnswer,
  feedbackRequest,
  programmeOn,
  readAnswer,
} from './feedback.mjs'
import { cleanProgramme, nextTarget } from './programme.mjs'

const D = '2026-12-10'
const item = (ex, more) => ({
  ex,
  sets: 3,
  repMin: 6,
  repMax: 8,
  startKg: 60,
  incrementKg: 2.5,
  restSec: 150,
  note: '',
  ...more,
})
const programme = cleanProgramme({
  name: 'Base',
  approvedAt: '2026-12-01T09:00:00.000Z',
  createdAt: '2026-12-01T09:00:00.000Z',
  days: [
    { id: 'push', name: 'Push', exercises: [item('bench'), item('shoulder', { startKg: 35 })] },
    { id: 'pull', name: 'Pull', exercises: [item('row', { maxKg: 50 })] },
  ],
})
const names = { bench: 'Bench Press', shoulder: 'Shoulder Press', db: 'Dumbbell Press', row: 'Row' }
const history = { db: 20 }
const ctx = {
  names,
  known: (id) => id in names,
  lastKg: (id) => history[id] ?? null,
  stepOf: (id) => (id === 'db' ? 1 : 2.5),
  date: D,
}
const blank = {
  ex: null,
  newEx: null,
  kg: null,
  sets: null,
  repMin: null,
  repMax: null,
  incrementKg: null,
  restSec: null,
  note: null,
  why: 'because',
}
const c = (action, day, more) => ({ ...blank, action, day, ...more })
const dayOf = (p, id) => p.days.find((d) => d.id === id)

const sets = (kg, ...reps) => reps.map((r, i) => ({ id: `s${i}`, kg, reps: r }))
function sample() {
  const data = emptyData()
  data.programme = programme
  data.profile = { goals: 'chest' }
  data.workouts['2026-12-06'] = {
    date: '2026-12-06',
    day: 'push',
    entries: [{ ex: 'bench', sets: sets(60, 7, 7, 7) }],
  }
  data.workouts[D] = {
    date: D,
    day: 'push',
    entries: [{ ex: 'bench', sets: sets(60, 8, 8, 8) }],
  }
  return data
}
const store = (data, records) => ({ ...data, ...Object.fromEntries(records) })
const targets = (data, date) => planFor(data, historiesOf(data), date)

test('a weight from the coach is used once, for the next session', () => {
  const { programme: p, results } = applyChanges(
    programme,
    [c('weight', 'push', { ex: 'bench', kg: 65 })],
    ctx
  )
  assert.equal(results[0].text, 'Bench Press: 65 kg next time')
  const bench = dayOf(p, 'push').exercises[0]
  const today = { date: D, sets: sets(60, 8, 8, 8) }
  assert.equal(nextTarget(bench, [today]).kg, 65)
  // After that session the app progresses from what was lifted, as usual.
  assert.equal(nextTarget(bench, [{ date: '2026-12-14', sets: sets(65, 8, 8, 8) }, today]).kg, 67.5)
  // It survives being stored, and can't go past what the kit allows.
  assert.deepEqual(cleanProgramme(p).days[0].exercises[0].next, { kg: 65, after: D })
  const row = applyChanges(programme, [c('weight', 'pull', { ex: 'row', kg: 70 })], ctx)
  assert.equal(dayOf(row.programme, 'pull').exercises[0].next.kg, 50)
})

test('swapping keeps the place, sets and reps, and the rest of the plan', () => {
  const { programme: p, results } = applyChanges(
    programme,
    [c('swap', 'push', { ex: 'bench', newEx: 'db', kg: 22 })],
    ctx
  )
  const [first, second] = dayOf(p, 'push').exercises
  assert.equal(first.ex, 'db')
  assert.equal(first.sets, 3)
  assert.equal(first.startKg, 22)
  assert.equal(first.maxKg, undefined)
  assert.equal(first.incrementKg, 1)
  assert.deepEqual(second, programme.days[0].exercises[1])
  assert.deepEqual(p.days[1], programme.days[1])
  assert.match(results[0].text, /Swap Bench Press for Dumbbell Press: 3 × 6–8, starting at 22 kg/)
})

test('changes that don’t fit are left out, not guessed at', () => {
  const bad = [
    c('swap', 'push', { ex: 'bench', newEx: 'shoulder', kg: 30 }), // already in the day
    c('swap', 'push', { ex: 'row', newEx: 'db', kg: 20 }), // not in that day
    c('add', 'pull', { newEx: 'made-up', kg: 20 }),
    c('add', 'pull', { newEx: 'bench' }), // no weight and never done
    c('remove', 'pull', { ex: 'row' }), // would leave the day empty
    c('edit', 'push', { ex: 'bench', sets: 3 }), // no difference
    c('weight', 'nowhere', { ex: 'bench', kg: 60 }),
  ]
  const { programme: p, results } = applyChanges(programme, bad, ctx)
  assert.deepEqual(
    results,
    bad.map(() => null)
  )
  assert.deepEqual(p.days, programme.days)
})

test('you can turn down some changes, and edits say what differs', () => {
  const changes = [
    c('edit', 'push', { ex: 'bench', sets: 4, repMax: 10 }),
    c('remove', 'push', { ex: 'shoulder' }),
    c('add', 'pull', { newEx: 'db' }), // no weight: from history
  ]
  const { programme: p, results } = applyChanges(programme, changes, { ...ctx, skip: new Set([1]) })
  assert.equal(results[0].text, 'Bench Press: 3 → 4 sets, 6–8 → 6–10 reps')
  assert.equal(dayOf(p, 'push').exercises.length, 2)
  assert.equal(dayOf(p, 'pull').exercises[1].startKg, 20)
})

test('today keeps the plan it was done under; undo goes back past every change', () => {
  const data = sample()
  const adjust = (d, change) => {
    const { programme: next } = applyChanges(d.programme, [change], ctx)
    return store(d, adjustmentRecords(d, { programme: next, date: D, said: 'x', changes: ['y'] }))
  }
  const once = adjust(data, c('swap', 'push', { ex: 'bench', newEx: 'db', kg: 22 }))
  const twice = adjust(once, c('weight', 'push', { ex: 'shoulder', kg: 40 }))
  assert.equal(programmeOn(twice, D).days[0].exercises[0].ex, 'bench')
  assert.equal(programmeOn(twice, '2026-12-14').days[0].exercises[0].ex, 'db')
  assert.deepEqual(twice.undo.programme, programme)
  assert.equal(twice.programme.adjusted.length, 2)
  const today = targets(twice, D)
  assert.equal(today.session.targets.push.bench.kg, 60)
  assert.equal(today.upcoming.push.shoulder.kg, 40)
  assert.equal(targets(twice, '2026-12-14').session.targets.push.db.kg, 22)
  // A new plan has nothing to undo.
  const now = '2026-12-11T09:00:00.000Z'
  const fresh = store(twice, switchPlan(twice, { ...programme, name: 'New' }, { now }))
  assert.equal(fresh.undo, null)
})

const library = {
  exercises: Object.entries(names).map(([id, name]) => ({
    id,
    name,
    muscle: 'chest',
    equipment: 'barbell',
  })),
}
const input = () => {
  const data = sample()
  return feedbackInput(data, library, historiesOf(data), {
    date: D,
    feedback: ' bench was easy ',
    isBuiltIn: () => true,
  })
}

test('the coach sees the session, what comes next and what was said', () => {
  const text = feedbackRequest(cleanFeedbackInput(JSON.parse(JSON.stringify(input()))))
  assert.match(text, /Bench Press \(bench\)\n {2}Planned: 3 × 6–8\n {2}Done: 60 kg × 8, 8, 8/)
  assert.match(text, /Before: 2026-12-06 60 kg × 7, 7, 7/)
  assert.match(text, /will set next time: 62.5 kg/)
  assert.match(text, /Shoulder Press \(shoulder\): planned but not done/)
  assert.match(text, /What they said about it\nbench was easy$/)
})

test('feedback needs a plan and something said', () => {
  assert.throws(() => cleanFeedbackInput({}), RangeError)
  assert.throws(() => cleanFeedbackInput({ ...input(), feedback: ' ' }), /Say or type/)
})

const env = { GROQ_API_KEY: 'k' }
const groq = (body, status = 200) => {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(body), { status })
  }
  return { calls, fetch }
}

test('reads the coach’s answer from Groq', async () => {
  const answer = { reply: 'Good.', changes: [c('weight', 'push', { ex: 'bench', kg: 65 })] }
  const content = `Sure.\n\`\`\`json\n${JSON.stringify(answer)}\n\`\`\``
  const { fetch } = groq({ choices: [{ finish_reason: 'stop', message: { content } }] })
  assert.deepEqual(await answerFeedback(cleanFeedbackInput(input()), { env, fetch }), answer)
  const bad = groq({ choices: [{ finish_reason: 'stop', message: { content: 'Nice work!' } }] })
  await assert.rejects(
    answerFeedback(cleanFeedbackInput(input()), { env, fetch: bad.fetch }),
    (e) => e.expose && /couldn’t be read/.test(e.message)
  )
})

test('an answer with junk in it is tidied', () => {
  assert.throws(() => readAnswer('{"reply":"hi"}'), RangeError)
  const { changes } = cleanAnswer({
    changes: [null, { action: 'explode', day: 'push' }, c('add', 'push', { kg: '20' })],
  })
  assert.equal(changes.length, 1)
  assert.equal(changes[0].kg, 20)
})

test('a recording is sent to Groq with the exercise names', async () => {
  const { calls, fetch } = groq({ text: ' Bench felt easy. ' })
  const audio = Buffer.from('sound').toString('base64')
  const said = await transcribe(
    { audio, type: 'audio/webm;codecs=opus', names: ['Bench Press'] },
    { env, fetch }
  )
  assert.equal(said, 'Bench felt easy.')
  assert.match(calls[0].url, /\/audio\/transcriptions$/)
  const form = calls[0].init.body
  assert.equal(form.get('file').name, 'feedback.webm')
  assert.equal(await form.get('file').text(), 'sound')
  assert.match(form.get('prompt'), /Bench Press/)
  await assert.rejects(transcribe({ audio, type: 'text/plain' }, { env, fetch }), RangeError)
  await assert.rejects(transcribe({ audio: '', type: 'audio/webm' }, { env, fetch }), /empty/)
})
