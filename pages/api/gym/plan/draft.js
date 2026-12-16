import { gymRoute } from '@/lib/gym/api'
import { coachConfigured, draftProgramme, summariseHistory } from '@/lib/gym/coach'
import { isBuiltIn } from '@/lib/gym/library'
import { summariseRuns } from '@/lib/gym/runs.mjs'
import { getRuns } from '@/lib/gym/strava'
import {
  cleanProfile,
  getDraft,
  getHistories,
  getLibrary,
  getProfile,
  getProgramme,
  listWorkouts,
  setDraft,
} from '@/lib/gym/store'

// The Hobby plan caps functions at 60 seconds; the coach call itself stops at 55 (see coach.js).
export const config = { maxDuration: 60 }

const RECENT_DAYS = 90

// POST { mode: 'new' | 'review' | 'revise', feedback? } → { draft }
//   new     a fresh programme from your profile and history
//   review  revise your approved programme in light of how it's going
//   revise  redo the current draft with your feedback
export default gymRoute({
  async POST(req, res, uid) {
    if (!coachConfigured())
      throw new RangeError('The coach isn’t set up: ANTHROPIC_API_KEY is missing.')
    const mode = ['new', 'review', 'revise'].includes(req.body?.mode) ? req.body.mode : 'new'
    const feedback =
      typeof req.body?.feedback === 'string' ? req.body.feedback.trim().slice(0, 2000) : ''

    const [profile, library, workouts, programme, draft] = await Promise.all([
      getProfile(uid),
      getLibrary(uid),
      listWorkouts(uid, { limit: 100 }),
      getProgramme(uid),
      getDraft(uid),
    ])
    const current = mode === 'review' ? programme : mode === 'revise' ? draft : null
    if (mode !== 'new' && !current) throw new RangeError('There is no plan to revise.')

    // Your own exercises are offered only if you've done them lately (old gyms' machines aren't).
    const histories = await getHistories(
      uid,
      library.exercises.map((e) => e.id),
      { all: true }
    )
    const cutoff = new Date(Date.now() - RECENT_DAYS * 864e5).toISOString().slice(0, 10)
    const exercises = library.exercises.filter(
      (e) => isBuiltIn(e.id) || (histories[e.id] || []).some((d) => d.date >= cutoff)
    )
    const today = new Date().toISOString().slice(0, 10)
    const runs = await getRuns(uid)
    const historyText = `${summariseHistory({ exercises: library.exercises, histories, workouts })}\n\n### Running (from Strava)\n${summariseRuns(runs, today)}`

    const next = await draftProgramme({
      profile: cleanProfile(profile || {}),
      exercises,
      historyText,
      current,
      feedback,
      mode: mode === 'review' ? 'review' : 'new',
    })
    await setDraft(uid, next)
    return { draft: next }
  },
})
