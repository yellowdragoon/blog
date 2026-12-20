// Browser side of /gym. Your data lives on this device (vault.js) and is worked out here
// (derive.mjs); the server only keeps a synced copy it doesn't need to read. Everything you log
// is saved on the phone first, then sent when there's signal, so a gym with no reception
// doesn't lose a set.
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { readBackup } from './backup.mjs'
import { planRequestText, readPastedPlan } from './coach-prompt.mjs'
import {
  cleanProfile,
  coachInput,
  importable,
  historiesOf,
  libraryOf,
  pastPlansOf,
  planFor,
  progressOf,
  statsFor,
  switchPlan,
  workoutsNewestFirst,
} from './derive.mjs'
import { BUILT_IN, MUSCLES, cleanCustomExercise, isBuiltIn } from './library'
import { openVault, currentVault } from './vault'
import { summariseSession } from './summary.mjs'
import { cleanWorkout, exerciseStats } from './workout.mjs'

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

// The vault ---------------------------------------------------------------------------------

const OLD_CACHE = /^gym:(day|stats|plan|library|progress|runs|history|recent-workouts)/

/**
 * Before the vault, each day was cached in localStorage with a `dirty` flag for sets not yet sent.
 * Bring those unsent days over, then clear the old caches (they weren't per person).
 */
async function adoptOldCache(vault) {
  const keys = []
  try {
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i))
  } catch {
    return
  }
  const unsent = keys
    .filter((k) => k?.startsWith('gym:day:'))
    .map((k) => readLocal(k.slice(4)))
    .filter((d) => d?.dirty && d.workout?.date && !vault.get(`workout:${d.workout.date}`))
  if (unsent.length)
    await vault.putMany(unsent.map((d) => [`workout:${d.workout.date}`, d.workout]))
  keys.filter((k) => OLD_CACHE.test(k || '')).forEach((k) => localStorage.removeItem(k))
}

/** Data stored the old way on the server: copy in what this device doesn't have. */
async function migrateLegacy(vault) {
  const { records } = await vault.request('legacy')
  const missing = records.filter((r) => vault.get(r.id) === null).map((r) => [r.id, r.value])
  if (missing.length) await vault.putMany(missing)
  return true
}

/** Open the signed-in person's vault (called by _app with the page's `me`). Browser only. */
export const openGymVault = (uid) =>
  openVault(uid, { migrate: migrateLegacy, adopt: adoptOldCache })

const NOT_READY = { ready: false, status: 'loading', version: 0, data: null }
const noVault = { subscribe: () => () => {}, getSnapshot: () => NOT_READY }

/** The vault's current state: { ready, status, version, data }, and the vault itself. */
export function useVault() {
  const vault = currentVault() || noVault
  const snap = useSyncExternalStore(vault.subscribe, vault.getSnapshot, vault.getSnapshot)
  return { ...snap, vault: currentVault() }
}

const BUILT_IN_LIBRARY = { exercises: BUILT_IN, muscles: MUSCLES }

// Each exercise's sessions, worked out once per version of your data.
const historiesCache = new WeakMap()
function historiesFor(data) {
  if (!historiesCache.has(data)) historiesCache.set(data, historiesOf(data))
  return historiesCache.get(data)
}

const knownIn = (data) => (id) => isBuiltIn(id) || Boolean(data?.custom[id])

/** Your exercise library and notes, with actions to add an exercise and change a note. */
export function useLibrary() {
  const { ready, data, vault } = useVault()

  const library = useMemo(() => (ready ? libraryOf(data, BUILT_IN_LIBRARY) : null), [ready, data])

  /** Add one of your own; returns it (or the one you already have by that name). */
  const addExercise = useCallback(
    async (input) => {
      const exercise = cleanCustomExercise(input)
      if (!exercise) throw new RangeError('Give the exercise a name.')
      const existing = vault.get(`custom:${exercise.id}`)
      if (existing) return existing
      await vault.put(`custom:${exercise.id}`, exercise)
      return exercise
    },
    [vault]
  )

  const setNote = useCallback(
    (id, note) => {
      const text = String(note ?? '')
        .trim()
        .slice(0, 1000)
      return vault.put(`note:${id}`, text || null)
    },
    [vault]
  )

  return { library, error: null, addExercise, setNote }
}

