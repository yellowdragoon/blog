import { useMemo, useState } from 'react'
import { api } from '@/lib/gym/client'
import { slugify } from '@/lib/gym/library'

/** A full-screen list to pick an exercise for today, with search and "add your own". */
export default function ExercisePicker({ library, recent, exclude, onPick, onClose, onCreated }) {
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState('chest')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const { exercises, muscles } = library

  const groups = useMemo(() => {
    const want = slugify(q)
    const hits = exercises.filter(
      (e) =>
        !exclude.has(e.id) &&
        (!want ||
          slugify(e.name).includes(want) ||
          (e.aliases || []).some((a) => slugify(a).includes(want)))
    )
    const byId = Object.fromEntries(hits.map((e) => [e.id, e]))
    const out = []
    const recentHits = recent
      .map((id) => byId[id])
      .filter(Boolean)
      .slice(0, 8)
    if (recentHits.length && !want) out.push(['Recent', recentHits])
    for (const [m, label] of [...Object.entries(muscles), ['other', 'Other']]) {
      const list = hits.filter((e) => (muscles[e.muscle] ? e.muscle : 'other') === m)
      if (list.length) out.push([label, list])
    }
    return out
  }, [q, exercises, muscles, recent, exclude])

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const { exercise } = await api('exercises', { method: 'POST', body: { name: q, muscle } })
      onCreated(exercise)
      onPick(exercise)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-background-color"
      role="dialog"
      aria-modal="true"
      aria-label="Add an exercise"
    >
      <div className="mx-auto flex w-full max-w-xl items-center gap-2 border-b border-gray-200 p-3 dark:border-gray-800">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search exercises"
          autoFocus
          className="flex-1 rounded-lg border-gray-300 bg-transparent dark:border-gray-700"
        />
        <button type="button" onClick={onClose} className="px-2 py-2 text-sm text-gray-500">
          Close
        </button>
      </div>
      <div className="mx-auto w-full max-w-xl flex-1 overflow-y-auto p-3">
        {groups.map(([label, list]) => (
          <div key={label} className="mb-4">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-400">
              {label}
            </h3>
            <ul>
              {list.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => onPick(e)}
                    className="w-full rounded-md px-2 py-2.5 text-left hover:bg-gray-100 dark:hover:bg-gray-800"
                  >
                    {e.name}
                    {e.custom && <span className="ml-2 text-xs text-gray-400">yours</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {q.trim() && (
          <div className="mt-2 space-y-2 rounded-lg border border-dashed border-gray-300 p-3 dark:border-gray-700">
            <p className="text-sm">
              Add “<strong>{q.trim()}</strong>” as your own exercise
            </p>
            <div className="flex gap-2">
              <select
                value={muscle}
                onChange={(e) => setMuscle(e.target.value)}
                className="rounded-md border-gray-300 bg-transparent text-sm dark:border-gray-700"
                aria-label="Muscle group"
              >
                {Object.entries(muscles).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={create}
                disabled={busy}
                className="rounded-md bg-gray-900 px-3 text-sm text-white disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900"
              >
                {busy ? 'Adding…' : 'Add'}
              </button>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        )}
      </div>
    </div>
  )
}
