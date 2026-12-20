import Link from 'next/link'
import PrivateHead from '@/components/PrivateHead'
import SignIn from '@/components/SignIn'
import { getOwnerSession, signInProviders } from '@/lib/auth'
import { activityStats } from '@/lib/gym/activity.mjs'
import { command, storeConfigured } from '@/lib/redis'

// For the site's owner only: friends who can open /gym get a 404.
export async function getServerSideProps({ req, res, resolvedUrl }) {
  res.setHeader('Cache-Control', 'private, no-store')
  const { session, denied } = await getOwnerSession(req, res)
  if (denied) return { notFound: true }
  if (!session) {
    const signIn = {
      providers: signInProviders(),
      callbackUrl: resolvedUrl,
      section: 'gym',
      error: null,
    }
    return { props: { signIn } }
  }
  let stats = null
  try {
    if (storeConfigured()) stats = await activityStats(command)
  } catch (e) {
    console.error('gym stats', e.name, e.message)
  }
  return { props: { stats } }
}

const label = (days) => (days === 1 ? 'last 24 hours' : `last ${days} days`)

function Stat({ value, children }) {
  return (
    <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <dd className="text-3xl font-extrabold tabular-nums text-gray-900 dark:text-gray-100">
        {value}
      </dd>
      <dt className="mt-1 text-sm text-gray-600 dark:text-gray-400">{children}</dt>
    </div>
  )
}

export default function GymStats({ signIn, stats }) {
  if (signIn) return <SignIn {...signIn} />
  return (
    <>
      <PrivateHead title="Stats · Gym" />
      <div className="mx-auto max-w-xl space-y-6 pb-16 pt-[calc(2.5rem+env(safe-area-inset-top))]">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-gray-500">Gym</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
            Who’s using it
          </h1>
        </div>
        {stats ? (
          <>
            <dl className="grid grid-cols-2 gap-3">
              {stats.active.map(({ days, count }) => (
                <Stat key={days} value={count}>
                  active in the {label(days)}
                </Stat>
              ))}
              <Stat value={stats.accounts}>accounts set up</Stat>
            </dl>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Active means the app was opened, unlocked and online, not that a workout was logged.
              Counting began when this page went live, so anyone who hasn’t opened the app since
              then only appears in the accounts total.
            </p>
          </>
        ) : (
          <p role="alert" className="text-gray-600 dark:text-gray-400">
            Couldn’t get the numbers. Reload to try again.
          </p>
        )}
        <Link href="/gym" className="inline-block text-primary-600 underline dark:text-primary-400">
          Back to the gym
        </Link>
      </div>
    </>
  )
}
