import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyData, historiesOf, libraryOf } from './derive.mjs'
import { cardOf, cleanCard, cleanName, cleanSubscription } from './friends.mjs'

const TODAY = '2026-12-10'
const builtIn = {
  exercises: [{ id: 'bench-press', name: 'Bench Press', muscle: 'chest' }],
  muscles: { chest: 'Chest' },
}

const day = (date, kg, reps) => ({
  date,
  entries: [
    {
      ex: 'bench-press',
      sets: [
        { id: 'a', kg, reps, note: 'private set note' },
        { id: 'b', kg, reps },
      ],
    },
  ],
  updated: `${date}T10:00:00.000Z`,
})

function sample() {
  const data = emptyData()
  data.workouts['2026-12-01'] = day('2026-12-01', 30, 8)
  data.workouts['2026-12-05'] = day('2026-12-05', 30, 10)
  data.workouts['2026-12-20'] = day('2026-12-20', 777, 1)
  data.notes['bench-press'] = 'private exercise note'
  data.profile = { goals: 'private goal', notes: 'private profile note', bodyweightKg: 81.25 }
  data.programme = { name: 'private plan', days: [{ id: 'a', exercises: [{ ex: 'bench-press' }] }] }
  data.social = { name: 'Ann', publicKey: 'public', privateKey: 'private key', lists: {} }
  return data
}

const cardFor = (data) =>
  cardOf(data, libraryOf(data, builtIn), historiesOf(data), { name: 'Ann', today: TODAY })

test('a card has your weeks, last sessions and lifts', () => {
  const card = cardFor(sample())
  assert.equal(card.name, 'Ann')
  assert.equal(card.weeks.length, 12)
  assert.equal(
    card.weeks.reduce((n, w) => n + w.count, 0),
    2
  )
  assert.deepEqual(card.sessions, [
    { date: '2026-12-05', sets: 2, volume: 600, minutes: null, records: 1 },
    { date: '2026-12-01', sets: 2, volume: 480, minutes: null, records: 0 },
  ])
  assert.deepEqual(card.lifts, [{ name: 'Bench Press', kg: 40, change: 2, since: '2026-12-01' }])
})

test('a card never has anything private, or workouts from the future', () => {
  const text = JSON.stringify(cardFor(sample()))
  for (const secret of ['private', '81.25', '777', '2026-12-20']) {
    assert.ok(!text.includes(secret), secret)
  }
})

test('a card survives cleaning, and an empty one is fine', () => {
  const card = cardFor(sample())
  assert.deepEqual(cleanCard(JSON.parse(JSON.stringify(card))), card)
  const empty = cardFor(emptyData())
  assert.deepEqual(empty.sessions, [])
  assert.deepEqual(cleanCard(empty), empty)
})

test('malformed cards are cleaned or refused', () => {
  for (const bad of [null, 'card', [], {}, { name: 7 }, { name: '  ' }]) {
    assert.equal(cleanCard(bad), null)
  }
  const good = { date: '2026-12-01', sets: 3, volume: 100, minutes: 'long', records: -1 }
  const card = cleanCard({
    name: ` ${'x'.repeat(60)}`,
    weeks: [null, { week: '2026-12-07', count: 'two' }, { week: 'soon', count: 1 }],
    sessions: [good, good, { ...good, date: '2026-13-01' }, { ...good, sets: Infinity }],
    lifts: [
      { name: { html: 1 }, kg: 40, change: 0, since: '2026-12-01' },
      { name: 'Squat', kg: NaN, change: 0, since: '2026-12-01' },
    ],
    extra: 'dropped',
  })
  assert.deepEqual(card, {
    name: 'x'.repeat(40),
    weeks: [],
    sessions: [{ date: '2026-12-01', sets: 3, volume: 100, minutes: null, records: 0 }],
    lifts: [],
  })
  const lots = Array.from({ length: 99 }, (_, i) => ({ ...good, date: `2026-10-${10 + (i % 20)}` }))
  assert.equal(cleanCard({ name: 'Ann', sessions: lots }).sessions.length, 5)
})

test('names are trimmed and must be there', () => {
  assert.equal(cleanName('  Ann '), 'Ann')
  assert.equal(cleanName(''), null)
  assert.equal(cleanName(undefined), null)
})

test('only the browsers’ push services are accepted', () => {
  const keys = { p256dh: 'BPublic_key-1', auth: 'secret' }
  const clean = (endpoint) => cleanSubscription({ endpoint, keys, expirationTime: null })
  for (const endpoint of [
    'https://fcm.googleapis.com/fcm/send/abc:def',
    'https://web.push.apple.com/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc%3d',
  ]) {
    assert.deepEqual(clean(endpoint), { endpoint, keys })
  }
  for (const endpoint of [
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/abc',
    'https://fcm.googleapis.com.evil.com/abc',
    'https://evilfcm.googleapis.com/abc',
    'https://evilpush.apple.com/abc',
    'https://evil.com/#.push.apple.com',
    'https://evil.com\\@web.push.apple.com/abc',
    'https://localhost/abc',
    'not a url',
    `https://web.push.apple.com/${'a'.repeat(1000)}`,
    null,
  ]) {
    assert.equal(clean(endpoint), null, String(endpoint))
  }
  assert.equal(cleanSubscription({ endpoint: 'https://web.push.apple.com/abc' }), null)
  assert.equal(cleanSubscription(null), null)
})