const EMPTY_TIME = new Date(0).toISOString()

/**
 * One day's workout. Snapshot: { workout, stats, sync, edit, loadStats }, sync being
 * 'loading' | 'saved' | 'saving' | 'offline' | 'error'.
 */
export function useWorkout(date) {
  const { ready, status, data, vault } = useVault()
  const [extra, setExtra] = useState([])
  const workout = data?.workouts[date] || { date, entries: [], updated: EMPTY_TIME }
  const ids = workout.entries.map((e) => e.ex).join(',')
  const stats = useMemo(
    () =>
      ready
        ? statsFor(historiesFor(data), [...ids.split(',').filter(Boolean), ...extra], date)
        : {},
    [ready, data, ids, extra, date]
  )

  /**
   * Change the workout: `fn` gets the current entries and returns the new ones; `patch` sets
   * other fields (such as `day`, the programme day this session is).
   */
  const edit = useCallback(
    (fn, patch = {}) => {
      const current = vault.get(`workout:${date}`) || { date, entries: [] }
      const next = cleanWorkout(
        { ...current, ...patch, entries: fn(current.entries), updated: new Date().toISOString() },
        knownIn(vault.getSnapshot().data)
      )
      vault.put(`workout:${date}`, next?.entries.length ? next : null)
    },
    [vault, date]
  )

  /** Show last-time stats for exercises just added to the day (one id or a list). */
  const loadStats = useCallback(
    (exerciseIds) => setExtra((x) => [...x, ...[].concat(exerciseIds)]),
    []
  )

  return { workout: ready ? workout : null, stats, sync: status, edit, loadStats }
}

/** Every session of one exercise, newest first, and your bests. */
export function useExerciseHistory(id) {
  const { ready, data } = useVault()
  return useMemo(() => {
    if (!ready) return null
    const history = historiesFor(data)[id] || []
    return { history, stats: exerciseStats(history) }
  }, [ready, data, id])
}

/** Every exercise's sessions, newest first: { id: [{ date, sets }] }. */
export function useHistories() {
  const { ready, data } = useVault()
  return ready ? historiesFor(data) : {}
}

/** Every workout with sets, newest first. */
export function useWorkoutList() {
  const { ready, data } = useVault()
  return useMemo(() => (ready ? workoutsNewestFirst(data) : null), [ready, data])
}

/** What one day's workout added up to (summary.mjs); `day` is its programme day, if any. */
export function useSessionSummary(workout, day) {
  const { ready, data } = useVault()
  return useMemo(
    () =>
      ready
        ? summariseSession(workout, {
            histories: historiesFor(data),
            workouts: workoutsNewestFirst(data),
            day,
          })
        : null,
    [ready, data, workout, day]
  )
}

/** Store an import: your new exercises, then workouts for days you haven't logged here. */
export async function importWorkouts({ exercises = [], workouts = [] }) {
  const vault = currentVault()
  const customs = exercises
    .slice(0, 200)
    .map(cleanCustomExercise)
    .filter((e) => e && !vault.get(`custom:${e.id}`))
  if (customs.length) await vault.putMany(customs.map((e) => [`custom:${e.id}`, e]))
  const clean = importable(vault.getSnapshot().data, workouts, knownIn(vault.getSnapshot().data))
  if (clean.length) await vault.putMany(clean.map((w) => [`workout:${w.date}`, w]))
  return { imported: clean.length, kept: workouts.length - clean.length }
}

/**
 * Read a backup file: { createdAt, missing: [[id, value]], kept }, `missing` being the records this
 * account doesn't have and `kept` how many it does. Nothing is changed. Throws if it isn't one.
 */
