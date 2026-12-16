import { gymRoute } from '@/lib/gym/api'
import { coachConfigured, draftProgramme } from '@/lib/gym/coach'
import { coachInput, planRequestBody } from '@/lib/gym/coach-input'
import { setDraft } from '@/lib/gym/store'

// The Hobby plan caps functions at 60 seconds; the coach call itself stops at 55 (see coach.js).
export const config = { maxDuration: 60 }

// POST { mode: 'new' | 'review' | 'revise', feedback? } → { draft }  (modes: see coach-input.js)
export default gymRoute({
  async POST(req, res, uid) {
    if (!coachConfigured())
      throw new RangeError('The coach isn’t set up: add GROQ_API_KEY (free) or ANTHROPIC_API_KEY.')
    const { mode, feedback } = planRequestBody(req.body)
    const next = await draftProgramme(await coachInput(uid, mode, feedback))
    await setDraft(uid, next)
    return { draft: next }
  },
})
