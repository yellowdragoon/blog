import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import GymShell from '@/components/gym/GymShell'
import { api, formatDate, readLocal, useLibrary, writeLocal } from '@/lib/gym/client'
import { summariseSets } from '@/lib/gym/workout.mjs'

const PAGE = 20

/** Past workouts, newest first. */
export default function WorkoutList() {
  const { library } = useLibrary()
  const [workouts, setWorkouts] = useState(() => readLocal('recent-workouts'))
  const [more, setMore] = useState(false)
  const [error, setError] = useState(null)

  const load = useCallback(
    (before) =>
      api(`workouts?limit=${PAGE}${before ? `&before=${before}` : ''}`).then(
        ({ workouts: page }) => {
          setWorkouts((w) => {
            const next = before ? [...(w || []), ...page] : page
            if (!before) writeLocal('recent-workouts', next)
            return next
          })
          setMore(page.length === PAGE)
          setError(null)
        },
        (e) => setError(e.message)
      ),
    []
  )

  useEffect(() => {
    load()
  }, [load])

  const names = useMemo(
    () => Object.fromEntries((library?.exercises || []).map((e) => [e.id, e.name])),
    [library]
  )

  return (
    <GymShell title="History">
      <h1 className="mb-4 text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
        History
      </h1>
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
      {!workouts && !error && <p className="text-gray-500">Loading…</p>}
      {workouts?.length === 0 && (
        <p className="text-gray-500">
          No workouts yet.{' '}
          <Link href="/gym/import" className="underline">
            Import from FitNotes
          </Link>
          ?
        </p>
      )}
      <ul className="space-y-3">
        {workouts?.map((w) => (
          <li key={w.date}>
            <Link
              href={`/gym?date=${w.date}`}
              className="block rounded-xl border border-gray-200 p-4 hover:border-gray-400 dark:border-gray-800 dark:hover:border-gray-600"
            >
              <p className="font-bold text-gray-900 dark:text-gray-100">
                {formatDate(w.date, { year: true })}
              </p>
              <ul className="mt-1 space-y-0.5 text-sm">
                {w.entries
                  .filter((e) => e.sets.length)
                  .map((e) => (
                    <li key={e.ex} className="flex gap-2">
                      <span className="shrink-0 text-gray-700 dark:text-gray-300">
                        {names[e.ex] || e.ex}
                      </span>
                      <span className="truncate text-gray-500">{summariseSets(e.sets)}</span>
                    </li>
                  ))}
              </ul>
            </Link>
          </li>
        ))}
      </ul>
      {more && (
        <button
          type="button"
          onClick={() => load(workouts[workouts.length - 1].date)}
          className="mt-4 w-full rounded-lg py-3 text-sm font-medium text-gray-600 ring-1 ring-gray-300 dark:text-gray-300 dark:ring-gray-700"
        >
          Show older
        </button>
      )}
    </GymShell>
  )
}
