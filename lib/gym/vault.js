// Your gym data on this device: the source of truth the app reads and writes, kept in IndexedDB
// and synced with your account as opaque records. The server stores and returns records; it
// never needs to read them, and from the encryption step on it can't.
//
// A record is { id, t, value }: `id` names it (workout:2026-12-16, custom:<id>, note:<exercise>,
// profile, programme, draft), `t` is when it last changed (ms), `value` is the data, null once
// deleted. Two devices changing the same record: the later `t` wins.
import { emptyData } from './derive.mjs'
import { openDb } from './idb'

const PUSH_DELAY = 600
const RETRY_EVERY = 15000
const BATCH = 25

/** How records travel: plain JSON here; the encryption step swaps in its own. */
export const plainCodec = {
  serverId: async (id) => id,
  encode: async (rec) => JSON.stringify({ id: rec.id, t: rec.t, value: rec.value }),
  decode: async (data) => JSON.parse(data),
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
    else if (kind === 'profile' || kind === 'programme' || kind === 'draft') data[kind] = value
  }
  return data
}

function createVault(uid, { codec = plainCodec, migrate, adopt } = {}) {
  const records = new Map()
  const listeners = new Set()
  let db = null
  let seq = 0
  let snap = { ready: false, status: 'loading', version: 0, data: emptyData() }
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
    const local = records.get(remote.id)
    if (local?.dirty && local.t >= remote.t) {
      local.v = v // ours is newer: send it over this version
      return local
    }
    const rec = { id: remote.id, v, t: remote.t, value: remote.value ?? null, dirty: false }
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
        touched.push(receive(await codec.decode(r.data), r.v))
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
        slice.map(async (r, i) => ({ id: ids[i], base: r.v || 0, data: await codec.encode(r) }))
      )
      const res = await request('sync', { method: 'POST', body: { changes } })
      const touched = []
      for (const [i, result] of res.results.entries()) {
        const rec = records.get(slice[i].id)
        if (result.conflict) {
          // Someone else wrote it first: keep whichever change is later, then go round again.
          touched.push(receive(await codec.decode(result.conflict.data), result.conflict.v))
        } else if (rec && rec.t === sent.get(rec.id)) {
          rec.v = result.v
          rec.dirty = false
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
    if (syncing) return syncing
    syncing = (async () => {
      try {
        if (dirty().length) emit({ status: 'saving' })
        const { legacy } = await pull()
        // Data from before this sync existed comes over once, then the old copy is deleted.
        const migrated = legacy && migrate ? await migrate(api) : false
        await push()
        if (migrated && !dirty().length) await request('legacy', { method: 'DELETE' })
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
      const rec = { id, v: prev?.v || 0, t, value: value ?? null, dirty: true }
      records.set(id, rec)
      return rec
    })
    emit({ changed: true, status: 'saving' })
    await save(touched)
    schedule()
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
      } catch {
        // No IndexedDB (private mode): work from memory for this visit.
      }
      emit({ ready: true, changed: true })
      if (adopt) await adopt(api)
      window.addEventListener('online', sync)
      document.addEventListener('visibilitychange', onWake)
      setInterval(() => dirty().length && sync(), RETRY_EVERY)
      await sync()
    },
    request,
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
