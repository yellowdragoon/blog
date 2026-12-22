// Training programmes and the progression rules that turn one into each session's targets.
// No I/O here, so it can be tested on its own.
//
// A programme:
//   { name, summary, rationale, notes: [], rotation: [dayId], createdAt, approvedAt,
//     days: [{ id, name, focus, exercises: [{ ex, sets, repMin, repMax, startKg, incrementKg,
//                                              maxKg?, restSec, note, next? }] }],
//     running?: { summary, sessions: [{ name, kind, minutes, description }] },
//     adjusted?: [{ date, said, changes: [text] }] }
// `next` { kg, after } is a weight the coach set for the first session after that date (feedback.mjs).
// `adjusted` lists the changes made after sessions since you approved the plan.
// Days run in `rotation` order: the next session is the day after the last one you trained.

import { isDate, isExerciseId, roundKg } from './workout.mjs'

const DAY_ID = /^[a-z0-9][a-z0-9-]{0,39}$/
export const isDayId = (s) => typeof s === 'string' && DAY_ID.test(s)

const clamp = (n, lo, hi, fallback) => {
  const x = Number(n)
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fallback
}
const text = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : '')

const RUN_KINDS = ['easy', 'tempo', 'intervals', 'long']

/** A weekly running template, or null. Runs are recorded on Strava, so this is guidance only. */
export function cleanRunning(input) {
  if (!input || typeof input !== 'object') return null
  const sessions = (Array.isArray(input.sessions) ? input.sessions : []).slice(0, 4).map((s) => ({
    name: text(s?.name, 60) || 'Run',
    kind: RUN_KINDS.includes(s?.kind) ? s.kind : 'easy',
    minutes: Math.round(clamp(s?.minutes, 10, 180, 30)),
    description: text(s?.description, 600),
  }))
  if (!sessions.length) return null
  return { summary: text(input.summary, 600), sessions }
}

const ADJUSTED = 10
const cleanAdjusted = (input) =>
  (Array.isArray(input) ? input : [])
    .filter((a) => isDate(a?.date) && Array.isArray(a.changes))
    .slice(-ADJUSTED)
    .map((a) => ({
      date: a.date,
      said: text(a.said, 300),
      changes: a.changes
        .map((c) => text(c, 300))
        .filter(Boolean)
        .slice(0, 20),
    }))

/** The programme as it should be stored, or null if it isn't one. */
export function cleanProgramme(input, knownExercise = isExerciseId) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.days)) return null
  const days = []
  const seenDays = new Set()
  for (const d of input.days.slice(0, 7)) {
    const id = String(d?.id || '')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
    if (!isDayId(id) || seenDays.has(id)) continue
    const exercises = []
    const seenEx = new Set()
    for (const e of Array.isArray(d.exercises) ? d.exercises.slice(0, 12) : []) {
      if (!isExerciseId(e?.ex) || !knownExercise(e.ex) || seenEx.has(e.ex)) continue
      seenEx.add(e.ex)
      const repMin = Math.round(clamp(e.repMin, 1, 50, 8))
      const out = {
        ex: e.ex,
        sets: Math.round(clamp(e.sets, 1, 10, 3)),
        repMin,
        repMax: Math.max(repMin, Math.round(clamp(e.repMax, 1, 50, repMin))),
        startKg: roundKg(clamp(e.startKg, 0, 500, 0)),
        incrementKg: roundKg(clamp(e.incrementKg, 0.25, 20, 2.5)),
        restSec: Math.round(clamp(e.restSec, 30, 600, 120)),
        note: text(e.note, 300),
      }
      if (e.maxKg != null && Number(e.maxKg) > 0) out.maxKg = roundKg(clamp(e.maxKg, 1, 500, 500))
      if (isDate(e.next?.after) && Number.isFinite(e.next.kg))
        out.next = { kg: roundKg(clamp(e.next.kg, 0, 500, 0)), after: e.next.after }
      exercises.push(out)
    }
    if (!exercises.length) continue
    seenDays.add(id)
    days.push({ id, name: text(d.name, 40) || id, focus: text(d.focus, 200), exercises })
  }
  if (!days.length) return null
  const adjusted = cleanAdjusted(input.adjusted)
  const rotation = (Array.isArray(input.rotation) ? input.rotation : [])
    .map(String)
    .filter((id) => seenDays.has(id))
  return {
    name: text(input.name, 80) || 'Programme',
    summary: text(input.summary, 600),
    rationale: text(input.rationale, 4000),
    notes: (Array.isArray(input.notes) ? input.notes : [])
      .map((n) => text(n, 300))
      .filter(Boolean)
      .slice(0, 10),
    days,
    rotation: rotation.length ? rotation : days.map((d) => d.id),
    running: cleanRunning(input.running),
    ...(adjusted.length ? { adjusted } : {}),
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : new Date().toISOString(),
    approvedAt: typeof input.approvedAt === 'string' ? input.approvedAt : null,
  }
}

