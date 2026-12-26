import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  decryptRecord,
  deriveKeys,
  encryptRecord,
  newMaster,
  newRecoveryCode,
  newShareKeys,
  normaliseCode,
  openFrom,
  sealFor,
  serverId,
  unwrapWithCode,
  unwrapWithPrf,
  wrapWithCode,
  wrapWithPrf,
  randomBytes,
} from './crypto.mjs'

test('a record round-trips, and the server sees neither its name nor its content', async () => {
  const keys = await deriveKeys(newMaster())
  const record = { id: 'workout:2026-12-16', t: 1, value: { kg: 40 } }
  const sid = await serverId(keys, record.id)
  assert.match(sid, /^h\.[A-Za-z0-9_-]{22}$/)
  assert.equal(await serverId(keys, record.id), sid, 'ids are stable')
  const data = await encryptRecord(keys, sid, record)
  assert.ok(!data.includes('2026') && !data.includes('kg'))
  assert.deepEqual(await decryptRecord(keys, sid, data), record)
})

test('a record moved to another id, or read with another key, fails', async () => {
  const keys = await deriveKeys(newMaster())
  const data = await encryptRecord(keys, 'h.a', { id: 'profile', t: 1, value: {} })
  await assert.rejects(decryptRecord(keys, 'h.b', data))
  await assert.rejects(decryptRecord(await deriveKeys(newMaster()), 'h.a', data))
})

test('different people get different ids for the same record', async () => {
  const a = await serverId(await deriveKeys(newMaster()), 'profile')
  const b = await serverId(await deriveKeys(newMaster()), 'profile')
  assert.notEqual(a, b)
})

test('recovery codes look right, tidy up when typed, and unlock the master', async () => {
  const code = newRecoveryCode()
  assert.match(code, /^([2-9A-HJKMNP-TV-Z]{4}-){7}[2-9A-HJKMNP-TV-Z]{4}$/)
  assert.equal(
    normaliseCode(` ${code.toLowerCase().replaceAll('-', ' ')} `),
    code.replaceAll('-', '')
  )
  assert.equal(normaliseCode('too short'), null)
  const master = newMaster()
  const env = await wrapWithCode(master, code)
  assert.deepEqual(await unwrapWithCode(env, code), master)
  assert.equal(await unwrapWithCode(env, newRecoveryCode()), null)
})

test('a passkey’s PRF output unlocks the master; another doesn’t', async () => {
  const master = newMaster()
  const output = randomBytes(32)
  const wrapped = await wrapWithPrf(master, output)
  assert.deepEqual(await unwrapWithPrf(wrapped, output), master)
  await assert.rejects(unwrapWithPrf(wrapped, randomBytes(32)))
})

/** One person's side of a friendship: their private key and the other's public one. */
const side = (me, friend) => ({ privateKey: me.privateKey, publicKey: friend.publicKey })

test('two friends can open each other’s messages', async () => {
  const [ann, bob] = [await newShareKeys(), await newShareKeys()]
  const toBob = await sealFor(side(ann, bob), 'card:ann', { name: 'Ann' })
  const toAnn = await sealFor(side(bob, ann), 'card:bob', { name: 'Bob' })
  assert.match(toBob, /^e1\.[A-Za-z0-9_-]+$/)
  assert.deepEqual(await openFrom(side(bob, ann), 'card:ann', toBob), { name: 'Ann' })
  assert.deepEqual(await openFrom(side(ann, bob), 'card:bob', toAnn), { name: 'Bob' })
})

test('a third person, another context or a changed message fails', async () => {
  const [ann, bob, eve] = [await newShareKeys(), await newShareKeys(), await newShareKeys()]
  const data = await sealFor(side(ann, bob), 'card:ann', { name: 'Ann' })
  await assert.rejects(openFrom(side(eve, ann), 'card:ann', data))
  await assert.rejects(openFrom(side(bob, ann), 'name:ann', data))
  await assert.rejects(openFrom(side(bob, ann), 'card:bob', data))
  const changed = `${data.slice(0, 10)}${data[10] === 'A' ? 'B' : 'A'}${data.slice(11)}`
  await assert.rejects(openFrom(side(bob, ann), 'card:ann', changed))
})
