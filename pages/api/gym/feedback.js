import { gymRoute } from '@/lib/gym/api'
import { answerFeedback, cleanFeedbackInput, coachConfigured } from '@/lib/gym/coach'

export const config = { maxDuration: 60, api: { bodyParser: { sizeLimit: '1mb' } } }

// POST { input } → { reply, changes }: what the coach would change after a session. Your device
// builds the input and applies the changes you accept; nothing is stored or logged here.
export default gymRoute({
  async POST(req) {
    if (!coachConfigured()) throw new RangeError('The coach isn’t set up on this site.')
    return answerFeedback(cleanFeedbackInput(req.body?.input))
  },
})
