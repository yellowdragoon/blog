import test from 'node:test'
import assert from 'node:assert/strict'
import { activityStats, recordActive } from './activity.mjs'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 20)

// A tiny in-memory stand-in for the Redis commands used. SCAN hands keys back in pages.
function store(pages = [[]]) {
  const active = new Map()
  const command = async ([cmd, ...a]) => {
    if (cmd === 'ZADD') return active.set(a[2], Number(a[1])) && 1
    if (cmd === 'ZCOUNT') return [...active.values()].filter((t) => t >= a[1]).length
    if (cmd === 'SCAN') {
      const i = Number(a[0])
      return [String(i + 1 < pages.length ? i + 1 : 0), pages[i]]
    }
    throw new Error(`unexpected ${cmd}`)
  }
  return { active, command }
}

test('counts accounts active in the last 1, 7 and 30 days', async () => {
  const { command } = store()
  await recordActive('today', command, NOW - 1000)
  await recordActive('this-week', command, NOW - 3 * DAY)
  await recordActive('this-month', command, NOW - 20 * DAY)
  await recordActive('gone', command, NOW - 60 * DAY)
  assert.deepEqual((await activityStats(command, NOW)).active, [
    { days: 1, count: 1 },
    { days: 7, count: 2 },
    { days: 30, count: 3 },
  ])
})

test('keeps one time per account, the latest', async () => {
  const { active, command } = store()
  await recordActive('a', command, NOW - 10 * DAY)
  await recordActive('a', command, NOW)
  assert.deepEqual([...active], [['a', NOW]])
})

test('counts each account once across pages of keys', async () => {
  const { command } = store([['gym:1:keys', 'gym:2:keys'], [], ['gym:2:keys', 'gym:3:keys']])
  assert.equal((await activityStats(command, NOW)).accounts, 3)
})

test('a failed write never reaches the sync', async (t) => {
  t.mock.method(console, 'error', () => {})
  await recordActive('a', async () => {
    throw new Error('down')
  })
})
