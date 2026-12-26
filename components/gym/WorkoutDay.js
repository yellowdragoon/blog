import Link from 'next/link'
import { useRouter } from 'next/router'
import { useMemo, useState } from 'react'
import CoachFeedback from '@/components/gym/CoachFeedback'
import ExerciseCard from '@/components/gym/ExerciseCard'
import ExercisePicker from '@/components/gym/ExercisePicker'
import GymShell from '@/components/gym/GymShell'
import SessionSummary from '@/components/gym/SessionSummary'
import RestTimer from '@/components/gym/RestTimer'
import SwapPicker from '@/components/gym/SwapPicker'
import {
  formatDate,
  localToday,
  newId,
  readLocal,
  shiftDate,
  startRest,
  useHistories,
  useLibrary,
  usePlan,
  useWorkout,
  writeLocal,
} from '@/lib/gym/client'
import { useShareWorkout } from '@/lib/gym/friends-client'
import { alternatives, standIn, swapEntries } from '@/lib/gym/swap.mjs'

/** The logging screen for one day (today unless ?date= is given). */
export default function WorkoutDay({ date: requested }) {
  const router = useRouter()
  // "Today" is decided on the phone, in its own time zone (this renders only after hydration).
  const [today] = useState(localToday)
  const date = requested || today

  const { library, setNote } = useLibrary()
  const { workout, stats, sync, edit, loadStats } = useWorkout(date)
  useShareWorkout(workout, sync, date === today)
  const { plan, undoAdjustment } = usePlan(date)
  // The plan as it was for this session, even if you've changed it since because of it.
  const { programme, targets } = plan?.session || {}
  const histories = useHistories()
  const [picking, setPicking] = useState(false)
  // The exercise being swapped: { ex, all } with `all` when choosing from the whole library.
  const [swapping, setSwapping] = useState(null)
  const [restFrom, setRestFrom] = useState(() => readLocal('rest-from'))
  // The planned rest after the last set logged (seconds), or null for an exercise not in the plan.
  const [restPlanned, setRestPlanned] = useState(() => readLocal('rest-planned'))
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

  /** Make this session a programme day: add its exercises and record which day it is. */
  const startDay = (day) => {
    edit(
      (entries) => [
        ...entries,
        ...day.exercises
          .filter((p) => !entries.some((e) => e.ex === p.ex))
          .map((p) => ({ ex: p.ex, sets: [] })),
      ],
      { day: day.id }
    )
    loadStats(day.exercises.map((p) => p.ex))
  }

  const setsOf = (ex, fn) =>
    edit((entries) => entries.map((e) => (e.ex === ex ? { ...e, sets: fn(e.sets) } : e)))

  const swap = (to) => {
    edit((entries) => swapEntries(entries, swapping.ex, to.id))
    setSwapping(null)
  }

  /** The plan item and target for an entry, whether it's the planned exercise or a stand-in. */
  const planOf = (entry) => {
    const item = dayPlan?.exercises.find((p) => p.ex === (entry.for || entry.ex))
    if (!item) return {}
    if (!entry.for) {
      const target = targets?.[workout.day]?.[entry.ex]
      // Swapped part-way: the stand-in has the rest of the sets, so this one is finished.
      const handedOver = target && workout.entries.some((e) => e.for === entry.ex)
      return {
        plan: item,
        target: handedOver ? { ...target, reps: target.reps.slice(0, entry.sets.length) } : target,
      }
    }
    const exercise = byId[entry.ex]
    if (!exercise) return {}
    // Other exercises on the same kit know its heaviest weight (the biggest dumbbell, say).
    const maxKg = programme.days
      .flatMap((d) => d.exercises)
      .filter((p) => p.maxKg && byId[p.ex]?.equipment === exercise.equipment)
      .reduce((max, p) => Math.max(max, p.maxKg), 0)
    return standIn(item, {
      exercise,
      history: (histories[entry.ex] || []).filter((d) => d.date < date),
      done: workout.entries.find((e) => e.ex === entry.for)?.sets.length || 0,
      maxKg: maxKg || null,
    })
  }

  /** The plan's rest for an exercise: today's plan day first, else any day that has it. */
  const plannedRest = (logged) => {
    const ex = workout.entries.find((e) => e.ex === logged)?.for || logged
    const days = [dayPlan, ...(programme?.days || [])].filter(Boolean)
    for (const day of days) {
      const p = day.exercises.find((e) => e.ex === ex)
      if (p?.restSec) return p.restSec
    }
    return null
  }

  const log = (ex, set) => {
    setsOf(ex, (sets) => [...sets, { id: newId(), ...set }])
    const planned = plannedRest(ex)
    setRestPlanned(planned)
    writeLocal('rest-planned', planned)
    setRestFrom(startRest())
  }

  const saveNote = (ex, note) => setNote(ex, note)

  /** Remove the whole day (started by accident, or a demo): an empty day is deleted, so the plan moves back. */
  const deleteWorkout = () => {
    const sets = workout.entries.reduce((n, e) => n + e.sets.length, 0)
    const what = sets ? `${sets} set${sets === 1 ? '' : 's'}` : 'its exercises'
    if (!window.confirm(`Delete this workout and ${what}? This can’t be undone.`)) return
    edit(() => [])
    if (isToday) {
      setRestFrom(null)
      writeLocal('rest-from', null)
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
  const names = Object.fromEntries(Object.values(byId).map((e) => [e.id, e.name]))
  const dayPlan = programme?.days.find((d) => d.id === workout.day)
  const nextUp =
    programme && !workout.entries.length ? programme.days.find((d) => d.id === plan.next) : null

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
            {dayPlan && ` · ${dayPlan.name}`}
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
                onSwap={() => setSwapping({ ex: entry.ex, all: false })}
                insteadOf={entry.for && (byId[entry.for]?.name || entry.for)}
                {...planOf(entry)}
              />
            )
          })}
          {totalSets > 0 && (
            <SessionSummary
              workout={workout}
              day={dayPlan}
              upcoming={plan?.programme?.days.find((d) => d.id === workout.day)}
              names={names}
              isPast={!isToday}
            />
          )}
          {/* For today's session, or yesterday's if you didn't get round to it. */}
          {totalSets > 0 && plan?.programme && plan.coach && date >= shiftDate(today, -1) && (
            <CoachFeedback key={date} date={date} plan={plan} onUndo={undoAdjustment} />
          )}
          {nextUp && (
            <section className="rounded-xl border-2 border-primary-500/60 p-4">
              <p className="text-xs uppercase tracking-wider text-gray-500">Next on your plan</p>
              <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">{nextUp.name}</h2>
              {nextUp.focus && <p className="text-sm text-gray-500">{nextUp.focus}</p>}
              <ul className="mt-2 text-sm text-gray-700 dark:text-gray-300">
                {nextUp.exercises.map((p) => {
                  const t = targets?.[nextUp.id]?.[p.ex]
                  return (
                    <li key={p.ex} className="flex gap-2 py-0.5">
                      <span className="flex-1">{byId[p.ex]?.name || p.ex}</span>
                      <span className="tabular-nums text-gray-500">
                        {p.sets} × {p.repMin === p.repMax ? p.repMin : `${p.repMin}–${p.repMax}`}
                        {t?.kg ? ` @ ${t.kg} kg` : ''}
                      </span>
                    </li>
                  )
                })}
              </ul>
              <button
                type="button"
                onClick={() => startDay(nextUp)}
                className="mt-3 w-full rounded-lg bg-primary-600 py-3 font-bold text-white"
              >
                Start {nextUp.name}
              </button>
              {programme.days.length > 1 && (
                <p className="mt-2 text-center text-xs text-gray-500">
                  Or do{' '}
                  {programme.days
                    .filter((d) => d.id !== nextUp.id)
                    .map((d, i) => (
                      <span key={d.id}>
                        {i > 0 && ' / '}
                        <button type="button" onClick={() => startDay(d)} className="underline">
                          {d.name}
                        </button>
                      </span>
                    ))}{' '}
                  instead
                </p>
              )}
            </section>
          )}
          {workout.entries.length === 0 && !nextUp && isToday && plan && !plan.profile && (
            <section className="rounded-xl bg-gray-50 p-4 dark:bg-gray-900">
              <h2 className="font-bold text-gray-900 dark:text-gray-100">Welcome</h2>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                Tell the coach your goals and how often you train, and it will draft a plan with
                targets for each session. Or just add an exercise below and start logging.
              </p>
              <Link
                href="/gym/plan"
                className="mt-3 inline-block rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white dark:bg-gray-100 dark:text-gray-900"
              >
                Set up your plan
              </Link>
            </section>
          )}
          {workout.entries.length === 0 && !nextUp && (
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
          {workout.entries.length > 0 && (
            <button
              type="button"
              onClick={deleteWorkout}
              className="w-full py-3 text-sm text-red-600 dark:text-red-400"
            >
              Delete this workout
            </button>
          )}
        </div>
      )}

      {picking && library && (
        <ExercisePicker
          library={library}
          recent={recent}
          exclude={new Set(workout.entries.map((e) => e.ex))}
          onPick={addExercise}
          onClose={() => setPicking(false)}
        />
      )}

      {swapping && !swapping.all && library && (
        <SwapPicker
          exercise={byId[swapping.ex]}
          planned={byId[workout.entries.find((e) => e.ex === swapping.ex)?.for]}
          options={alternatives(byId[swapping.ex], library.exercises, {
            exclude: new Set(workout.entries.flatMap((e) => [e.ex, e.for])),
            histories,
          })}
          histories={histories}
          onPick={swap}
          onAll={() => setSwapping({ ...swapping, all: true })}
          onClose={() => setSwapping(null)}
        />
      )}
      {swapping?.all && library && (
        <ExercisePicker
          library={library}
          recent={recent}
          exclude={new Set(workout.entries.map((e) => e.ex))}
          onPick={swap}
          onClose={() => setSwapping(null)}
        />
      )}

      {isToday && (
        <RestTimer
          startedAt={restFrom}
          planned={restPlanned}
          onDismiss={() => {
            setRestFrom(null)
            writeLocal('rest-from', null)
          }}
        />
      )}
    </GymShell>
  )
}
