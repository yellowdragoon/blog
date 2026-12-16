// Browser side of /gym: the phone's own copy of your data, and syncing it with your account.
// Everything you log is saved on the phone first, then sent when there's signal, so a gym with
// no reception doesn't lose a set.
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

export function readLocal(key, fallback = null) {
  try {
    const raw = localStorage.getItem(`gym:${key}`)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

export function writeLocal(key, value) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(`gym:${key}`)
    else localStorage.setItem(`gym:${key}`, JSON.stringify(value))
  } catch {
    // Storage can be full or off (private mode); the page still works for this visit.
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api/gym/${path}`, {
    method,
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`)
    err.status = res.status
    throw err
  }
  return data
}

/** Mark the start of a rest (now), keeping it across reloads. Returns the time. */
export function startRest() {
  const now = Date.now()
  writeLocal('rest-from', now)
  return now
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

/** Today in your own time zone, as YYYY-MM-DD. */
export function localToday() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function shiftDate(date, days) {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function formatDate(date, { weekday = true, year = false } = {}) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    weekday: weekday ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: year ? 'numeric' : undefined,
  })
}

const noSubscribe = () => () => {}

/**
 * False during the server render and hydration, true after. The /gym screens render only once
 * this is true, so they can read the phone's copy of your data on their first render.
 */
export const useHydrated = () =>
  useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false
  )

/** Your exercise library and notes: the phone's copy at once, then refreshed from your account. */
export function useLibrary() {
  const [library, setLibrary] = useState(() => readLocal('library'))
  const [error, setError] = useState(null)

  const reload = useCallback(
    () =>
      api('exercises').then(
        (data) => {
          setLibrary(data)
          setError(null)
          writeLocal('library', data)
          return data
        },
        (e) => {
          setError(e)
          return null
        }
      ),
    []
  )

  useEffect(() => {
    reload()
  }, [reload])

  const update = useCallback((fn) => {
    setLibrary((lib) => {
      const next = fn(lib)
      writeLocal('library', next)
      return next
    })
  }, [])

  return { library, error, reload, update }
}

const SYNC_DELAY = 600
const RETRY_EVERY = 15000
const EMPTY_TIME = new Date(0).toISOString()
const failure = (e) => (e.status === 401 || e.status === 503 ? 'error' : 'offline')

/**
 * One day's workout, kept on the phone and synced with your account.
 * The phone stores { workout, dirty } per day; `dirty` means changes the account hasn't seen.
 * Last write wins by `updated`, on both sides.
 * Snapshot: { workout, stats, sync }, sync being 'loading' | 'saved' | 'saving' | 'offline' | 'error'.
 */
function createDaySync(date) {
  const local = readLocal(`day:${date}`)
  let workout = local?.workout || { date, entries: [], updated: EMPTY_TIME }
  let dirty = Boolean(local?.dirty)
  let snap = { workout, stats: readLocal(`stats:${date}`, {}), sync: 'loading' }
  const listeners = new Set()
  let timer = null
  let every = null
  let inFlight = false
  let started = false

  const set = (patch) => {
    snap = { ...snap, ...patch }
    listeners.forEach((l) => l())
  }
  const store = () =>
    writeLocal(`day:${date}`, workout.entries.length || dirty ? { workout, dirty } : null)

  async function push() {
    clearTimeout(timer)
    if (!dirty || inFlight) return
    inFlight = true
    const sent = workout
    set({ sync: 'saving' })
    try {
      const res = await api(`workout?date=${date}`, { method: 'PUT', body: { workout: sent } })
      if (workout === sent) {
        dirty = false
        // The account may hold a newer copy, edited on another device: show that one.
        if (res.workout && res.workout.updated > sent.updated) workout = res.workout
        store()
        set({ workout, sync: 'saved' })
      }
    } catch (e) {
      set({ sync: failure(e) })
    } finally {
      inFlight = false
      if (dirty && workout !== sent && snap.sync !== 'error') timer = setTimeout(push, SYNC_DELAY)
    }
  }

  async function pull() {
    try {
      const data = await api(`workout?date=${date}`)
      writeLocal(`stats:${date}`, data.stats)
      const remote = data.workout
      if (dirty && (!remote || remote.updated <= workout.updated)) {
        set({ stats: data.stats })
        push()
      } else {
        workout = remote || { date, entries: [], updated: EMPTY_TIME }
        dirty = false
        store()
        set({ workout, stats: data.stats, sync: 'saved' })
      }
    } catch (e) {
      set({ sync: failure(e) })
    }
  }

  const retry = () => dirty && push()

  return {
    subscribe(l) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    getSnapshot: () => snap,
    start() {
      if (started) return
      started = true
      window.addEventListener('online', retry)
      document.addEventListener('visibilitychange', retry)
      every = setInterval(retry, RETRY_EVERY)
      pull()
    },
    stop() {
      started = false
      window.removeEventListener('online', retry)
      document.removeEventListener('visibilitychange', retry)
      clearInterval(every)
    },
    /**
     * Change the workout: `fn` gets the current entries and returns the new ones; `patch` sets
     * other fields (such as `day`, the programme day this session is).
     */
    edit(fn, patch = {}) {
      workout = {
        ...workout,
        ...patch,
        entries: fn(workout.entries),
        updated: new Date().toISOString(),
      }
      dirty = true
      store()
      set({ workout })
      clearTimeout(timer)
      timer = setTimeout(push, SYNC_DELAY)
    },
    /** Fetch last-time stats for exercises just added to the day (one id or a list). */
    async loadStats(exerciseIds) {
      const ids = [].concat(exerciseIds).map(encodeURIComponent).join(',')
      try {
        const data = await api(`workout?date=${date}&ex=${ids}`)
        const stats = { ...snap.stats, ...data.stats }
        writeLocal(`stats:${date}`, stats)
        set({ stats })
      } catch {
        // Offline: the card shows last time once the page is back online.
      }
    },
  }
}

