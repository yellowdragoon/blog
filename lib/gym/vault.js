// Your gym data on this device: the source of truth the app reads and writes, kept in IndexedDB
// and synced with your account as opaque records. The server stores and returns records; it
// never needs to read them, and from the encryption step on it can't.
//
// A record is { id, t, value }: `id` names it (workout:2026-12-16, custom:<id>, note:<exercise>,
// profile, programme, draft, plan:<when approved> for past plans, undo and feedback for changes
// after a session, social for sharing with friends), `t` is when it last changed (ms), `value` is
// the data, null once deleted. Two devices changing the same record: the later `t` wins.
//
// Records leave this device encrypted (crypto.mjs), under opaque ids. Until this device has your
// key the vault is locked (`lock`: 'setup' when you have no key yet, 'locked' when you have one
// but this device doesn't) and nothing is sent.
import {
  decryptRecord,
  deriveKeys,
  encryptRecord,
  fromB64u,
  isEncrypted,
  serverId,
  toB64u,
} from './crypto.mjs'
import { emptyData } from './derive.mjs'
import { openDb } from './idb'

const PUSH_DELAY = 600
const RETRY_EVERY = 15000
const BATCH = 25

/** How records travel once unlocked: encrypted, under ids only your key can work out. */
function encryptedCodec(keys) {
  const ids = new Map()
  return {
    async serverId(id) {
      if (!ids.has(id)) ids.set(id, await serverId(keys, id))
      return ids.get(id)
    },
    encode: (rec, sid) => encryptRecord(keys, sid, { id: rec.id, t: rec.t, value: rec.value }),
    // Records from before encryption was turned on are readable JSON; they're re-sent encrypted.
    decode: async (data, sid) =>
      isEncrypted(data)
        ? { ...(await decryptRecord(keys, sid, data)), enc: true }
        : JSON.parse(data),
  }
}

