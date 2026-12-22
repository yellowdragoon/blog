import { useEffect } from 'react'

/**
 * Keep the screen on while `active`. Phones only let a page vibrate while it's showing, so a
 * screen that turns off mid-rest would also silence the rest timer's buzz. The browser drops the
 * lock when you leave the page, so it's taken again when you come back. Does nothing where it
 * isn't supported or the phone refuses (low battery, say).
 */
export function useWakeLock(active) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return
    let lock = null
    let ended = false
    const take = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        const got = await navigator.wakeLock.request('screen')
        // The rest may have ended, or another request won, while this one was pending.
        if (ended || (lock && !lock.released)) got.release()
        else lock = got
      } catch {
        // Refused: the timer still works, the screen just follows the phone's own setting.
      }
    }
    take()
    document.addEventListener('visibilitychange', take)
    return () => {
      ended = true
      document.removeEventListener('visibilitychange', take)
      lock?.release()
    }
  }, [active])
}
