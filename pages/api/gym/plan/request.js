import { gymRoute } from '@/lib/gym/api'
import { planRequestText } from '@/lib/gym/coach'
import { coachInput, planRequestBody } from '@/lib/gym/coach-input'

// POST { mode: 'new' | 'review' | 'revise', feedback? } → { text }
// The coach's request as text, to paste into a Claude chat yourself (no API key needed).
export default gymRoute({
  async POST(req, res, uid) {
    const { mode, feedback } = planRequestBody(req.body)
    return { text: planRequestText(await coachInput(uid, mode, feedback)) }
  },
})
