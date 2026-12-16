import { gymRoute } from '@/lib/gym/api'
import { planFor } from '@/lib/gym/plan'
import { approveDraft, cleanProfile, setDraft, setProfile } from '@/lib/gym/store'
import { isDate } from '@/lib/gym/workout.mjs'

// GET ?date=                      → { profile, programme, draft, next, targets, coach }
// PUT { action: 'profile', profile } | { action: 'approve' } | { action: 'discard' }
//                                 → the same, after the change
export default gymRoute({
  async GET(req, res, uid) {
    if (!isDate(req.query.date)) throw new RangeError('Give a date as YYYY-MM-DD.')
    return planFor(uid, req.query.date)
  },
  async PUT(req, res, uid) {
    const { action, date } = req.body || {}
    if (!isDate(date)) throw new RangeError('Give a date as YYYY-MM-DD.')
    if (action === 'profile') await setProfile(uid, cleanProfile(req.body.profile))
    else if (action === 'approve') {
      if (!(await approveDraft(uid))) throw new RangeError('There is no draft to approve.')
    } else if (action === 'discard') await setDraft(uid, null)
    else throw new RangeError('Unknown action.')
    return planFor(uid, date)
  },
})
