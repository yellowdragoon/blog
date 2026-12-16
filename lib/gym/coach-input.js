// Everything the coach is told about you, gathered from storage. Server-only.
import { summariseHistory } from '@/lib/gym/coach'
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
} from '@/lib/gym/store'

const RECENT_DAYS = 90
export const PLAN_MODES = ['new', 'review', 'revise']

/**
 * The input for draftProgramme / planRequestText.
 *   new     a fresh programme from your profile and history
 *   review  revise your approved programme in light of how it's going
 *   revise  redo the current draft with your feedback
 */
export async function coachInput(uid, mode, feedback = '') {
  const [profile, library, workouts, programme, draft] = await Promise.all([
    getProfile(uid),
    getLibrary(uid),
    listWorkouts(uid, { limit: 100 }),
    getProgramme(uid),
    getDraft(uid),
  ])
  if (!profile) throw new RangeError('Fill in “About you” first.')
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

  return {
    profile: cleanProfile(profile),
    exercises,
    historyText,
    current,
    feedback,
    mode: mode === 'review' ? 'review' : 'new',
  }
}

/** The mode and feedback from a request body, cleaned. */
export function planRequestBody(body) {
  return {
    mode: PLAN_MODES.includes(body?.mode) ? body.mode : 'new',
    feedback: typeof body?.feedback === 'string' ? body.feedback.trim().slice(0, 2000) : '',
  }
}