/**
 * The day to train next: the one after the most recent programme day you did.
 * `recent` is workouts newest first ({ day? }).
 */
export function nextDay(programme, recent) {
  const order = programme.rotation
  const last = recent.find((w) => order.includes(w.day))
  if (!last) return order[0]
  return order[(order.indexOf(last.day) + 1) % order.length]
}

const nearestTo = (kg, step) => roundKg(Math.round(kg / step) * step)

/** The heaviest weight used that day and the reps of every set at it. */
function topSets(sets) {
  const kg = Math.max(...sets.map((s) => s.kg))
  return { kg, reps: sets.filter((s) => s.kg === kg).map((s) => s.reps) }
}

function hitAll(top, plan, reps) {
  return top.reps.length >= plan.sets && top.reps.slice(0, plan.sets).every((r) => r >= reps)
}

/** A set at the top weight fell short of the bottom of the range. (Doing fewer sets isn't a miss.) */
const missed = (top, plan) => top.reps.some((r) => r < plan.repMin)

/**
 * Today's target for one planned exercise, by double progression:
 * work up the rep range at a weight; when every set reaches the top, add weight and start again
 * at the bottom. Missing the bottom of the range two sessions running at the same weight means
 * a 10% deload. A session with fewer top sets than planned (a ramp up to one heavy set, say)
 * isn't a miss: it means stay at that weight and build up the sets. `history` is that exercise's sessions before today, newest first.
 * A weight the coach set (`plan.next`) is used once, for the first session after its date.
 * Returns { kg, reps: [per set], reason }.
 */
export function nextTarget(plan, history) {
  const sets = (n) => Array.from({ length: plan.sets }, (_, i) => n(i))
  const last = history[0]
  if (plan.next && (!last?.sets?.length || last.date <= plan.next.after)) {
    return {
      kg: plan.next.kg,
      reps: sets(() => plan.repMin),
      reason: 'Weight set by the coach after your feedback.',
    }
  }
  if (!last?.sets?.length) {
    return {
      kg: plan.startKg,
      reps: sets(() => plan.repMin),
      reason: 'First session on this plan: starting weight from the plan.',
    }
  }
  const top = topSets(last.sets)

  // Bodyweight work progresses by reps alone.
  if (plan.startKg === 0 && top.kg === 0) {
    const reps = sets((i) => Math.min(plan.repMax, (top.reps[i] ?? plan.repMin) + 1))
    return hitAll(top, plan, plan.repMax)
      ? {
          kg: 0,
          reps: sets(() => plan.repMax),
          reason: `All sets at ${plan.repMax}: add weight or a harder version when it feels easy.`,
        }
      : { kg: 0, reps, reason: 'Add a rep to each set.' }
  }

  if (hitAll(top, plan, plan.repMax)) {
    const up = nearestTo(top.kg + plan.incrementKg, plan.incrementKg)
    if (plan.maxKg && up > plan.maxKg) {
      return {
        kg: top.kg,
        reps: sets(() => plan.repMax),
        reason: `At the heaviest weight available (${plan.maxKg} kg): keep the reps and slow the lowering.`,
      }
    }
    return {
      kg: up,
      reps: sets(() => plan.repMin),
      reason: `Hit ${plan.repMax} on every set last time, so +${roundKg(up - top.kg)} kg.`,
    }
  }

  if (missed(top, plan)) {
    const before = history[1]?.sets?.length ? topSets(history[1].sets) : null
    if (before && before.kg === top.kg && missed(before, plan)) {
      const step = plan.incrementKg
      const down = Math.max(0, Math.min(nearestTo(top.kg * 0.9, step), top.kg - step))
      return {
        kg: down,
        reps: sets(() => plan.repMax),
        reason: `Missed ${plan.repMin} reps at ${top.kg} kg twice, so drop ~10% and build back up.`,
      }
    }
    return {
      kg: top.kg,
      reps: sets(() => plan.repMin),
      reason: `Stay at ${top.kg} kg and aim for ${plan.repMin} on every set.`,
    }
  }

  // In the range: one more rep on each set you did, and match your last set on the ones you didn't.
  const lastReps = top.reps[top.reps.length - 1]
  return {
    kg: top.kg,
    reps: sets((i) =>
      Math.min(plan.repMax, Math.max(plan.repMin, i < top.reps.length ? top.reps[i] + 1 : lastReps))
    ),
    reason:
      top.reps.length < plan.sets
        ? `Same weight, all ${plan.sets} sets this time.`
        : `Same weight; add a rep where you can (top of range is ${plan.repMax}).`,
  }
}
