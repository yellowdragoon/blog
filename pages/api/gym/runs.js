import { gymRoute } from '@/lib/gym/api'
import { estimate10k, weeklyKm } from '@/lib/gym/runs.mjs'
import { disconnect, getRuns, stravaConfigured, stravaStatus, syncRuns } from '@/lib/gym/strava'
import { isDate } from '@/lib/gym/workout.mjs'

const DAY = 864e5

async function summary(uid, today) {
  const [status, runs] = await Promise.all([stravaStatus(uid), getRuns(uid)])
  const since = (days) => new Date(Date.parse(today) - days * DAY).toISOString().slice(0, 10)
  return {
    configured: stravaConfigured(),
    ...status,
    weeks: weeklyKm(runs, today, 12),
    estimate: estimate10k(runs, since(90)),
    runs: runs.filter((r) => r.date >= since(183) && r.date <= today),
  }
}

const dateOf = (req) => {
  const d = String(req.query.date || '')
  if (!isDate(d)) throw new RangeError('Give a date as YYYY-MM-DD.')
  return d
}

// GET ?date= → runs and running numbers; POST ?date= → copy new runs from Strava first;
// DELETE → disconnect Strava (runs already copied stay).
export default gymRoute({
  GET: (req, res, uid) => summary(uid, dateOf(req)),
  async POST(req, res, uid) {
    const today = dateOf(req)
    await syncRuns(uid)
    return summary(uid, today)
  },
  async DELETE(req, res, uid) {
    await disconnect(uid)
    return { connected: false }
  },
})
