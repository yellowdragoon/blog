import data from '@/data/gym/exercises.json'

// The built-in exercises, plus helpers to merge in the ones you add yourself.
export const MUSCLES = data.muscles
/** The equipment at the gym, as a starting point for your profile. */
export const DEFAULT_EQUIPMENT = data.equipment
export const BUILT_IN = data.exercises
const builtInIds = new Set(BUILT_IN.map((e) => e.id))

export const isBuiltIn = (id) => builtInIds.has(id)

export function slugify(name) {
  return String(name)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .slice(0, 60)
    .replace(/-+$/, '')
}

/** A custom exercise as stored, or null. Its id is `c-<slug>`, so it never clashes with a built-in. */
export function cleanCustomExercise(input) {
  const name = typeof input?.name === 'string' ? input.name.trim().slice(0, 80) : ''
  const slug = slugify(name)
  if (!slug) return null
  const muscle = MUSCLES[input.muscle] ? input.muscle : 'other'
  return { id: `c-${slug}`, name, muscle, equipment: 'other', aliases: [], custom: true }
}

/** Find the library exercise a free-text name (e.g. from a FitNotes export) refers to. */
export function matchExercise(name, exercises) {
  const want = slugify(name)
  if (!want) return null
  return (
    exercises.find((e) => slugify(e.name) === want) ||
    exercises.find((e) => (e.aliases || []).some((a) => slugify(a) === want)) ||
    null
  )
}
