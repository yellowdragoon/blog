import { test } from 'node:test'
import assert from 'node:assert/strict'
import { friendsStore } from './friends-store.mjs'

// A tiny in-memory stand-in for the Redis commands used.
function redis() {
  const strings = new Map()
  const hashes = new Map()
  const hash = (key) => hashes.get(key) || new Map()
  const run = ([cmd, key, ...a]) => {
    if (cmd === 'GET') return strings.get(key) ?? null
    if (cmd === 'MGET') return [key, ...a].map((x) => strings.get(x) ?? null)
    if (cmd === 'SET') {
      if (a.includes('NX') && strings.has(key)) return null
      strings.set(key, a[0])
      return 'OK'
    }
    if (cmd === 'DEL') {
      for (const x of [key, ...a]) {
        strings.delete(x)
        hashes.delete(x)
      }
      return 1
    }
    if (cmd === 'HGET') return hash(key).get(a[0]) ?? null
    if (cmd === 'HGETALL') return [...hash(key)].flat()
    if (cmd === 'HKEYS') return [...hash(key).keys()]
    if (cmd === 'HLEN') return hash(key).size
    if (cmd === 'HSET') {
      hashes.set(key, hash(key).set(a[0], a[1]))
      return 1
    }
    if (cmd === 'HDEL') {
      hash(key).delete(a[0])
      if (!hash(key).size) hashes.delete(key)
      return 1
    }
    throw new Error(`unexpected ${cmd}`)
  }
  return {
    strings,
    hashes,
    command: async (args) => run(args),
    transaction: async (commands) => commands.map(run),
  }
}

const publicKey = (letter) => `B${letter.repeat(86)}`

/** Three people sharing: uids 'uid-ann', 'uid-bob' and 'uid-cat', with their ids. */
async function people() {
  const db = redis()
  const store = friendsStore(db)
  const ann = (await store.join('uid-ann', publicKey('a'))).id
  const bob = (await store.join('uid-bob', publicKey('b'))).id
  const cat = (await store.join('uid-cat', publicKey('c'))).id
  const statuses = async (uid) => (await store.overview(uid)).friends.map((f) => [f.id, f.status])
  const befriend = async () => {
    await store.add('uid-ann', bob, 'e1.ann')
    await store.accept('uid-bob', ann)
  }
  return { db, store, ann, bob, cat, statuses, befriend }
}

test('joining again with the same key keeps your id; a new key starts afresh', async () => {
  const { store, ann, befriend, statuses } = await people()
  await befriend()
  assert.equal((await store.join('uid-ann', publicKey('a'))).id, ann)
  assert.equal((await statuses('uid-bob')).length, 1)
  const next = await store.join('uid-ann', publicKey('z'))
  assert.notEqual(next.id, ann)
  assert.deepEqual(await statuses('uid-bob'), [])
  await assert.rejects(store.lookup(ann), RangeError)
  assert.deepEqual(await store.lookup(next.id), next)
  await assert.rejects(store.join('uid-ann', 'nope'), RangeError)
})

test('asking, then accepting, makes both friends', async () => {
  const { store, ann, bob, statuses } = await people()
  await store.add('uid-ann', bob, 'e1.ann')
  await store.add('uid-ann', bob, 'e1.again')
  assert.deepEqual(await statuses('uid-ann'), [[bob, 'out']])
  assert.deepEqual(await statuses('uid-bob'), [[ann, 'in']])
  assert.equal((await store.overview('uid-bob')).friends[0].name, 'e1.ann')
  await store.accept('uid-bob', ann)
  assert.deepEqual(await statuses('uid-ann'), [[bob, 'friend']])
  assert.deepEqual(await statuses('uid-bob'), [[ann, 'friend']])
  assert.equal((await store.overview('uid-bob')).friends[0].name, 'e1.ann')
})

test('two people asking each other are friends', async () => {
  const { store, ann, bob, statuses } = await people()
  await store.add('uid-ann', bob, 'e1.ann')
  await store.add('uid-bob', ann, 'e1.bob')
  assert.deepEqual(await statuses('uid-ann'), [[bob, 'friend']])
  assert.deepEqual(await statuses('uid-bob'), [[ann, 'friend']])
  assert.equal((await store.overview('uid-ann')).friends[0].name, 'e1.bob')
  assert.equal((await store.overview('uid-bob')).friends[0].name, 'e1.ann')
})