/** One day's workout, synced. Render only after hydration (it reads the phone's copy at once). */
export function useWorkout(date) {
  const [day] = useState(() => createDaySync(date))
  const snap = useSyncExternalStore(day.subscribe, day.getSnapshot, day.getSnapshot)
  useEffect(() => {
    day.start()
    return () => day.stop()
  }, [day])
  return { ...snap, edit: day.edit, loadStats: day.loadStats }
}

/**
 * Your plan as of `date`: profile, approved programme, draft, the next day and today's targets.
 * The phone's copy shows at once; actions (save profile, approve, draft) go to your account.
 */
export function usePlan(date) {
  const [plan, setPlan] = useState(() => readLocal(`plan:${date}`) || readLocal('plan'))
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(null) // what's in progress: 'profile' | 'approve' | 'draft' …

  const apply = useCallback(
    (data) => {
      setPlan(data)
      setError(null)
      writeLocal(`plan:${date}`, data)
      writeLocal('plan', data)
      return data
    },
    [date]
  )

  useEffect(() => {
    api(`plan?date=${date}`).then(apply, (e) => setError(e.message))
  }, [date, apply])

  const run = useCallback(async (what, request) => {
    setBusy(what)
    setError(null)
    try {
      return await request()
    } catch (e) {
      setError(e.message)
      return null
    } finally {
      setBusy(null)
    }
  }, [])

  const act = (action, extra = {}) =>
    run(action, async () =>
      apply(await api('plan', { method: 'PUT', body: { action, date, ...extra } }))
    )

  const draft = (mode, feedback) =>
    run('draft', async () => {
      const { draft: d } = await api('plan/draft', { method: 'POST', body: { mode, feedback } })
      return apply({ ...(plan || {}), draft: d })
    })

  // A plan pasted back from a Claude chat; resolves to the exercise ids it left out, or null.
  const paste = (text) =>
    run('paste', async () => {
      const { draft: d, skipped } = await api('plan/paste', { method: 'POST', body: { text } })
      apply({ ...(plan || {}), draft: d })
      return skipped
    })

  // The coach's request as text, for copying into a Claude chat. Errors show on the page.
  const requestText = async (mode, feedback) => {
    setError(null)
    try {
      const { text } = await api('plan/request', { method: 'POST', body: { mode, feedback } })
      return text
    } catch (e) {
      setError(e.message)
      throw e
    }
  }

  return {
    plan,
    error,
    busy,
    saveProfile: (profile) => act('profile', { profile }),
    approve: () => act('approve'),
    discard: () => act('discard'),
    draft,
    paste,
    requestText,
  }
}

/** Charts data for /gym/progress, shown from the phone's copy until the server answers. */
export function useProgress(date) {
  const [data, setData] = useState(() => readLocal('progress'))
  const [error, setError] = useState(null)
  useEffect(() => {
    api(`progress?date=${date}`).then(
      (d) => {
        setData(d)
        setError(null)
        writeLocal('progress', d)
      },
      (e) => setError(e.message)
    )
  }, [date])
  return { data, error }
}

/** Runs copied from Strava. Copies new ones when the last copy is over 30 minutes old. */
export function useRuns(date) {
  const [data, setData] = useState(() => readLocal('runs'))
  const [error, setError] = useState(null)
  const [syncing, setSyncing] = useState(false)

  const apply = useCallback((d) => {
    setData(d)
    setError(null)
    writeLocal('runs', d)
    return d
  }, [])

  const sync = useCallback(() => {
    setSyncing(true)
    return api(`runs?date=${date}`, { method: 'POST' })
      .then(apply, (e) => setError(e.message))
      .finally(() => setSyncing(false))
  }, [date, apply])

  useEffect(() => {
    api(`runs?date=${date}`).then(
      (d) => {
        apply(d)
        if (d.connected && (!d.lastSync || Date.now() / 1000 - d.lastSync > 1800)) sync()
      },
      (e) => setError(e.message)
    )
  }, [date, apply, sync])

  const disconnect = useCallback(
    () =>
      api('runs', { method: 'DELETE' }).then(
        () => apply({ ...data, connected: false }),
        (e) => setError(e.message)
      ),
    [apply, data]
  )

  return { data, error, syncing, sync, disconnect }
}
