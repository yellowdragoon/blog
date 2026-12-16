import Link from 'next/link'
import { useState } from 'react'
import { BandBars, BarChart, LineChart, TableView } from './charts'
import GymShell from './GymShell'
import RunningSection from './RunningSection'
import { formatDate, localToday, useProgress } from '@/lib/gym/client'

const short = (d) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })

function Section({ title, note, children }) {
  return (
    <section className="space-y-2">
      <div>
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">{title}</h2>
        {note && <p className="text-sm text-gray-500">{note}</p>}
      </div>
      {children}
    </section>
  )
}

function Stat({ value, label }) {
  return (
    <div className="flex-1 rounded-xl border border-gray-200 p-3 dark:border-gray-800">
      <div className="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
        {value}
      </div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  )
}

export default function ProgressPage() {
  const [today] = useState(localToday)
  const { data, error } = useProgress(today)

  if (!data) {
    return (
      <GymShell title="Progress">
        <p className="py-6 text-center text-gray-500">{error || 'Loading…'}</p>
      </GymShell>
    )
  }

  const { weeks, volume, muscles, lifts } = data
  const last4 = weeks.slice(-4).reduce((n, w) => n + w.count, 0)
  const thisWeek = weeks[weeks.length - 1]?.count || 0
  const total = weeks.reduce((n, w) => n + w.count, 0)
  const volumeRows = Object.keys(muscles)
    .map((m) => ({ key: m, label: muscles[m], value: volume[m] || 0 }))
    .concat(volume.other ? [{ key: 'other', label: 'Other', value: volume.other }] : [])

  return (
    <GymShell title="Progress">
      <div className="space-y-8">
        {error && <p className="text-sm text-amber-600">Showing saved numbers: {error}</p>}

        <div className="flex gap-2">
          <Stat value={thisWeek} label="workouts this week" />
          <Stat value={Math.round((last4 / 4) * 10) / 10} label="a week, last 4 weeks" />
        </div>

        <Section title="Workouts per week" note={`Last 12 weeks · ${total} in all`}>
          <BarChart
            title="Workouts per week over the last 12 weeks"
            data={weeks.map((w, i) => ({
              key: w.week,
              label: i % 3 === 0 || i === weeks.length - 1 ? short(w.week) : '',
              value: w.count,
              tip: `Week of ${short(w.week)}: ${w.count} workout${w.count === 1 ? '' : 's'}`,
            }))}
          />
          <TableView
            caption="Workouts per week"
            columns={['Week of', 'Workouts']}
            rows={weeks.map((w) => [short(w.week), w.count])}
          />
        </Section>

        <Section
          title="Sets per muscle"
          note="Working sets a week, averaged over the last 4 weeks. Warm-up and ramp sets aren't counted."
        >
          <BandBars title="Working sets per week by muscle" rows={volumeRows} band={[10, 20]} />
        </Section>

        <Section
          title="Strength"
          note="Best estimated one-rep max each session, last 6 months. Plan exercises first."
        >
          {lifts.length === 0 && (
            <p className="text-sm text-gray-500">
              Log an exercise in a few sessions and its trend shows up here.
            </p>
          )}
          <div className="space-y-6">
            {lifts.map((l) => {
              const first = l.series[0].e1rm
              const last = l.series[l.series.length - 1].e1rm
              const change = Math.round((last - first) * 10) / 10
              return (
                <div key={l.id}>
                  <div className="flex items-baseline gap-2">
                    <Link
                      href={`/gym/exercises/${l.id}`}
                      className="flex-1 font-medium text-gray-900 hover:underline dark:text-gray-100"
                    >
                      {l.name}
                    </Link>
                    <span className="text-xs tabular-nums text-gray-500">
                      {change >= 0 ? '+' : '−'}
                      {Math.abs(change)} kg since {short(l.series[0].date)}
                    </span>
                  </div>
                  <LineChart
                    title={`${l.name}: estimated one-rep max`}
                    unit=" kg"
                    points={l.series.map((p) => ({
                      date: p.date,
                      value: p.e1rm,
                      tip: `${formatDate(p.date, { weekday: false })}: ${p.kg} kg × ${p.reps} → ${p.e1rm} kg`,
                    }))}
                  />
                  <TableView
                    caption={`${l.name} sessions`}
                    columns={['Date', 'Best set', 'Est. 1RM']}
                    rows={l.series.map((p) => [
                      short(p.date),
                      `${p.kg} kg × ${p.reps}`,
                      `${p.e1rm} kg`,
                    ])}
                  />
                </div>
              )
            })}
          </div>
        </Section>

        <RunningSection today={today} />
      </div>
    </GymShell>
  )
}
