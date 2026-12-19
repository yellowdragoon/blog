import { summariseSets } from '@/lib/gym/workout.mjs'

function Option({ exercise, last, onPick }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(exercise)}
        className="w-full rounded-md px-2 py-2.5 text-left hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        <span className="block font-medium text-gray-900 dark:text-gray-100">{exercise.name}</span>
        <span className="block text-xs text-gray-500">
          {last ? `Last time: ${summariseSets(last.sets)}` : 'Not done before'}
        </span>
      </button>
    </li>
  )
}

/** A sheet of exercises to do instead of `exercise` today. `planned` is set when it's a stand-in. */
export default function SwapPicker({
  exercise,
  planned,
  options,
  histories,
  onPick,
  onAll,
  onClose,
}) {
  const groups = [
    ['Same movement', options.same],
    ['Same muscle', options.muscle],
  ].filter(([, list]) => list.length)
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-label={`Swap ${exercise.name}`}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="mx-auto flex max-h-[80vh] w-full max-w-xl flex-col rounded-t-2xl bg-white dark:bg-gray-900">
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 p-4 dark:border-gray-800">
          <div>
            <h2 className="font-bold text-gray-900 dark:text-gray-100">Swap {exercise.name}</h2>
            <p className="text-xs text-gray-500">Just for today. Your plan stays the same.</p>
          </div>
          <button type="button" autoFocus onClick={onClose} className="p-1 text-sm text-gray-500">
            Close
          </button>
        </div>
        <div className="overflow-y-auto p-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {planned && (
            <button
              type="button"
              onClick={() => onPick(planned)}
              className="mb-4 w-full rounded-lg px-3 py-3 text-left text-sm font-medium ring-1 ring-gray-300 dark:ring-gray-700"
            >
              ↩ Back to {planned.name}
            </button>
          )}
          {groups.map(([label, list]) => (
            <div key={label} className="mb-4">
              <h3 className="mb-1 px-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                {label}
              </h3>
              <ul>
                {list.map((e) => (
                  <Option key={e.id} exercise={e} last={histories[e.id]?.[0]} onPick={onPick} />
                ))}
              </ul>
            </div>
          ))}
          <button
            type="button"
            onClick={onAll}
            className="w-full py-2 text-sm text-gray-500 underline"
          >
            Choose from all exercises
          </button>
        </div>
      </div>
    </div>
  )
}
