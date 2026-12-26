import { gymRoute } from '@/lib/gym/api'
import { cleanCoachInput, coachConfigured, draftProgramme, voiceConfigured } from '@/lib/gym/coach'

// The Hobby plan caps functions at 60 seconds; the coach call itself stops at 55 (see coach.js).
export const config = { maxDuration: 60, api: { bodyParser: { sizeLimit: '1mb' } } }

// GET → { configured, voice }   POST { input } → { draft }
// Your device builds what the coach is told (derive.mjs → coachInput); this passes it to the model
// and returns the programme. Nothing is stored or logged here.
export default gymRoute({
  GET: () => ({ configured: coachConfigured(), voice: voiceConfigured() }),
  async POST(req) {
    if (!coachConfigured())
      throw new RangeError('The coach isn’t set up: add GROQ_API_KEY (free) or ANTHROPIC_API_KEY.')
    return { draft: await draftProgramme(cleanCoachInput(req.body?.input)) }
  },
})
