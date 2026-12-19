import { useState } from 'react'
import { readLocal, writeLocal } from '@/lib/gym/client'
import { BARS, platesFor, warmUps } from '@/lib/gym/loading.mjs'

// Taller is heavier, so the stack reads at a glance.
const HEIGHT = { 25: 44, 20: 40, 15: 35, 10: 30, 5: 24, 2.5: 19, 1.25: 15 }

/** One end of the bar with its plates, biggest nearest the middle. */
function Bar({ side }) {
  return (
    <div className="flex h-12 items-center" aria-hidden="true">
      <span className="h-1.5 w-8 bg-gray-400" />
      <span className="mr-0.5 h-4 w-1.5 rounded-sm bg-gray-500" />
      {side.map((p, i) => (
        <span
          key={i}
          style={{ height: HEIGHT[p] }}
          className="mr-0.5 w-3 rounded-sm bg-primary-600 dark:bg-primary-500"
        />
      ))}
      <span className="h-1.5 w-6 rounded-r bg-gray-400" />
    </div>
  )
}

const perSide = (kg, bar) => {
  const p = platesFor(kg, bar)
  if (!p) return null
  return p.side.length ? `${p.side.join(' + ')} each side` : 'empty bar'
}

/**
 * Warm-up sets before the first working set, and the plates for the weight in the box.
 * Shown for barbell lifts; other kit gets just the warm-up.
 */
export default function LoadingHelp({ equipment, kg, step, started }) {
  const barbell = equipment === 'barbell'
  const [bar, setBar] = useState(() => {
    const saved = readLocal('bar')
    return BARS.includes(saved) ? saved : BARS[0]
  })
  const sets = started ? [] : warmUps(kg, { step, bar: barbell ? bar : 0 })
  const plates = barbell ? platesFor(kg, bar) : null
  if (!(kg > 0) || (!barbell && !sets.length)) return null

  const title = !barbell ? 'Warm-up' : sets.length ? 'Warm-up and plates' : 'Plates'
  return (
    <details className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-gray-900">
      <summary className="cursor-pointer text-gray-600 dark:text-gray-300">
        {title}
        {plates && <span className="text-gray-500"> · {perSide(kg, bar)}</span>}
      </summary>
      {sets.length > 0 && (
        <>
          <ol className="mt-2 space-y-1">
            {sets.map((s) => (
              <li key={s.kg} className="flex gap-3 tabular-nums">
                <span className="w-24 font-medium">
                  {s.kg} kg × {s.reps}
                </span>
                {barbell && <span className="text-gray-500">{perSide(s.kg, bar)}</span>}
              </li>
            ))}
          </ol>
          <p className="mt-1 text-xs text-gray-500">No need to log these. Rest about a minute.</p>
        </>
      )}
      {barbell && (
        <div className="mt-3">
          {plates ? (
            <div className="flex items-center gap-3">
              <Bar side={plates.side} />
              <p>
                <span className="font-medium">{kg} kg:</span> {perSide(kg, bar)}
                {plates.short > 0 && (
                  <span className="block text-xs text-amber-700 dark:text-amber-400">
                    {plates.short} kg short: the plates can’t make this weight exactly.
                  </span>
                )}
              </p>
            </div>
          ) : (
            <p className="text-gray-500">{kg} kg is lighter than the bar.</p>
          )}
          <div
            className="mt-2 flex items-center gap-1 text-xs"
            role="group"
            aria-label="Bar weight"
          >
            <span className="mr-1 text-gray-500">Bar</span>
            {BARS.map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={b === bar}
                onClick={() => {
                  setBar(b)
                  writeLocal('bar', b)
                }}
                className={`rounded-md px-2.5 py-1.5 ${
                  b === bar
                    ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
                    : 'text-gray-500 ring-1 ring-gray-300 dark:ring-gray-700'
                }`}
              >
                {b} kg
              </button>
            ))}
          </div>
        </div>
      )}
    </details>
  )
}
