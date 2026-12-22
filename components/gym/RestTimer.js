import { useEffect, useRef, useState } from 'react'
import { readLocal, writeLocal } from '@/lib/gym/client'
import { useWakeLock } from '@/lib/gym/wake-lock'

const TARGETS = [60, 90, 120, 180]
// Keep the screen on this long after the target, so you see it's time; then save the battery.
const SCREEN_ON_AFTER = 20

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/**
 * Counts up from your last logged set. Starts on its own when you log a set (`startedAt` changes),
 * buzzes once at the target where the phone supports it, and survives a reload. The screen stays on
 * until just after the target, as a phone with its screen off can't buzz.
 *
 * The target is the plan's rest for the exercise just logged (`planned`, seconds). Tapping it
 * changes this rest only; the next set goes back to the plan. For an exercise that isn't in the
 * plan, the target is the one you last tapped to.
 */
export default function RestTimer({ startedAt, planned, onDismiss }) {
  const [now, setNow] = useState(() => Date.now())
  const [fallback, setFallback] = useState(() => {
    const saved = readLocal('rest-target')
    return TARGETS.includes(saved) ? saved : 120
  })
  // A tap's change, for the rest that started at `at` only.
  const [override, setOverride] = useState(null)
  const target = override?.at === startedAt ? override.sec : planned || fallback
  const buzzed = useRef(null)

  useEffect(() => {
    if (!startedAt) return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [startedAt])

  const elapsed = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0
  const over = elapsed >= target
  useWakeLock(Boolean(startedAt) && elapsed < target + SCREEN_ON_AFTER)

  useEffect(() => {
    if (over && buzzed.current !== startedAt) {
      buzzed.current = startedAt
      navigator.vibrate?.([200, 100, 200])
    }
  }, [over, startedAt])

  if (!startedAt || elapsed > 30 * 60) return null

  const cycle = () => {
    const options = [...new Set([...TARGETS, ...(planned ? [planned] : [])])].sort((a, b) => a - b)
    const next = options.find((s) => s > target) ?? options[0]
    setOverride({ at: startedAt, sec: next })
    if (!planned) {
      setFallback(next)
      writeLocal('rest-target', next)
    }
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
          aria-label={`Rest target ${mmss(target)}${planned && target === planned ? ', from your plan' : ''}. Tap to change.`}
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
