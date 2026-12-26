import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeBackup, readBackup, setsCsv } from './backup.mjs'
import { emptyData } from './derive.mjs'

const tools = {
  cleanExercise: (e) => (e?.name ? { id: e.id, name: e.name, muscle: e.muscle } : null),
  isBuiltIn: (id) => id === 'bench',
}
const sample = () => ({
  ...emptyData(),
  workouts: {
    '2026-12-05': {
      date: '2026-12-05',
      day: 'push',
      entries: [
        { ex: 'bench', sets: [{ id: 'a', kg: 40, reps: 8, note: 'felt "easy", go up' }] },
        { ex: 'c-dips', sets: [{ id: 'b', kg: 0, reps: 10 }] },
      ],
      updated: '2026-12-05T10:00:00.000Z',
    },
  },
  custom: { 'c-dips': { id: 'c-dips', name: 'Dips', muscle: 'chest' } },
  notes: { bench: 'seat 4' },
})

test('a backup reads back as the same records', () => {
  const data = sample()
  const { createdAt, records } = readBackup(makeBackup(data, '2026-12-19T00:00:00.000Z'), tools)
  assert.equal(createdAt, '2026-12-19T00:00:00.000Z')
  assert.deepEqual(Object.fromEntries(records), {
    'custom:c-dips': data.custom['c-dips'],
    'workout:2026-12-05': data.workouts['2026-12-05'],
    'note:bench': 'seat 4',
  })
})

test('a backup leaves out your key for sharing with friends', () => {
  const social = { name: 'Ann', publicKey: 'public', privateKey: 'very-secret', lists: {} }
  const text = makeBackup({ ...sample(), social }, '2026-12-19T00:00:00.000Z')
  assert.ok(!text.includes('very-secret') && !text.includes('social'))
})

test('past plans come back too, with when they ended', () => {
  const key = '2026-11-01T10:00:00.000Z'
  const endedAt = '2026-12-01T10:00:00.000Z'
  const plan = { name: 'Old', days: [{ id: 'a', exercises: [{ ex: 'bench' }] }], endedAt }
  const { records } = readBackup(
    makeBackup({ ...emptyData(), pastPlans: { [key]: plan } }, endedAt),
    tools
  )
  assert.equal(records[0][0], `plan:${key}`)
  assert.equal(records[0][1].name, 'Old')
  assert.equal(records[0][1].endedAt, endedAt)
})

test('other files are refused, and bad contents are dropped', () => {
  assert.throws(() => readBackup('Date,Exercise', tools), /isn’t a backup/)
  assert.throws(() => readBackup('null', tools), /isn’t a backup/)
  assert.throws(() => readBackup('{"format":"gym-backup","version":2}', tools), /newer version/)
  const odd = JSON.stringify({
    format: 'gym-backup',
    version: 1,
    workouts: { x: { date: 'nope', entries: [] }, y: null },
    notes: { unknown: 'hi', bench: 7 },
    programme: { days: 'no' },
  })
  assert.deepEqual(readBackup(odd, tools).records, [])
})

test('the spreadsheet has a row per set, with awkward text quoted', () => {
  const byId = { bench: { name: 'Bench Press', muscle: 'chest' } }
  const lines = setsCsv(sample(), byId).trim().split('\r\n')
  assert.equal(lines.length, 3)
  assert.equal(lines[1], '2026-12-05,Bench Press,chest,1,40,8,"felt ""easy"", go up"')
})
