import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveUid } from './users.mjs'

// A tiny in-memory stand-in for the Redis commands resolveUid uses.
function fakeRedis() {
  const kv = new Map()
  const command = async ([cmd, key, value, flag]) => {
    if (cmd === 'GET') return kv.get(key) ?? null
    if (cmd === 'SET') {
      if (flag === 'NX' && kv.has(key)) return null
      kv.set(key, value)
      return 'OK'
    }
    throw new Error(cmd)
  }
  return { kv, command }
}

test('an existing GitHub account keeps its GitHub id as its uid', async () => {
  const { command } = fakeRedis()
  assert.equal(
    await resolveUid({ provider: 'github', id: '62111018', emails: [] }, command),
    '62111018'
  )
})

test('a new Google account gets a fresh private uid, stable across sign-ins', async () => {
  const { command } = fakeRedis()
  const who = { provider: 'google', id: '1098', emails: ['friend@example.com'] }
  const uid = await resolveUid(who, command)
  assert.match(uid, /^u[0-9a-f]{24}$/)
  assert.equal(await resolveUid(who, command), uid)
})

test('Google and GitHub with the same verified email reach the same account', async () => {
  const { command } = fakeRedis()
  const a = await resolveUid({ provider: 'github', id: '7', emails: ['me@example.com'] }, command)
  const b = await resolveUid({ provider: 'google', id: 'g7', emails: ['me@example.com'] }, command)
  assert.equal(b, a)
})

test('different people stay apart, and a linked email is never repointed', async () => {
  const { command, kv } = fakeRedis()
  const a = await resolveUid({ provider: 'google', id: 'a', emails: ['a@x.io'] }, command)
  const b = await resolveUid({ provider: 'google', id: 'b', emails: ['b@x.io'] }, command)
  assert.notEqual(a, b)
  await resolveUid({ provider: 'github', id: '9', emails: ['b@x.io', 'a@x.io'] }, command)
  assert.equal(kv.get('user:email:a@x.io'), a)
})

test('refuses a sign-in with no account id', async () => {
  await assert.rejects(resolveUid({ provider: 'google' }, fakeRedis().command), RangeError)
})
