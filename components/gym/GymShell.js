import Link from 'next/link'
import { useRouter } from 'next/router'
import PrivateHead from '@/components/PrivateHead'

const TABS = [
  ['/gym', 'Today'],
  ['/gym/plan', 'Plan'],
  ['/gym/history', 'History'],
  ['/gym/progress', 'Progress'],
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

export default function GymShell({ title, sync, children }) {
  const { pathname } = useRouter()
  return (
    <>
      <PrivateHead title={`${title} · Gym`} />
      <div className="mx-auto max-w-xl pb-28">
        <nav className="mb-6 flex items-center border-b border-gray-200 dark:border-gray-800">
          {TABS.map(([href, label]) => {
            const active = href === '/gym' ? pathname === '/gym' : pathname.startsWith(href)
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`-mb-px border-b-2 px-2 py-2 text-sm font-medium sm:px-2.5 ${
                  active
                    ? 'border-primary-500 text-gray-900 dark:text-gray-100'
                    : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                }`}
              >
                {label}
              </Link>
            )
          })}
          <span className="ml-auto pb-1">
            <SyncBadge state={sync} />
          </span>
        </nav>
        {children}
      </div>
    </>
  )
}
