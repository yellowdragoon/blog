import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { signOut } from 'next-auth/react'
import { useTheme } from 'next-themes'
import { useRouter } from 'next/router'
import PrivateHead from '@/components/PrivateHead'
import VaultGate from '@/components/gym/VaultGate'
import { turnOffPush } from '@/lib/gym/push-client'

const TABS = [
  ['/gym', 'Today'],
  ['/gym/plan', 'Plan'],
  ['/gym/history', 'History'],
  ['/gym/progress', 'Progress'],
  ['/gym/friends', 'Friends'],
  ['/gym/exercises', 'Exercises'],
]

const SYNC = {
  loading: ['Loading…', 'bg-gray-300 dark:bg-gray-600'],
  saved: ['Saved', 'bg-green-500'],
  saving: ['Saving…', 'bg-amber-400'],
  offline: ['Offline · kept here', 'bg-amber-500'],
  error: ['Not saving to your account', 'bg-red-500'],
}

export function SyncBadge({ state }) {
  if (!state) return null
  const [text, dot] = SYNC[state] || SYNC.loading
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs text-gray-500"
      role="status"
      title={text}
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">{text}</span>
    </span>
  )
}

const PAGE_BG = { light: '#ffffff', dark: '#000000' }

// The status bar and browser chrome follow the page's own theme, not just the phone's setting.
function useThemeColor() {
  const { resolvedTheme } = useTheme()
  useEffect(() => {
    const colour = PAGE_BG[resolvedTheme]
    if (!colour) return
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((m) => m.setAttribute('content', colour))
  }, [resolvedTheme])
}

const THEMES = [
  ['system', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]

function AppMenu() {
  const { theme, setTheme } = useTheme()
  const ref = useRef(null)
  const close = () => ref.current?.removeAttribute('open')
  // Tapping anywhere else closes it, as an app menu would.
  useEffect(() => {
    const onDown = (e) => {
      if (ref.current?.open && !ref.current.contains(e.target)) close()
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [])
  return (
    <details ref={ref} className="relative">
      <summary
        className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-full text-xl leading-none text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 [&::-webkit-details-marker]:hidden"
        aria-label="Menu"
      >
        ⋯
      </summary>
      <div className="absolute right-0 z-50 mt-1 w-52 overflow-hidden rounded-xl border border-gray-200 bg-white text-sm shadow-lg dark:border-gray-800 dark:bg-gray-900">
        <div className="flex gap-1 p-2" role="group" aria-label="Theme">
          {THEMES.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value)}
              aria-pressed={theme === value}
              className={`flex-1 rounded-md py-1.5 ${
                theme === value
                  ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
                  : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="border-t border-gray-200 dark:border-gray-800">
          <Link
            href="/gym/security"
            onClick={close}
            className="block px-4 py-3 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            Security
          </Link>
          <Link
            href="/gym/privacy"
            onClick={close}
            className="block px-4 py-3 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            Privacy
          </Link>
          <Link
            href="/gym/backup"
            onClick={close}
            className="block px-4 py-3 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            Backup
          </Link>
          <Link
            href="/gym/import"
            onClick={close}
            className="block px-4 py-3 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            Import from FitNotes
          </Link>
          <Link href="/" className="block px-4 py-3 hover:bg-gray-100 dark:hover:bg-gray-800">
            Go to henryli.dev
          </Link>
          <button
            type="button"
            onClick={async () => {
              // Whoever uses this device next shouldn't get your notifications.
              await turnOffPush().catch(() => {})
              signOut({ callbackUrl: '/gym' })
            }}
            className="block w-full px-4 py-3 text-left text-red-600 hover:bg-gray-100 dark:text-red-400 dark:hover:bg-gray-800"
          >
            Sign out
          </button>
        </div>
      </div>
    </details>
  )
}

export default function GymShell({ title, sync, children }) {
  const { pathname } = useRouter()
  useThemeColor()
  return (
    <>
      <PrivateHead title={`${title} · Gym`} />
      <div className="mx-auto max-w-xl pb-[calc(10rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]">
        <div className="flex h-12 items-center justify-end gap-2">
          <SyncBadge state={sync} />
          <AppMenu />
        </div>
        <VaultGate>{children}</VaultGate>
      </div>
      <nav
        aria-label="Gym"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-gray-800 dark:bg-black/95"
      >
        <div className="mx-auto flex max-w-xl">
          {TABS.map(([href, label]) => {
            const active = href === '/gym' ? pathname === '/gym' : pathname.startsWith(href)
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`flex h-14 flex-1 items-center justify-center text-[11px] font-medium sm:text-[13px] ${
                  active
                    ? 'text-primary-600 dark:text-primary-400'
                    : 'text-gray-500 active:text-gray-900 dark:active:text-gray-100'
                }`}
              >
                <span
                  className={`border-b-2 py-1 ${active ? 'border-current' : 'border-transparent'}`}
                >
                  {label}
                </span>
              </Link>
            )
          })}
        </div>
      </nav>
    </>
  )
}
