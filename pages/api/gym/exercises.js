import { gymRoute } from '@/lib/gym/api'
import { cleanCustomExercise } from '@/lib/gym/library'
import { addCustomExercise, getLibrary, setNote } from '@/lib/gym/store'

// GET                          → { exercises, notes, muscles }
// POST { name, muscle }        → { exercise }: add one of your own
// PUT  { id, note }            → { note }: your note on an exercise (empty clears it)
export default gymRoute({
  async GET(req, res, uid) {
    return getLibrary(uid)
  },
  async POST(req, res, uid) {
    const exercise = cleanCustomExercise(req.body)
    if (!exercise) throw new RangeError('Give the exercise a name.')
    return { exercise: await addCustomExercise(uid, exercise) }
  },
  async PUT(req, res, uid) {
    return { note: await setNote(uid, String(req.body?.id || ''), req.body?.note) }
  },
})
