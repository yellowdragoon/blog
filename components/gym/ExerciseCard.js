import Link from 'next/link'
import { useState } from 'react'
import LoadingHelp from '@/components/gym/LoadingHelp'
import { formatDate } from '@/lib/gym/client'
import { summariseSets } from '@/lib/gym/workout.mjs'

const STEP = { barbell: 2.5, dumbbell: 1, machine: 2.5, cable: 2.5 }

function Stepper({ label, value, onChange, step, inputMode, min = 0 }) {
  const bump = (d) => {
    const n = Number(value || 0) + d
    onChange(String(Math.max(min, Math.round(n * 100) / 100)))
  }
  return (
    <div className="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-lg ring-1 ring-gray-300 dark:ring-gray-700">
      <button
        type="button"
        onClick={() => bump(-step)}
        className="w-9 shrink-0 text-lg text-gray-500 active:bg-gray-100 dark:active:bg-gray-800"
        aria-label={`Less ${label}`}
      >
        −
      </button>
      <label className="flex min-w-0 flex-1 flex-col items-center justify-center py-1">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value.replace(',', '.'))}
          inputMode={inputMode}
          className="w-full min-w-0 border-0 bg-transparent p-0 text-center text-lg font-semibold tabular-nums focus:ring-0"
          aria-label={label}
        />
        <span className="text-[10px] uppercase tracking-wider text-gray-400">{label}</span>
      </label>
      <button
        type="button"
        onClick={() => bump(step)}
        className="w-9 shrink-0 text-lg text-gray-500 active:bg-gray-100 dark:active:bg-gray-800"
        aria-label={`More ${label}`}
      >
        +
      </button>
    </div>
  )
}

export function NoteEditor({ note, onSave }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(note || '')
  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setText(note || '')
          setEditing(true)
        }}
        className="block text-left text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
      >
        {note ? (
          <span className="whitespace-pre-line">📝 {note}</span>
        ) : (
          '+ Add a note (machine settings, cues)'
        )}
      </button>
    )
  }
  return (
    <div className="space-y-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
        maxLength={1000}
        autoFocus
        placeholder="Seat 4, pins at 3…"
        className="w-full rounded-md border-gray-300 bg-transparent text-sm dark:border-gray-700"
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            onSave(text.trim())
            setEditing(false)
          }}
          className="rounded-md bg-gray-900 px-3 py-1 text-sm text-white dark:bg-gray-100 dark:text-gray-900"
        >
          Save note
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="px-3 py-1 text-sm text-gray-500"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