async function request(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api/gym/${path}`, {
    method,
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok)
    throw Object.assign(new Error(data.error || `Request failed (${res.status})`), {
      status: res.status,
    })
  return data
}

const SINGLES = ['profile', 'programme', 'draft', 'undo', 'feedback', 'social']

/** Group records into the shape derive.mjs works on. */
function group(records) {
  const data = emptyData()
  for (const { id, value } of records.values()) {
    if (value === null || value === undefined) continue
    const [kind, ...rest] = id.split(':')
    const key = rest.join(':')
    if (kind === 'workout') data.workouts[key] = value
    else if (kind === 'custom') data.custom[key] = value
    else if (kind === 'note') data.notes[key] = value
    else if (kind === 'plan') data.pastPlans[key] = value
    else if (SINGLES.includes(kind)) data[kind] = value
  }
  return data
}

function createVault(uid, { migrate, adopt } = {}) {
  const records = new Map()
  const listeners = new Set()
  let db = null
  let seq = 0
  let codec = null
  let master = null
  let sawReadable = false
  let snap = {
    ready: false,
    status: 'loading',
    lock: 'unknown',
    keys: null,
    version: 0,
    data: emptyData(),
  }
  let timer = null
  let syncing = null
  let started = false

  const emit = (patch = {}) => {
    const changed = patch.changed
    delete patch.changed
    snap = {
      ...snap,
      ...patch,
      ...(changed ? { version: snap.version + 1, data: group(records) } : {}),
    }
    listeners.forEach((l) => l())
  }

  const failure = (e) => (e.status === 401 || e.status === 503 ? 'error' : 'offline')
  const dirty = () => [...records.values()].filter((r) => r.dirty)

  async function save(recs) {
    await db?.putMany('records', recs)
  }

  /** Take a record from the server unless this device has a newer unsent change. */
  function receive(remote, v) {
    if (!remote.enc) sawReadable = true
    const local = records.get(remote.id)
    if (local?.dirty && local.t >= remote.t) {
      if (remote.enc) local.v = v // ours is newer: send it over this version
      return local
    }
    // A readable record is taken, then sent again encrypted (under its new id, so from version 0).
    const enc = Boolean(remote.enc)
    const rec = {
      id: remote.id,
      v: enc ? v : 0,
      t: remote.t,
      value: remote.value ?? null,
      dirty: !enc,
      enc,
    }
    records.set(rec.id, rec)
    return rec
  }

  async function pull() {
    let more = true
    let changed = false
    let legacy = false
    while (more) {
      const page = await request(`sync?since=${seq}`)
      const touched = []
      for (const r of page.records) {
        touched.push(receive(await codec.decode(r.data, r.id), r.v))
        changed = true
      }
      await save(touched)
      seq = page.seq
      more = page.more
      legacy = page.legacy
      await db?.put('meta', { key: 'seq', value: seq })
    }
    if (changed) emit({ changed: true })
    return { legacy }
  }

  async function push() {
    let batch = dirty()
    while (batch.length) {
      const slice = batch.slice(0, BATCH)
      const sent = new Map(slice.map((r) => [r.id, r.t]))
      const ids = await Promise.all(slice.map((r) => codec.serverId(r.id)))
      const changes = await Promise.all(
        slice.map(async (r, i) => ({
          id: ids[i],
          base: r.v || 0,
          data: await codec.encode(r, ids[i]),
        }))
      )
      const res = await request('sync', { method: 'POST', body: { changes } })
      const touched = []
      for (const [i, result] of res.results.entries()) {
        const rec = records.get(slice[i].id)
        if (result.conflict) {
          // Someone else wrote it first: keep whichever change is later, then go round again.
          touched.push(receive(await codec.decode(result.conflict.data, ids[i]), result.conflict.v))
        } else if (rec && rec.t === sent.get(rec.id)) {
          rec.v = result.v
          rec.dirty = false
          rec.enc = true
          touched.push(rec)
        }
      }
      await save(touched)
      emit({ changed: true })
      const left = dirty()
      // Stop if nothing moved forward (every change conflicted again); the next round retries.
      if (left.length >= batch.length && res.results.every((r) => r.conflict)) break
      batch = left
    }
  }

  /** Pull, then push; one round at a time. */
  function sync() {
    if (!codec) return Promise.resolve()
    if (syncing) return syncing
    syncing = (async () => {
      try {
        if (dirty().length) emit({ status: 'saving' })
        const { legacy } = await pull()
        // Data from before this sync existed comes over once, then the old copy is deleted.
        const migrated = legacy && migrate ? await migrate(api) : false
        await push()
        if (migrated && !dirty().length) await request('legacy', { method: 'DELETE' })
        // Everything is stored encrypted now: drop the readable copies from before.
        if (sawReadable && !dirty().length) {
          await request('sync', { method: 'DELETE' })
          sawReadable = false
        }
        emit({ status: dirty().length ? 'saving' : 'saved' })
      } catch (e) {
        emit({ status: failure(e) })
      } finally {
        syncing = null
      }
    })()
    return syncing
  }

  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(sync, PUSH_DELAY)
  }

  /** Write records: [[id, value], …]; null deletes. Saved here at once, sent soon after. */
  async function putMany(entries) {
    const now = Date.now()
    const touched = entries.map(([id, value]) => {
      const prev = records.get(id)
      // Strictly later than the last change, even within one millisecond.
      const t = Math.max(now, (prev?.t || 0) + 1)
      const rec = { id, v: prev?.v || 0, t, value: value ?? null, dirty: true, enc: prev?.enc }
      records.set(id, rec)
      return rec
    })
    emit({ changed: true, status: 'saving' })
    await save(touched)
    schedule()
  }

  /** Your locked keys on the server: { v, envelopes }. */
  async function loadKeys() {
    const keys = await request('keys')
    emit({ keys })
    return keys
  }

  /** Use this master secret: remember it on this device, then sync. */
  async function unlock(secret) {
    const keys = await deriveKeys(secret)
    master = secret
    codec = encryptedCodec(keys)
    await db?.put('meta', { key: 'master', value: toB64u(secret) })
    // Records synced before encryption on this device go again, encrypted, under their new ids.
    const old = [...records.values()].filter((r) => !r.enc && !r.dirty)
    old.forEach((r) => Object.assign(r, { v: 0, dirty: true }))
    if (old.length) sawReadable = true
    await save(old)
    emit({ lock: 'open' })
    return sync()
  }

  /** Decide whether this device can open your data, and how. */
  async function checkLock() {
    if (codec) return
    try {
      const keys = await loadKeys()
      // No badge while locked: nothing is syncing yet.
      emit({ lock: keys.envelopes.length ? 'locked' : 'setup', status: null })
    } catch (e) {
      emit({ status: failure(e) })
    }
  }

  const onWake = () => {
    if (document.visibilityState !== 'hidden') sync()
  }

  const api = {
    uid,
    subscribe(l) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    getSnapshot: () => snap,
    get: (id) => records.get(id)?.value ?? null,
    /** The master secret, while unlocked on this device (for adding ways to unlock). */
    master: () => master,
    unlock,
    loadKeys,
    /** Replace your locked keys (at version `base`); returns the new { v, envelopes }. */
    async saveKeys(base, envelopes) {
      const keys = await request('keys', { method: 'PUT', body: { base, envelopes } })
      emit({ keys })
      return keys
    },
    put: (id, value) => putMany([[id, value]]),
    putMany,
    sync,
    async start() {
      if (started) return
      started = true
      try {
        db = await openDb(`gym-vault-${uid}`)
        for (const r of await db.all('records')) records.set(r.id, r)
        seq = (await db.get('meta', 'seq'))?.value || 0
        const saved = (await db.get('meta', 'master'))?.value
        if (saved) {
          master = fromB64u(saved)
          codec = encryptedCodec(await deriveKeys(master))
        }
      } catch {
        // No IndexedDB (private mode): work from memory for this visit.
      }
      emit({ ready: true, changed: true, lock: codec ? 'open' : 'unknown' })
      if (adopt) await adopt(api)
      window.addEventListener('online', () => (codec ? sync() : checkLock()))
      document.addEventListener('visibilitychange', onWake)
      setInterval(() => dirty().length && sync(), RETRY_EVERY)
      if (codec) {
        await sync()
        loadKeys().catch(() => {})
      } else await checkLock()
    },
    request,
    /** Remove your data and key from this device (your synced copy stays). */
    async forget() {
      codec = null
      master = null
      db?.close()
      db = null
      await new Promise((resolve) => {
        const req = indexedDB.deleteDatabase(`gym-vault-${uid}`)
        req.onsuccess = req.onerror = req.onblocked = resolve
      })
    },
  }
  return api
}

let vault = null

/** This person's vault, made and started on first use. Browser only. */
export function openVault(uid, options) {
  if (!uid) return null
  if (vault?.uid !== uid) {
    vault = createVault(uid, options)
    vault.start()
  }
  return vault
}

export const currentVault = () => vault
