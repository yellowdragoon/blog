import { gymRoute } from '@/lib/gym/api'
import { cleanCustomExercise } from '@/lib/gym/library'
import { addCustomExercise, importWorkouts } from '@/lib/gym/store'

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } }

// POST { exercises: [{ name, muscle }], workouts: [...] } → { imported }
// Creates the custom exercises first, then stores the workouts. Days you've already logged here
// are left alone, so running an import twice is safe.
export default gymRoute({
  async POST(req, res, uid) {
    const { exercises = [], workouts = [] } = req.body || {}
    if (!Array.isArray(exercises) || !Array.isArray(workouts) || workouts.length > 5000) {
      throw new RangeError('Send exercises and workouts as lists.')
    }
    for (const e of exercises.slice(0, 200)) {
      const clean = cleanCustomExercise(e)
      if (clean) await addCustomExercise(uid, clean)
    }
    return importWorkouts(uid, workouts, { keepExisting: true })
  },
})
