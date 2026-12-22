import { formatDate, useSessionSummary } from '@/lib/gym/client'

const RECORD = { weight: 'Heaviest yet', reps: 'Most reps at this weight', e1rm: 'Best est. 1RM' }
const number = (n) => n.toLocaleString('en-GB')

function Stat({ value, label }) {
  return (
    <div className="flex-1">
      <div className="text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100">{value}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  )
}

function Heading({ children }) {
  return (
    <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wider text-gray-500">
      {children}
    </h3>
  )
}

function Body({ summary, names, isPast }) {
  const { sets, volume, minutes, records, compare, next } = summary
  return (
    <>
      <div className="mt-3 flex gap-3">
        <Stat value={sets} label={sets === 1 ? 'set' : 'sets'} />
        {volume > 0 && <Stat value={`${number(volume)} kg`} label="lifted in all" />}
        {minutes && <Stat value={`${minutes} min`} label="first to last set" />}
      </div>
      {/* Stated, not scored: going up in weight means fewer reps, so a good day can total less. */}
      {compare && compare.volume > 0 && (
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          Last time ({formatDate(compare.date, { weekday: false })}): {number(compare.volume)} kg in{' '}
          {compare.sets} sets.
        </p>
      )}
      {records.length > 0 && (
        <>
          <Heading>Records</Heading>
          <ul className="space-y-1 text-sm">
            {records.map((r) => (
              <li key={r.ex} className="flex items-baseline gap-2">
                <span aria-hidden="true">🏆</span>
                <span className="flex-1">
                  <span className="font-medium text-gray-900 dark:text-gray-100">
                    {names[r.ex] || r.ex}
                  </span>
                  <span className="block text-xs text-gray-500">{RECORD[r.kind]}</span>
                </span>
                <span className="text-right tabular-nums">
                  {r.kg ? `${r.kg} kg` : 'BW'} × {r.reps}
                  <span className="block text-xs text-gray-500">
                    was {r.was.kg ? `${r.was.kg} kg` : 'BW'} × {r.was.reps}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {!isPast && next.length > 0 && (
        <>
          <Heading>Next time</Heading>
          <ul className="space-y-1 text-sm">
            {next.map((n) => (
              <li key={n.ex} className="flex gap-2">
                <span className="flex-1 text-gray-700 dark:text-gray-300">
                  {names[n.ex] || n.ex}
                </span>
                {n.up !== 0 && (
                  <span
                    className={`font-medium tabular-nums ${n.up > 0 ? 'text-green-700 dark:text-green-400' : 'text-amber-700 dark:text-amber-400'}`}
                  >
                    {n.up > 0 ? '+' : '−'}
                    {Math.abs(n.up)} kg
                  </span>
                )}
                <span className="tabular-nums text-gray-500">
                  {n.kg ? `${n.kg} kg` : 'BW'} × {n.reps.join(', ')}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

/**
 * What the day added up to. Open once every planned set is done, or when looking back at a past
 * day; folded away while you're still training.
 */
export default function SessionSummary({ workout, day, upcoming, names, isPast }) {
  const summary = useSessionSummary(workout, day, upcoming)
  if (!summary?.sets) return null
  if (!summary.complete && !isPast) {
    return (
      <details className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
        <summary className="cursor-pointer text-sm font-medium text-gray-600 dark:text-gray-300">
          Session so far
        </summary>
        <Body summary={summary} names={names} />
      </details>
    )
  }
  return (
    <section className="rounded-xl border-2 border-green-600 p-4">
      <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
        {isPast ? 'Session summary' : `${day.name} done 💪`}
      </h2>
      <Body summary={summary} names={names} isPast={isPast} />
    </section>
  )
}
