// Runs from Strava: what we keep of an activity, and the numbers for the progress page and
// the coach. No I/O here.
import { lastWeeks, weekOf } from './progress.mjs'

const RUN_TYPES = new Set(['Run', 'TrailRun', 'VirtualRun'])

/** Keep only what we use of a Strava activity; null if it isn't a run. */
export function cleanActivity(a) {
  if (!a || !RUN_TYPES.has(a.sport_type || a.type)) return null
  const m = Number(a.distance)
  const sec = Math.round(Number(a.moving_time))
  if (!(m > 0) || !(sec > 0)) return null
  return {
    id: String(a.id),
    date: String(a.start_date_local || a.start_date || '').slice(0, 10),
    name: String(a.name || 'Run').slice(0, 120),
    km: Math.round(m) / 1000,
    sec,
    elev: Math.round(Number(a.total_elevation_gain) || 0),
    hr: a.average_heartrate ? Math.round(a.average_heartrate) : null,
    type: a.sport_type || a.type,
  }
}

/** Seconds per km. */
export const pace = (run) => run.sec / run.km

/** 5:42 for 342 seconds; 1:07:00 for an hour or more. */
export function clock(sec) {
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}

/** Riegel's formula: the time this run predicts for `km`. */
export const predict = (run, km) => run.sec * (km / run.km) ** 1.06

/**
 * Estimated 10K time from runs of 3 km or more since `from`: the best Riegel prediction.
 * Returns { sec, from: run } or null.
 */
export function estimate10k(runs, from) {
  let best = null
  for (const r of runs) {
    if (r.date < from || r.km < 3) continue
    const sec = predict(r, 10)
    if (!best || sec < best.sec) best = { sec: Math.round(sec), from: r }
  }
  return best
}

/** Kilometres per week for the last `weeks` weeks: [{ week, km, runs }], oldest first. */
export function weeklyKm(runs, today, weeks = 12) {
  const out = Object.fromEntries(
    lastWeeks(today, weeks).map((w) => [w, { week: w, km: 0, runs: 0 }])
  )
  for (const r of runs) {
    const w = out[weekOf(r.date)]
    if (!w || r.date > today) continue
    w.km = Math.round((w.km + r.km) * 10) / 10
    w.runs++
  }
  return Object.values(out)
}

/** A few lines on recent running for the coach. */
export function summariseRuns(runs, today) {
  if (!runs.length) return 'No runs recorded.'
  const since = (days) => new Date(Date.parse(today) - days * 864e5).toISOString().slice(0, 10)
  const recent = runs.filter((r) => r.date >= since(56)).sort((a, b) => (a.date < b.date ? 1 : -1))
  const weeks = weeklyKm(runs, today, 8)
    .reverse()
    .map((w) => `${w.km} km/${w.runs}`)
    .join(', ')
  const est = estimate10k(runs, since(90))
  const lines = [
    `Kilometres/runs per week, most recent week first (last 8 weeks): ${weeks}`,
    est
      ? `Estimated 10K from the last 90 days: ${clock(est.sec)} (from ${est.from.km} km in ${clock(est.from.sec)} on ${est.from.date})`
      : 'No run of 3 km or more in the last 90 days.',
    'Recent runs (date | km | time | pace per km | avg HR):',
    ...recent
      .slice(0, 12)
      .map((r) => `${r.date} | ${r.km} | ${clock(r.sec)} | ${clock(pace(r))} | ${r.hr ?? '–'}`),
  ]
  return lines.join('\n')
}