export function openBackup(text) {
  const vault = currentVault()
  const { createdAt, records } = readBackup(text, { cleanExercise: cleanCustomExercise, isBuiltIn })
  const missing = records.filter(([id]) => vault.get(id) === null)
  return { createdAt, missing, kept: records.length - missing.length }
}

/** Store the missing records from openBackup. */
export const restoreBackup = (missing) => currentVault().putMany(missing)

/** Is a coach set up on the server? Remembered between visits. */
function useCoachConfigured() {
  const [configured, setConfigured] = useState(() => readLocal('coach-configured', false))
  useEffect(() => {
    api('coach').then(
      (d) => {
        setConfigured(d.configured)
        writeLocal('coach-configured', d.configured)
      },
      () => {}
    )
  }, [])
  return configured
}

/** Your runs from Strava (kept on the server), for the coach; none if unavailable. */
async function recentRuns(date) {
  try {
    return (await api(`runs?date=${date}`)).runs || []
  } catch {
    return []
  }
}

/**
 * Your plan as of `date`: profile, approved programme, draft, the next day and today's targets,
 * with actions. Actions resolve to something truthy on success, null on failure (see `error`).
 */
export function usePlan(date) {
  const { ready, data, vault } = useVault()
  const coach = useCoachConfigured()
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(null) // what's in progress: 'profile' | 'approve' | 'draft' …

  const plan = useMemo(
    () =>
      ready ? { ...planFor(data, historiesFor(data), date), past: pastPlansOf(data), coach } : null,
    [ready, data, date, coach]
  )

  const run = async (what, task) => {
    setBusy(what)
    setError(null)
    try {
      return (await task()) ?? true
    } catch (e) {
      setError(e.message)
      return null
    } finally {
      setBusy(null)
    }
  }

  const input = async (mode, feedback) => {
    const library = libraryOf(data, BUILT_IN_LIBRARY)
    return coachInput(data, library, historiesFor(data), {
      mode,
      feedback,
      runs: await recentRuns(date),
      today: date,
      isBuiltIn,
    })
  }

  const draft = (mode, feedback) =>
    run('draft', async () => {
      const body = { input: await input(mode, feedback) }
      const { draft: d } = await api('coach', { method: 'POST', body })
      await vault.put('draft', d)
    })

  // A plan pasted back from a Claude chat; resolves to the exercise ids it left out, or null.
  const paste = (text) =>
    run('paste', async () => {
      const { programme, skipped } = readPastedPlan(text, knownIn(data))
      await vault.put('draft', programme)
      return skipped
    })

  // The coach's request as text, for copying into a Claude chat. Errors show on the page.
  const requestText = async (mode, feedback) => {
    setError(null)
    try {
      return planRequestText(await input(mode, feedback))
    } catch (e) {
      setError(e.message)
      throw e
    }
  }

  return {
    plan,
    error,
    busy,
    saveProfile: (profile) => run('profile', () => vault.put('profile', cleanProfile(profile))),
    approve: () =>
      run('approve', async () => {
        if (!data.draft) throw new RangeError('There is no draft to approve.')
        await vault.putMany([
          ...switchPlan(data, data.draft, { now: new Date().toISOString() }),
          ['draft', null],
        ])
      }),
    /** Go back to a past plan; your current one takes its place in the list. */
    restore: (key) =>
      run('restore', async () => {
        const past = data.pastPlans[key]
        if (!past) throw new RangeError('That plan is no longer here.')
        await vault.putMany(switchPlan(data, past, { now: new Date().toISOString(), from: key }))
      }),
    discard: () => run('discard', () => vault.put('draft', null)),
    draft,
    paste,
    requestText,
  }
}

/** Charts data for /gym/progress, worked out here. */
export function useProgress(date) {
  const { ready, data, vault } = useVault()
  const progress = useMemo(
    () =>
      ready ? progressOf(data, libraryOf(data, BUILT_IN_LIBRARY), historiesFor(data), date) : null,
    [ready, data, date]
  )
  return { data: progress, error: null }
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
