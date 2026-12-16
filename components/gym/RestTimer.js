import { useEffect, useRef, useState } from 'react'
import { readLocal, writeLocal } from '@/lib/gym/client'

const TARGETS = [60, 90, 120, 180]

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/**
 * Counts up from your last logged set. Starts on its own when you log a set (`startedAt` changes),
 * buzzes once at the target where the phone supports it, and survives a reload.
 */
export default function RestTimer({ startedAt, onDismiss }) {
  const [now, setNow] = useState(() => Date.now())
  const [target, setTarget] = useState(() => {
    const saved = readLocal('rest-target')
    return TARGETS.includes(saved) ? saved : 120
  })
  const buzzed = useRef(null)

  useEffect(() => {
    if (!startedAt) return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [startedAt])

  const elapsed = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0
  const over = elapsed >= target

  useEffect(() => {
    if (over && buzzed.current !== startedAt) {
      buzzed.current = startedAt
      navigator.vibrate?.([200, 100, 200])
    }
  }, [over, startedAt])

  if (!startedAt || elapsed > 30 * 60) return null

  const cycle = () => {
    const next = TARGETS[(TARGETS.indexOf(target) + 1) % TARGETS.length]
    setTarget(next)
    writeLocal('rest-target', next)
  }

  return (
    // Sits just above the tab bar (3.5rem tall, plus the home-indicator inset).
    <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 px-4 pb-3">
      <div
        className={`mx-auto flex max-w-xl items-center gap-3 rounded-xl px-4 py-3 shadow-lg ${
          over
            ? 'bg-green-600 text-white'
            : 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
        }`}
      >
        <span className="text-xs uppercase tracking-wider opacity-75">Rest</span>
        <span className="font-mono text-2xl tabular-nums" aria-live="off">
          {mmss(elapsed)}
        </span>
        <button
          type="button"
          onClick={cycle}
          className="rounded-md px-2 py-1 text-sm opacity-80 ring-1 ring-current hover:opacity-100"
          aria-label={`Rest target ${mmss(target)}. Tap to change.`}
        >
          / {mmss(target)}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="ml-auto rounded-md px-2 py-1 text-sm opacity-80 hover:opacity-100"
        >
          Hide
        </button>
      </div>
    </div>
  )
}
