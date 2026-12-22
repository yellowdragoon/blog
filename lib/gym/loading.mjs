// Warm-up sets and which plates to put on the bar. No I/O here, so it can be tested on its own.

/** Plates a gym usually has, in kg, heaviest first. */
export const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25]
/** Bar weights to choose from, in kg. */
export const BARS = [20, 15, 10]

/**
 * Plates for each side of a bar to reach `kg`: { side: [20, 2.5], short } where `short` is how many
 * kg the plates can't make up (0 when it's exact). Null when `kg` is less than the bar.
 */
export function platesFor(kg, bar = 20) {
  if (!(kg >= bar)) return null
  let left = (kg - bar) / 2
  const side = []
  for (const p of PLATES) {
    while (left >= p) {
      side.push(p)
      left -= p
    }
  }
  return { side, short: Math.round(left * 2 * 100) / 100 }
}

// [share of the working weight, reps]. A barbell lift takes one more: the weights are heavier.
const BARBELL_STEPS = [
  [0.5, 8],
  [0.7, 5],
  [0.85, 2],
]
const STEPS = [
  [0.5, 8],
  [0.75, 4],
]

/**
 * Warm-up sets on the way to `kg`: [{ kg, reps }], lightest first. `step` is the smallest jump the
 * kit allows and `bar` the empty bar, if it's a barbell lift (always the first set then).
 * Light weights get fewer sets, or none.
 */
export function warmUps(kg, { step = 2.5, bar = 0 } = {}) {
  if (!(kg > 0) || kg <= bar) return []
  const sets = bar ? [{ kg: bar, reps: 10 }] : []
  for (const [share, reps] of bar ? BARBELL_STEPS : STEPS) {
    const w = Math.round((kg * share - bar) / step) * step + bar
    const last = sets[sets.length - 1]?.kg ?? 0
    // Skip a jump too small to be worth a set, or one that's nearly the working weight.
    if (w - last >= Math.max(step, kg * 0.12) && kg - w >= Math.max(step, kg * 0.1)) {
      sets.push({ kg: w, reps })
    }
  }
  return sets
}
