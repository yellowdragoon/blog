import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanActivity, clock, estimate10k, summariseRuns, weeklyKm } from './runs.mjs'

const strava = (over = {}) => ({
  id: 123,
  name: 'Morning Run',
  sport_type: 'Run',
  start_date_local: '2026-12-12T08:30:00Z',
  distance: 5012.3,
  moving_time: 1950,
  total_elevation_gain: 21.4,
  average_heartrate: 158.6,
  ...over,
})

test('cleanActivity keeps runs and drops the rest', () => {
  assert.deepEqual(cleanActivity(strava()), {
    id: '123',
    date: '2026-12-12',
    name: 'Morning Run',
    km: 5.012,
    sec: 1950,
    elev: 21,
    hr: 159,
    type: 'Run',
  })
  assert.equal(cleanActivity(strava({ sport_type: 'Ride' })), null)
  assert.equal(cleanActivity(strava({ distance: 0 })), null)
  assert.equal(cleanActivity(strava({ sport_type: undefined, type: 'TrailRun' })).type, 'TrailRun')
})

test('clock formats minutes and hours', () => {
  assert.equal(clock(342), '5:42')
  assert.equal(clock(4020), '1:07:00')
})

test('estimate10k uses the best run of 3 km or more since the cutoff', () => {
  const runs = [
    { date: '2026-12-12', km: 5, sec: 1950 },
    { date: '2026-12-01', km: 2, sec: 600 }, // too short
    { date: '2026-06-01', km: 10, sec: 3000 }, // too old
    { date: '2026-11-20', km: 10, sec: 4200 },
  ]
  const est = estimate10k(runs, '2026-09-16')
  assert.equal(est.from.date, '2026-12-12')
  assert.equal(est.sec, Math.round(1950 * 2 ** 1.06))
  assert.equal(estimate10k([], '2026-01-01'), null)
})

test('weeklyKm sums distance per Monday week', () => {
  const out = weeklyKm(
    [
      { date: '2026-12-15', km: 5 },
      { date: '2026-12-14', km: 3.25 },
      { date: '2026-12-09', km: 10 },
    ],
    '2026-12-15',
    2
  )
  assert.deepEqual(out, [
    { week: '2026-12-07', km: 10, runs: 1 },
    { week: '2026-12-14', km: 8.3, runs: 2 },
  ])
})

test('summariseRuns says when there are none', () => {
  assert.equal(summariseRuns([], '2026-12-15'), 'No runs recorded.')
  assert.match(
    summariseRuns([{ date: '2026-12-12', km: 5, sec: 1950, hr: null }], '2026-12-15'),
    /Estimated 10K/
  )
})
