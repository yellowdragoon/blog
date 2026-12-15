import Link from 'next/link'
import { useRouter } from 'next/router'
import { useMemo, useState } from 'react'
import ExerciseCard from '@/components/gym/ExerciseCard'
import ExercisePicker from '@/components/gym/ExercisePicker'
import GymShell from '@/components/gym/GymShell'
import RestTimer from '@/components/gym/RestTimer'
import {
  api,
  formatDate,
  localToday,
  newId,
  readLocal,
  shiftDate,
  startRest,
  useLibrary,
  useWorkout,
  writeLocal,
} from '@/lib/gym/client'

/** The logging screen for one day (today unless ?date= is given). */
export default function WorkoutDay({ date: requested }) {
  const router = useRouter()
  // "Today" is decided on the phone, in its own time zone (this renders only after hydration).
  const [today] = useState(localToday)
  const date = requested || today

  const { library, update: updateLibrary } = useLibrary()
  const { workout, stats, sync, edit, loadStats } = useWorkout(date)
  const [picking, setPicking] = useState(false)
  const [restFrom, setRestFrom] = useState(() => readLocal('rest-from'))
  const [recent, setRecent] = useState(() => readLocal('recent', []))

  const byId = useMemo(
    () => Object.fromEntries((library?.exercises || []).map((e) => [e.id, e])),
    [library]
  )

  const go = (d) =>
    router.push(d === today ? '/gym' : `/gym?date=${d}`, undefined, { shallow: false })

  const addExercise = (exercise) => {
    setPicking(false)
    edit((entries) => [...entries, { ex: exercise.id, sets: [] }])
    if (!stats[exercise.id]) loadStats(exercise.id)
    const nextRecent = [exercise.id, ...recent.filter((id) => id !== exercise.id)].slice(0, 20)
    setRecent(nextRecent)
    writeLocal('recent', nextRecent)
  }

  const setsOf = (ex, fn) =>
    edit((entries) => entries.map((e) => (e.ex === ex ? { ...e, sets: fn(e.sets) } : e)))

  const log = (ex, set) => {
    setsOf(ex, (sets) => [...sets, { id: newId(), ...set }])
    setRestFrom(startRest())
  }

  const saveNote = async (ex, note) => {
    updateLibrary((lib) => ({ ...lib, notes: { ...lib.notes, [ex]: note } }))
    try {
      await api('exercises', { method: 'PUT', body: { id: ex, note } })
    } catch {
      // The note stays on this phone; it's sent again next time it's edited.
    }
  }

  if (!workout) {
    return (
      <GymShell title="Today" sync="loading">
        <p className="text-gray-500">Loading…</p>
      </GymShell>
    )
  }

  const isToday = date === today
  const totalSets = workout.entries.reduce((n, e) => n + e.sets.length, 0)

  return (
    <GymShell title={isToday ? 'Today' : formatDate(date)} sync={sync}>
      <header className="mb-5 flex items-center justify-between">
        <button
          type="button"
          onClick={() => go(shiftDate(date, -1))}
          className="px-2 py-1 text-xl text-gray-400"
          aria-label="Previous day"
        >
          ‹
        </button>
        <div className="text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
            {isToday
              ? 'Today'
              : formatDate(date, { year: date.slice(0, 4) !== String(today).slice(0, 4) })}
          </h1>
          <p className="text-xs text-gray-500">
            {isToday ? (
              formatDate(date)
            ) : (
              <Link href="/gym" className="underline">
                Back to today
              </Link>
            )}
            {totalSets > 0 && ` · ${totalSets} set${totalSets === 1 ? '' : 's'}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => go(shiftDate(date, 1))}
          disabled={isToday}
          className="px-2 py-1 text-xl text-gray-400 disabled:invisible"
          aria-label="Next day"
        >
          ›
        </button>
      </header>

      {!library ? (
        <p className="text-gray-500">Loading your exercises…</p>
      ) : (
        <div className="space-y-4">
          {workout.entries.map((entry) => {
            const exercise = byId[entry.ex] || { id: entry.ex, name: entry.ex, equipment: 'other' }
            return (
              <ExerciseCard
                key={entry.ex}
                exercise={exercise}
                entry={entry}
                stats={stats[entry.ex]}
                note={library.notes?.[entry.ex]}
                onLog={(set) => log(entry.ex, set)}
                onUpdateSet={(id, change) =>
                  setsOf(entry.ex, (sets) =>
                    sets.map((s) => (s.id === id ? { ...s, ...change } : s))
                  )
                }
                onDeleteSet={(id) => setsOf(entry.ex, (sets) => sets.filter((s) => s.id !== id))}
                onRemove={() => edit((entries) => entries.filter((e) => e.ex !== entry.ex))}
                onNote={(note) => saveNote(entry.ex, note)}
              />
            )
          })}
          {workout.entries.length === 0 && (
            <p className="py-6 text-center text-gray-500">
              {isToday ? 'Nothing logged yet today.' : 'Nothing logged on this day.'}
            </p>
          )}
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="w-full rounded-xl border-2 border-dashed border-gray-300 py-4 font-medium text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:text-gray-300"
          >
            + Add exercise
          </button>
        </div>
      )}

      {picking && library && (
        <ExercisePicker
          library={library}
          recent={recent}
          exclude={new Set(workout.entries.map((e) => e.ex))}
          onPick={addExercise}
          onClose={() => setPicking(false)}
          onCreated={(exercise) =>
            updateLibrary((lib) => ({
              ...lib,
              exercises: [...lib.exercises.filter((e) => e.id !== exercise.id), exercise],
            }))
          }
        />
      )}

      {isToday && (
        <RestTimer
          startedAt={restFrom}
          onDismiss={() => {
            setRestFrom(null)
            writeLocal('rest-from', null)
          }}
        />
      )}
    </GymShell>
  )
}