function Check({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M5 12.5l4.5 4.5L19 7.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** A set's number in a dot: filled once logged, outlined for the next, dashed for later ones. */
function SetNumber({ n, state }) {
  const style = {
    plain: 'text-gray-400',
    done: 'bg-green-600 text-white',
    next: 'ring-2 ring-primary-500 text-primary-600 dark:text-primary-400',
    upcoming: 'border border-dashed border-gray-300 text-gray-400 dark:border-gray-600',
  }[state]
  return (
    <span
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${style}`}
      aria-hidden="true"
    >
      {n}
    </span>
  )
}

/**
 * What to put in the inputs for the next set: the plan's target while there are planned sets
 * left, else this set last time, else what you just did.
 */
function suggestion(entry, stats, target) {
  const done = entry.sets
  if (target && done.length < target.reps.length) {
    // A stand-in you've never done has no target weight: you choose, then it carries on.
    const kg = target.kg ?? done[done.length - 1]?.kg ?? ''
    return { kg: String(kg), reps: String(target.reps[done.length]) }
  }
  const last = stats?.last?.sets || []
  const s = last[done.length] || done[done.length - 1] || last[last.length - 1]
  return s ? { kg: String(s.kg), reps: String(s.reps) } : { kg: '', reps: '' }
}

export default function ExerciseCard({
  exercise,
  entry,
  stats,
  note,
  onLog,
  onUpdateSet,
  onDeleteSet,
  onRemove,
  onNote,
  onSwap,
  insteadOf,
  plan,
  target,
}) {
  const [editing, setEditing] = useState(null) // id of the logged set being changed
  const initial = suggestion(entry, stats, target)
  const [kg, setKg] = useState(initial.kg)
  const [reps, setReps] = useState(initial.reps)
  // Move the inputs on to the next set's suggestion after a set is logged or removed, and when
  // last time's numbers arrive (they load after the exercise is added).
  const basis = `${entry.sets.length}|${stats?.last?.date || ''}|${target ? `${target.kg}x${target.reps.join(',')}` : ''}`
  const [prevBasis, setPrevBasis] = useState(basis)
  if (prevBasis !== basis) {
    setPrevBasis(basis)
    const next = suggestion(entry, stats, target)
    setKg(next.kg)
    setReps(next.reps)
    setEditing(null)
  }

  const kgN = Number(kg)
  const repsN = Number(reps)
  const valid = kg !== '' && kgN >= 0 && kgN <= 1000 && Number.isInteger(repsN) && repsN >= 1
  const best = stats?.best
  const last = stats?.last
  const lastSet = last?.sets?.[entry.sets.length]

  // The plan's sets for today: how many, and whether they're all logged.
  const planned = plan && target ? target.reps.length : 0
  const done = planned > 0 && entry.sets.length >= planned
  const upcoming = planned
    ? target.reps.slice(entry.sets.length).map((r, i) => ({
        n: entry.sets.length + i + 1,
        kg: target.kg ?? entry.sets[entry.sets.length - 1]?.kg ?? null,
        reps: r,
      }))
    : []

  const submit = () => {
    if (!valid) return
    if (editing) {
      onUpdateSet(editing, { kg: kgN, reps: repsN })
      setEditing(null)
      const next = suggestion(entry, stats, target)
      setKg(next.kg)
      setReps(next.reps)
    } else onLog({ kg: kgN, reps: repsN })
  }

  return (
    <section
      className={`rounded-xl border p-4 transition-colors ${
        done
          ? 'border-green-500 bg-green-50/60 dark:border-green-600 dark:bg-green-950/30'
          : 'border-gray-200 dark:border-gray-800'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-lg font-bold text-gray-900 dark:text-gray-100">
              <Link href={`/gym/exercises/${exercise.id}`} className="hover:underline">
                {exercise.name}
              </Link>
            </h2>
            {planned > 0 &&
              (done ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-600 px-2 py-0.5 text-xs font-semibold text-white">
                  <Check className="h-3.5 w-3.5" />
                  Done
                </span>
              ) : (
                <span
                  className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-gray-600 dark:bg-gray-800 dark:text-gray-300"
                  aria-label={`${entry.sets.length} of ${planned} planned sets done`}
                >
                  {entry.sets.length} / {planned}
                </span>
              ))}
          </div>
          {insteadOf && (
            <p className="text-xs font-medium text-primary-600 dark:text-primary-400">
              Instead of {insteadOf} today
            </p>
          )}
          <p className="mt-0.5 text-xs text-gray-500">
            {last ? (
              <>
                Last ({formatDate(last.date, { weekday: false })}): {summariseSets(last.sets)}
              </>
            ) : (
              'First time logging this'
            )}
          </p>
          {plan && target && (
            <p className="mt-1 text-sm font-medium text-gray-800 dark:text-gray-200">
              Plan: {plan.sets} ×{' '}
              {plan.repMin === plan.repMax ? plan.repMin : `${plan.repMin}–${plan.repMax}`} @{' '}
              {target.kg === null ? 'your choice' : target.kg ? `${target.kg} kg` : 'bodyweight'}
              <span className="block text-xs font-normal text-gray-500">{target.reason}</span>
            </p>
          )}
          {best?.heaviest && (
            <p className="text-xs text-gray-500">
              Best: {best.heaviest.kg} kg × {best.heaviest.reps}
              {best.e1rm ? ` · est. 1RM ${best.e1rm.e1rm} kg` : ''}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            const n = entry.sets.length
            if (
              n === 0 ||
              window.confirm(`Remove ${exercise.name} and its ${n} set${n === 1 ? '' : 's'}?`)
            )
              onRemove()
          }}
          className="-mr-2 -mt-1 h-10 w-10 shrink-0 text-gray-400 hover:text-red-600"
          aria-label={`Remove ${exercise.name}`}
        >
          ✕
        </button>
      </div>

      <div className="mt-2 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <NoteEditor note={note} onSave={onNote} />
        </div>
        {!done && (
          <button
            type="button"
            onClick={onSwap}
            className="-my-1 shrink-0 rounded-md px-2 py-1 text-sm text-gray-500 ring-1 ring-gray-300 dark:ring-gray-700"
            aria-label={`Swap ${exercise.name} for something else`}
          >
            ⇄ Swap
          </button>
        )}
      </div>

      {(entry.sets.length > 0 || upcoming.length > 0) && (
        <ol className="mt-3 divide-y divide-gray-100 dark:divide-gray-800">
          {entry.sets.map((s, i) => {
            const pb =
              best?.heaviest &&
              (s.kg > best.heaviest.kg ||
                (s.kg === best.heaviest.kg && s.reps > best.heaviest.reps))
            return (
              <li key={s.id} className="flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(editing === s.id ? null : s.id)
                    setKg(String(s.kg))
                    setReps(String(s.reps))
                  }}
                  className={`flex min-w-0 flex-1 items-center gap-3 py-2 text-left ${editing === s.id ? 'bg-primary-50 dark:bg-primary-900/20' : ''}`}
                >
                  <SetNumber n={i + 1} state={planned && i < planned ? 'done' : 'plain'} />
                  <span className="font-semibold tabular-nums">
                    {s.kg ? `${s.kg} kg` : 'BW'} × {s.reps}
                  </span>
                  {planned > 0 && i >= planned && (
                    <span className="text-xs font-medium text-gray-500">Extra</span>
                  )}
                  {pb && (
                    <span className="rounded bg-green-100 px-1.5 text-xs font-medium text-green-800 dark:bg-green-900/40 dark:text-green-300">
                      PB
                    </span>
                  )}
                  {s.note && <span className="truncate text-xs text-gray-500">{s.note}</span>}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSet(s.id)}
                  className="-mr-2 h-10 w-10 shrink-0 text-sm text-gray-400 hover:text-red-600"
                  aria-label={`Delete set ${i + 1}`}
                >
                  ✕
                </button>
              </li>
            )
          })}
          {upcoming.map((u, i) => (
            <li
              key={`planned-${u.n}`}
              className="flex items-center gap-3 py-2"
              aria-label={`Planned set ${u.n}: ${u.kg === null ? 'you choose the weight' : u.kg ? `${u.kg} kg` : 'bodyweight'} × ${u.reps}`}
            >
              <SetNumber n={u.n} state={i === 0 ? 'next' : 'upcoming'} />
              <span
                className={`tabular-nums ${i === 0 ? 'font-semibold text-gray-700 dark:text-gray-200' : 'text-gray-400 dark:text-gray-500'}`}
              >
                {u.kg === null ? '– kg' : u.kg ? `${u.kg} kg` : 'BW'} × {u.reps}
              </span>
              {i === 0 && (
                <span className="text-xs font-semibold uppercase tracking-wide text-primary-600 dark:text-primary-400">
                  Next
                </span>
              )}
            </li>
          ))}
        </ol>
      )}

      {done && (
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white">
          <Check className="h-4 w-4 shrink-0" />
          {planned === 1 ? 'Planned set done' : `All ${planned} planned sets done`}
        </p>
      )}

      {!done && (
        <LoadingHelp
          equipment={exercise.equipment}
          kg={kgN}
          step={STEP[exercise.equipment] || 2.5}
          started={entry.sets.length > 0}
        />
      )}

      <div className="mt-3 flex items-stretch gap-2">
        <Stepper
          label="kg"
          value={kg}
          onChange={setKg}
          step={STEP[exercise.equipment] || 2.5}
          inputMode="decimal"
        />
        <Stepper
          label="reps"
          value={reps}
          onChange={setReps}
          step={1}
          inputMode="numeric"
          min={1}
        />
        <button
          type="button"
          onClick={submit}
          disabled={!valid}
          className="flex min-h-12 w-14 shrink-0 items-center justify-center rounded-lg bg-primary-600 text-white active:bg-primary-700 disabled:opacity-40"
          aria-label={editing ? 'Save set' : `Log set ${entry.sets.length + 1}`}
        >
          <Check className="h-6 w-6" />
        </button>
      </div>
      <p className="mt-1.5 text-xs text-gray-400">
        {editing ? (
          <>
            Editing set {entry.sets.findIndex((s) => s.id === editing) + 1}: ✓ saves it ·{' '}
            <button type="button" onClick={() => onDeleteSet(editing)} className="text-red-600">
              Delete this set
            </button>
          </>
        ) : target && entry.sets.length < target.reps.length ? (
          `Set ${entry.sets.length + 1} of ${target.reps.length}: aim for ${target.reps[entry.sets.length]} reps${
            plan?.restSec ? ` · rest ${Math.round(plan.restSec / 30) / 2} min` : ''
          }`
        ) : target ? (
          `Extra set ${entry.sets.length + 1}, if you’ve got more in you`
        ) : lastSet ? (
          `Set ${entry.sets.length + 1} last time: ${lastSet.kg ? `${lastSet.kg} kg` : 'BW'} × ${lastSet.reps}`
        ) : (
          `Set ${entry.sets.length + 1}`
        )}
      </p>
    </section>
  )
}
