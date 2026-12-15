import Link from 'next/link'
import { useEffect, useState } from 'react'
import { NoteEditor } from '@/components/gym/ExerciseCard'
import GymShell from '@/components/gym/GymShell'
import { api, formatDate, readLocal, useLibrary, writeLocal } from '@/lib/gym/client'
import { e1rm, summariseSets } from '@/lib/gym/workout.mjs'

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-900">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100">{value}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  )
}

/** One exercise: your bests, your note, and every session you've done it. */
export default function ExerciseHistory({ id }) {
  const { library, update } = useLibrary()
  const [data, setData] = useState(() => readLocal(`history:${id}`))
  const [error, setError] = useState(null)

  useEffect(() => {
    api(`history?ex=${encodeURIComponent(id)}`)
      .then((d) => {
        setData(d)
        writeLocal(`history:${id}`, d)
      })
      .catch((e) => setError(e.message))
  }, [id])

  const exercise = library?.exercises.find((e) => e.id === id)
  const name = exercise?.name || id
  const best = data?.stats?.best
  const reps = best ? Object.entries(best.reps).sort(([a], [b]) => a - b) : []

  const saveNote = async (note) => {
    update((lib) => ({ ...lib, notes: { ...lib.notes, [id]: note } }))
    await api('exercises', { method: 'PUT', body: { id, note } }).catch(() => {})
  }

  return (
    <GymShell title={name}>
      <Link href="/gym/exercises" className="text-sm text-gray-500 hover:underline">
        ← Exercises
      </Link>
      <h1 className="mb-2 mt-1 text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
        {name}
      </h1>
      {library && (
        <div className="mb-5">
          <NoteEditor note={library.notes?.[id]} onSave={saveNote} />
        </div>
      )}
      {error && !data && <p className="text-sm text-red-600">{error}</p>}
      {!data && !error && <p className="text-gray-500">Loading…</p>}
      {data && data.history.length === 0 && (
        <p className="text-gray-500">You haven’t logged this yet.</p>
      )}
      {best && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Stat
              label="Heaviest"
              value={`${best.heaviest.kg} kg`}
              sub={`× ${best.heaviest.reps} · ${formatDate(best.heaviest.date, { weekday: false, year: true })}`}
            />
            <Stat
              label="Est. 1RM"
              value={best.e1rm ? `${best.e1rm.e1rm} kg` : '–'}
              sub={best.e1rm ? `${best.e1rm.kg} × ${best.e1rm.reps}` : null}
            />
            <Stat
              label="Sessions"
              value={data.stats.sessions}
              sub={`since ${formatDate(data.history[data.history.length - 1].date, { weekday: false, year: true })}`}
            />
          </div>
          {reps.length > 0 && (
            <div className="mt-5">
              <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-400">
                Heaviest for at least N reps
              </h2>
              <div className="flex flex-wrap gap-1.5 text-sm">
                {reps.map(([r, b]) => (
                  <span
                    key={r}
                    className="rounded-md bg-gray-50 px-2 py-1 tabular-nums dark:bg-gray-900"
                  >
                    <span className="text-gray-500">{r}×</span> {b.kg ? `${b.kg} kg` : 'BW'}
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {data?.history.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-400">
            Sessions
          </h2>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {data.history.map((d) => {
              const top = Math.max(0, ...d.sets.map((s) => e1rm(s.kg, s.reps) || 0))
              return (
                <li key={d.date}>
                  <Link
                    href={`/gym?date=${d.date}`}
                    className="flex items-baseline gap-3 py-2.5 hover:underline"
                  >
                    <span className="w-24 shrink-0 text-sm text-gray-500">
                      {formatDate(d.date, { weekday: false, year: true })}
                    </span>
                    <span className="flex-1 text-sm">{summariseSets(d.sets)}</span>
                    {top > 0 && <span className="text-xs tabular-nums text-gray-400">~{top}</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </GymShell>
  )
}
