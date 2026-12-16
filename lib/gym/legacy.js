// Gym data stored the old way, readable on the server (gym:<uid>:workout:<date>, :profile, …).
// Each device that finds it moves it into its records once (see vault.js); then it's deleted.
import { command } from '@/lib/redis'

const k = (uid, ...parts) => ['gym', uid, ...parts].join(':')
const SINGLE = ['profile', 'programme', 'draft']

const parse = (raw) => {
  try {
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

const pairs = (flat) => {
  const out = []
  for (let i = 0; i + 1 < (flat || []).length; i += 2) out.push([flat[i], flat[i + 1]])
  return out
}

/** Is any old-style data left for this person? */
export async function hasLegacy(uid) {
  const keys = [...SINGLE, 'custom', 'notes', 'dates'].map((p) => k(uid, p))
  return Number(await command(['EXISTS', ...keys])) > 0
}

async function legacyWorkouts(uid) {
  const dates = (await command(['ZRANGE', k(uid, 'dates'), 0, -1])) || []
  const out = []
  for (let i = 0; i < dates.length; i += 50) {
    const chunk = dates.slice(i, i + 50)
    const raw = await command(['MGET', ...chunk.map((d) => k(uid, 'workout', d))])
    raw.forEach((r) => {
      const w = parse(r)
      if (w) out.push(w)
    })
  }
  return { dates, workouts: out }
}

/** Everything, as records: [{ id, value }]. */
export async function exportLegacy(uid) {
  const [{ workouts }, custom, notes, ...single] = await Promise.all([
    legacyWorkouts(uid),
    command(['HGETALL', k(uid, 'custom')]),
    command(['HGETALL', k(uid, 'notes')]),
    ...SINGLE.map((p) => command(['GET', k(uid, p)])),
  ])
  return [
    ...workouts.map((w) => ({ id: `workout:${w.date}`, value: w })),
    ...pairs(custom)
      .map(([id, v]) => ({ id: `custom:${id}`, value: parse(v) }))
      .filter((r) => r.value),
    ...pairs(notes).map(([id, note]) => ({ id: `note:${id}`, value: note })),
    ...SINGLE.map((p, i) => ({ id: p, value: parse(single[i]) })).filter((r) => r.value),
  ]
}

/** Delete the old copy, every key it used. */
export async function deleteLegacy(uid) {
  const { dates, workouts } = await legacyWorkouts(uid)
  const custom = (await command(['HKEYS', k(uid, 'custom')])) || []
  const exercises = new Set([...custom, ...workouts.flatMap((w) => w.entries.map((e) => e.ex))])
  const keys = [
    ...dates.map((d) => k(uid, 'workout', d)),
    ...[...exercises].map((ex) => k(uid, 'hist', ex)),
    ...[...SINGLE, 'custom', 'notes', 'dates'].map((p) => k(uid, p)),
  ]
  for (let i = 0; i < keys.length; i += 100) await command(['DEL', ...keys.slice(i, i + 100)])
}
