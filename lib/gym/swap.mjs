// Doing a different exercise today because the planned one is taken: what to offer, what it does
// to the day's entries, and the target it inherits. No I/O here, so it can be tested on its own.
//
// A swapped-in entry carries `for`, the planned exercise it stands in for. The plan itself doesn't
// change: next time, the planned exercise is back.
import { nextTarget } from './programme.mjs'

// Exercises that train the same movement, closest swaps for each other.
const MOVEMENTS = [
  ['barbell-bench-press', 'dumbbell-bench-press', 'incline-dumbbell-press', 'push-up'],
  ['machine-chest-fly', 'dumbbell-fly'],
  ['machine-shoulder-press', 'seated-dumbbell-shoulder-press', 'barbell-overhead-press'],
  ['machine-rear-delt-fly', 'dumbbell-rear-delt-fly'],
  ['lat-pulldown', 'close-grip-lat-pulldown', 'pull-up'],
  ['seated-cable-row', 'one-arm-dumbbell-row', 'barbell-row'],
  ['dumbbell-curl', 'hammer-curl', 'incline-dumbbell-curl', 'barbell-curl', 'cable-curl'],
  ['cable-triceps-pushdown', 'overhead-dumbbell-triceps-extension', 'skull-crusher'],
  ['leg-extension', 'goblet-squat', 'bulgarian-split-squat', 'dumbbell-lunge'],
  ['leg-curl', 'dumbbell-romanian-deadlift', 'barbell-romanian-deadlift'],
  ['cable-crunch', 'hanging-knee-raise'],
]
const movementOf = (id) => MOVEMENTS.findIndex((m) => m.includes(id))

// The smallest jump worth suggesting for each kind of kit.
const INCREMENT = { dumbbell: 1 }
export const stepFor = (exercise) => INCREMENT[exercise?.equipment] || 2.5

/**
 * Exercises to offer instead of `exercise`: { same: [], muscle: [] } for the same movement and the
 * same muscle, the ones you've done most first. `exclude` is a Set of ids already in the day.
 */
export function alternatives(exercise, exercises, { exclude, histories = {} }) {
  const times = (e) => (histories[e.id] || []).length
  const pool = exercises
    .filter((e) => e.id !== exercise.id && !exclude.has(e.id))
    .sort((a, b) => times(b) - times(a))
  const movement = movementOf(exercise.id)
  const same = pool.filter((e) => movement >= 0 && movementOf(e.id) === movement)
  const muscle = pool.filter(
    (e) => e.muscle === exercise.muscle && e.muscle !== 'other' && !same.includes(e)
  )
  return { same, muscle }
}

/**
 * The day's entries after swapping `from` for `to`. Sets already logged are kept: the new exercise
 * goes in after them. Swapping a stand-in back to the planned exercise clears the link.
 */
export function swapEntries(entries, from, to) {
  const i = entries.findIndex((e) => e.ex === from)
  if (i < 0 || from === to) return entries
  const planned = entries[i].for || from
  const rest = entries.filter((e) => e.ex !== from || e.sets.length)
  // Already in the day (going back to an exercise that was swapped part-way): nothing to add.
  if (rest.some((e) => e.ex === to)) return rest
  const entry = { ex: to, sets: [], ...(planned === to ? {} : { for: planned }) }
  const at = entries[i].sets.length ? i + 1 : i
  return [...rest.slice(0, at), entry, ...rest.slice(at)]
}

/**
 * The plan item and target for a stand-in: the planned sets and reps (less the ones done on the
 * planned exercise before swapping), at a weight from your own history with the new exercise.
 * With no history `kg` is null, meaning you choose. `maxKg` caps the weight, if the kit does.
 */
export function standIn(plan, { exercise, history = [], done = 0, maxKg = null }) {
  const item = {
    ...plan,
    ex: exercise.id,
    sets: Math.max(1, plan.sets - done),
    startKg: 0,
    incrementKg: stepFor(exercise),
    note: '',
  }
  delete item.maxKg
  delete item.next
  if (maxKg) item.maxKg = maxKg
  if (history[0]?.sets?.length) return { plan: item, target: nextTarget(item, history) }
  const bodyweight = exercise.equipment === 'bodyweight'
  return {
    plan: item,
    target: {
      kg: bodyweight ? 0 : null,
      reps: Array.from({ length: item.sets }, () => plan.repMin),
      reason: bodyweight
        ? 'First time doing this: stop a rep or two short of failure.'
        : `First time doing this: start with a weight you could lift about ${plan.repMin + 2} times.`,
    },
  }
}
