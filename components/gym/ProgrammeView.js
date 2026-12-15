/** A programme laid out day by day. `names` maps exercise id → name. */
export default function ProgrammeView({ programme, names, targets }) {
  return (
    <div className="space-y-5">
      {programme.summary && <p className="text-gray-700 dark:text-gray-300">{programme.summary}</p>}
      <p className="text-xs text-gray-500">
        Rotation:{' '}
        {programme.rotation
          .map((id) => programme.days.find((d) => d.id === id)?.name || id)
          .join(' → ')}
      </p>
      {programme.days.map((day) => (
        <section
          key={day.id}
          className="rounded-xl border border-gray-200 p-4 dark:border-gray-800"
        >
          <h3 className="font-bold text-gray-900 dark:text-gray-100">{day.name}</h3>
          {day.focus && <p className="text-sm text-gray-500">{day.focus}</p>}
          <ol className="mt-2 divide-y divide-gray-100 dark:divide-gray-800">
            {day.exercises.map((e) => {
              const t = targets?.[day.id]?.[e.ex]
              return (
                <li key={e.ex} className="py-2">
                  <div className="flex items-baseline gap-2">
                    <span className="flex-1 text-sm font-medium">{names[e.ex] || e.ex}</span>
                    <span className="text-sm tabular-nums text-gray-600 dark:text-gray-400">
                      {e.sets} × {e.repMin === e.repMax ? e.repMin : `${e.repMin}–${e.repMax}`}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500">
                    {t
                      ? `Next: ${t.kg ? `${t.kg} kg` : 'bodyweight'}`
                      : `Start: ${e.startKg ? `${e.startKg} kg` : 'bodyweight'}`}
                    {` · +${e.incrementKg} kg steps · rest ${Math.round(e.restSec / 30) / 2} min`}
                    {e.maxKg ? ` · max ${e.maxKg} kg` : ''}
                  </p>
                  {e.note && <p className="text-xs text-gray-500">{e.note}</p>}
                </li>
              )
            })}
          </ol>
        </section>
      ))}
      {programme.running && (
        <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
          <h3 className="font-bold text-gray-900 dark:text-gray-100">Running each week</h3>
          {programme.running.summary && (
            <p className="text-sm text-gray-500">{programme.running.summary}</p>
          )}
          <ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-800">
            {programme.running.sessions.map((s, i) => (
              <li key={i} className="py-2">
                <div className="flex items-baseline gap-2">
                  <span className="flex-1 text-sm font-medium">{s.name}</span>
                  <span className="text-sm tabular-nums text-gray-600 dark:text-gray-400">
                    {s.minutes} min · {s.kind}
                  </span>
                </div>
                {s.description && <p className="text-xs text-gray-500">{s.description}</p>}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-gray-500">Record runs on Strava as usual.</p>
        </section>
      )}
      {programme.rationale && (
        <details className="rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-900">
          <summary className="cursor-pointer font-medium">Why this plan</summary>
          <p className="mt-2 whitespace-pre-line text-gray-700 dark:text-gray-300">
            {programme.rationale}
          </p>
        </details>
      )}
      {programme.notes?.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-gray-600 dark:text-gray-400">
          {programme.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
