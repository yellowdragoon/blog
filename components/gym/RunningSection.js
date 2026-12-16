import { useRouter } from 'next/router'
import { BarChart, LineChart, TableView } from './charts'
import { clock, pace } from '@/lib/gym/runs.mjs'
import { formatDate, useRuns } from '@/lib/gym/client'

const OUTCOMES = {
  connected: 'Strava connected. Your runs are copied below.',
  cancelled: 'Strava wasn’t connected: you cancelled on Strava.',
  expired: 'That Strava sign-in expired. Try again.',
  'no-access':
    'Strava needs “View data about your activities” ticked to read your runs. Try again.',
  failed: 'Strava couldn’t be connected. Try again in a minute.',
  'not-set-up': 'Strava isn’t set up on this site yet.',
}

const short = (d) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })

function Stat({ value, label }) {
  return (
    <div className="flex-1 rounded-xl border border-gray-200 p-3 dark:border-gray-800">
      <div className="text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100">{value}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  )
}

/** Running from Strava: connect, weekly distance, pace trend, estimated 10K, recent runs. */
export default function RunningSection({ today }) {
  const { query } = useRouter()
  const { data, error, syncing, sync, disconnect } = useRuns(today)
  const outcome = OUTCOMES[query.strava]

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">Running</h2>
        <p className="text-sm text-gray-500">From Strava, which stays where you record runs.</p>
      </div>
      {outcome && <p className="rounded-lg bg-gray-100 p-3 text-sm dark:bg-gray-900">{outcome}</p>}
      {error && <p className="text-sm text-amber-600">{error}</p>}
      {!data ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : !data.configured && !data.connected ? (
        <p className="text-sm text-gray-500">
          Strava isn’t set up yet: add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET to the site’s
          environment.
        </p>
      ) : !data.connected ? (
        // A full page load on purpose: this API route redirects you to Strava.
        // eslint-disable-next-line @next/next/no-html-link-for-pages
        <a
          href="/api/gym/strava/connect"
          className="block rounded-lg bg-[#fc4c02] py-3 text-center font-bold text-white"
        >
          Connect with Strava
        </a>
      ) : (
        <Runs data={data} syncing={syncing} sync={sync} disconnect={disconnect} />
      )}
    </section>
  )
}

function Runs({ data, syncing, sync, disconnect }) {
  const { weeks, estimate, runs } = data
  const thisWeek = weeks[weeks.length - 1]
  const avg4 = Math.round((weeks.slice(-4).reduce((n, w) => n + w.km, 0) / 4) * 10) / 10
  const paced = runs
    .filter((r) => r.km >= 3)
    .slice()
    .reverse()
  return (
    <div className="space-y-5">
      <div className="flex gap-2">
        <Stat value={estimate ? clock(estimate.sec) : '–'} label="est. 10K, last 90 days" />
        <Stat value={`${thisWeek?.km || 0} km`} label="this week" />
        <Stat value={`${avg4} km`} label="a week, last 4" />
      </div>
      {estimate && (
        <p className="-mt-3 text-xs text-gray-500">
          10K estimate from your {estimate.from.km} km on {short(estimate.from.date)} (
          {clock(estimate.from.sec)}), by Riegel’s formula.
        </p>
      )}

      <div>
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
          Kilometres per week
        </h3>
        <BarChart
          title="Running kilometres per week over the last 12 weeks"
          data={weeks.map((w, i) => ({
            key: w.week,
            label: i % 3 === 0 || i === weeks.length - 1 ? short(w.week) : '',
            value: w.km,
            tip: `Week of ${short(w.week)}: ${w.km} km, ${w.runs} run${w.runs === 1 ? '' : 's'}`,
          }))}
        />
        <TableView
          caption="Running kilometres per week"
          columns={['Week of', 'km', 'Runs']}
          rows={weeks.map((w) => [short(w.week), w.km, w.runs])}
        />
      </div>

      {paced.length >= 2 && (
        <div>
          <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Pace per km, runs of 3 km or more
          </h3>
          <p className="text-xs text-gray-500">Lower is faster.</p>
          <LineChart
            title="Average pace per kilometre for each run"
            format={(v) => clock(v)}
            points={paced.map((r) => ({
              date: r.date,
              value: Math.round(pace(r)),
              tip: `${short(r.date)}: ${r.km} km in ${clock(r.sec)} · ${clock(pace(r))}/km`,
            }))}
          />
        </div>
      )}

      <div>
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">Recent runs</h3>
        {runs.length === 0 ? (
          <p className="text-sm text-gray-500">No runs in the last six months.</p>
        ) : (
          <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
            {runs.slice(0, 8).map((r) => (
              <li key={r.id} className="flex items-baseline gap-2 py-2">
                <span className="w-16 shrink-0 text-gray-500">
                  {formatDate(r.date, { weekday: false })}
                </span>
                <span className="flex-1 truncate">{r.name}</span>
                <span className="tabular-nums text-gray-700 dark:text-gray-300">
                  {r.km.toFixed(1)} km · {clock(pace(r))}/km
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex items-center gap-3 text-xs text-gray-500">
        <span className="flex-1">
          {syncing
            ? 'Copying runs from Strava…'
            : data.lastSync
              ? `Copied ${formatDate(new Date(data.lastSync * 1000).toISOString().slice(0, 10), { weekday: false })}`
              : ''}
        </span>
        <button type="button" onClick={sync} disabled={syncing} className="underline">
          Sync now
        </button>
        <button
          type="button"
          onClick={() => {
            if (confirm('Disconnect Strava? Runs already copied stay here.')) disconnect()
          }}
          className="underline"
        >
          Disconnect
        </button>
      </div>
    </div>
  )
}
