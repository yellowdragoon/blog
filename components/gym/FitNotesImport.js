import Link from 'next/link'
import { useState } from 'react'
import GymShell from '@/components/gym/GymShell'
import { api, formatDate, useLibrary, writeLocal } from '@/lib/gym/client'
import { readFitNotes } from '@/lib/gym/fitnotes.mjs'
import { cleanCustomExercise, matchExercise } from '@/lib/gym/library'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Import a FitNotes CSV export. The file is read on this device; what's sent is the workouts.
 * Days already logged here are kept, so running it twice changes nothing.
 */
export default function FitNotesImport() {
  const { library, reload } = useLibrary()
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState(null)
  const [state, setState] = useState('idle') // idle | importing | done
  const [result, setResult] = useState(null)

  const read = async (file) => {
    setError(null)
    setPreview(null)
    setState('idle')
    if (!file) return
    try {
      const text = await file.text()
      setPreview(
        readFitNotes(text, {
          match: (name) => matchExercise(name, library.exercises),
          custom: (name, muscle) => cleanCustomExercise({ name, muscle }),
        })
      )
    } catch (e) {
      setError(e.message)
    }
  }

  const run = async () => {
    setState('importing')
    setError(null)
    try {
      const r = await api('import', {
        method: 'POST',
        body: { exercises: preview.newExercises, workouts: preview.workouts },
      })
      setResult(r)
      setState('done')
      writeLocal('recent-workouts', null)
      reload()
    } catch (e) {
      setError(e.message)
      setState('idle')
    }
  }

  const sets = preview?.workouts.reduce(
    (n, w) => n + w.entries.reduce((m, e) => m + e.sets.length, 0),
    0
  )
  const mapping = preview
    ? Object.entries(preview.exercises).sort((a, b) => b[1].sets - a[1].sets)
    : []

  return (
    <GymShell title="Import">
      <h1 className="mb-2 text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
        Import from FitNotes
      </h1>
      <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
        In FitNotes: Settings → Spreadsheet Export → Export Workout Data. Pick the CSV here. It’s
        read on this device; only the workouts are sent to your account. Days you’ve already logged
        here are left alone.
      </p>
      {!library ? (
        <p className="text-gray-500">Loading your exercises…</p>
      ) : (
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => read(e.target.files?.[0])}
          className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-gray-900 file:px-3 file:py-2 file:text-white dark:file:bg-gray-100 dark:file:text-gray-900"
        />
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}

      {preview && (
        <div className="mt-6 space-y-4">
          <p className="text-gray-800 dark:text-gray-200">
            <strong>{preview.workouts.length}</strong> workouts and <strong>{sets}</strong> sets
            {preview.workouts.length > 0 &&
              `, ${formatDate(preview.workouts[0].date, { weekday: false, year: true })} to ${formatDate(
                preview.workouts[preview.workouts.length - 1].date,
                { weekday: false, year: true }
              )}`}
            .
            {preview.skipped > 0 &&
              ` Skipping ${plural(preview.skipped, 'row')} without weight and reps.`}
          </p>
          <div>
            <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-400">
              Exercises
            </h2>
            <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
              {mapping.map(([fitnotes, e]) => (
                <li key={fitnotes} className="flex items-baseline gap-2 py-1.5">
                  <span className="flex-1">{fitnotes}</span>
                  <span className="text-gray-500">
                    {e.isNew ? 'new, yours' : fitnotes === e.name ? 'matched' : `→ ${e.name}`}
                  </span>
                  <span className="w-10 text-right tabular-nums text-gray-400">{e.sets}</span>
                </li>
              ))}
            </ul>
          </div>
          {state === 'done' ? (
            <p className="rounded-md bg-green-50 p-3 text-sm text-green-900 dark:bg-green-900/30 dark:text-green-200">
              Imported {plural(result.imported, 'workout')}
              {result.kept > 0 &&
                `; kept ${plural(result.kept, 'day')} you’d already logged here`}.{' '}
              <Link href="/gym/history" className="underline">
                See your history
              </Link>
            </p>
          ) : (
            <button
              type="button"
              onClick={run}
              disabled={state === 'importing' || !preview.workouts.length}
              className="rounded-md bg-primary-600 px-5 py-2.5 font-medium text-white disabled:opacity-50"
            >
              {state === 'importing' ? 'Importing…' : `Import ${preview.workouts.length} workouts`}
            </button>
          )}
        </div>
      )}
    </GymShell>
  )
}