test('you can’t accept your own request, add yourself or add someone unknown', async () => {
  const { store, ann, bob } = await people()
  await store.add('uid-ann', bob, 'e1.ann')
  await assert.rejects(store.accept('uid-ann', bob), RangeError)
  await assert.rejects(store.add('uid-ann', ann, 'e1.ann'), RangeError)
  await assert.rejects(store.add('uid-ann', `f${'x'.repeat(22)}`, 'e1.ann'), RangeError)
  await assert.rejects(store.add('uid-ann', ['f'], 'e1.ann'), RangeError)
  await assert.rejects(store.add('uid-new', bob, 'e1.new'), /Turn on sharing/)
  await assert.rejects(store.add('uid-cat', bob, 'Cat'), RangeError, 'the name must be encrypted')
})

test('nobody can have more than 50 friends and requests', async () => {
  const { db, store, bob } = await people()
  for (let i = 0; i < 50; i++) {
    await db.command(['HSET', 'gym:uid-bob:friends', `uid-${i}`, '{"status":"in"}'])
  }
  await assert.rejects(store.add('uid-ann', bob, 'e1.ann'), /50/)
})

test('cards reach accepted friends only', async () => {
  const { store, bob, cat, befriend } = await people()
  await befriend()
  await store.add('uid-ann', cat, 'e1.ann')
  const cards = [
    { id: bob, data: 'e1.for-bob' },
    { id: cat, data: 'e1.for-cat' },
  ]
  assert.deepEqual(await store.share('uid-ann', cards, '2026-12-10'), ['uid-bob'])
  assert.equal((await store.overview('uid-bob')).friends[0].card, 'e1.for-bob')
  assert.equal((await store.overview('uid-cat')).friends[0].card, null)
  await store.accept('uid-cat', (await store.overview('uid-cat')).friends[0].id)
  assert.equal((await store.overview('uid-cat')).friends[0].card, null)
})

test('cards must be encrypted, and not too big or too many', async () => {
  const { store, bob } = await people()
  const card = { id: bob, data: 'e1.ok' }
  for (const cards of [
    null,
    [null],
    [{ id: bob, data: 'readable' }],
    [{ id: bob, data: `e1.${'x'.repeat(8 * 1024)}` }],
    Array.from({ length: 51 }, () => card),
  ]) {
    await assert.rejects(store.share('uid-ann', cards, null), RangeError)
  }
})

test('removing a friend deletes both links and both cards', async () => {
  const { db, store, ann, bob, befriend } = await people()
  await befriend()
  await store.share('uid-ann', [{ id: bob, data: 'e1.a' }], null)
  await store.share('uid-bob', [{ id: ann, data: 'e1.b' }], null)
  assert.equal(db.hashes.size, 4)
  await store.remove('uid-ann', bob)
  assert.equal(db.hashes.size, 0)
})

test('leaving clears everything you had and everything others had of you', async () => {
  const { db, store, ann, bob, cat, befriend } = await people()
  await befriend()
  await store.add('uid-cat', ann, 'e1.cat')
  await store.share('uid-ann', [{ id: bob, data: 'e1.a' }], null)
  await store.share('uid-bob', [{ id: ann, data: 'e1.b' }], null)
  await db.command(['HSET', 'gym:uid-ann:push', 'https://push', '{}'])
  await store.leave('uid-ann')
  assert.equal(db.hashes.size, 0)
  assert.deepEqual(
    [...db.strings.keys()].sort(),
    [`gym:social:${bob}`, `gym:social:${cat}`, 'gym:uid-bob:social', 'gym:uid-cat:social'].sort()
  )
  assert.deepEqual(await store.overview('uid-ann'), { me: null, friends: [] })
})

test('friends are told once per training day', async () => {
  const { store, bob, befriend } = await people()
  await befriend()
  const share = (session) => store.share('uid-ann', [{ id: bob, data: 'e1.a' }], session)
  assert.deepEqual(await share(null), [])
  assert.deepEqual(await share('someday'), [])
  assert.deepEqual(await share('2026-12-10'), ['uid-bob'])
  assert.deepEqual(await share('2026-12-10'), [])
  assert.deepEqual(await share('2026-12-11'), ['uid-bob'])
})

test('no account id is ever in what the browser gets', async () => {
  const { store, bob, cat, befriend } = await people()
  await befriend()
  await store.add('uid-cat', bob, 'e1.cat')
  await store.share('uid-ann', [{ id: bob, data: 'e1.a' }], null)
  const seen = [await store.overview('uid-bob'), await store.lookup(cat)]
  assert.equal(seen[0].friends.length, 2)
  assert.ok(!JSON.stringify(seen).includes('uid-'))
})
