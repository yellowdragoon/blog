import { signIn } from 'next-auth/react'
import { useRouter } from 'next/router'
import LearnHead from '@/components/learn/LearnHead'
import { authConfigured, getLearnSession } from '@/lib/learn/auth'

const ERRORS = {
  AccessDenied: 'That GitHub account doesn’t have access to this page.',
  Configuration: 'Sign-in isn’t set up correctly on the server.',
  default: 'Sign-in didn’t work. Try again.',
}

// Only allow redirects back into /learn, never to another site.
const safeCallback = (url) =>
  typeof url === 'string' && url.startsWith('/learn/') && !url.startsWith('//')
    ? url
    : '/learn/rust'

export async function getServerSideProps({ req, res, query }) {
  res.setHeader('Cache-Control', 'private, no-store')
  const callbackUrl = safeCallback(query.callbackUrl)
  if (await getLearnSession(req, res)) {
    return { redirect: { destination: callbackUrl, permanent: false } }
  }
  return { props: { configured: authConfigured(), callbackUrl } }
}

export default function LearnSignIn({ configured, callbackUrl }) {
  const { query } = useRouter()
  const error = query.error ? ERRORS[query.error] || ERRORS.default : null

  return (
    <>
      <LearnHead title="Sign in · Learn" />
      <div className="mx-auto max-w-md space-y-5 pb-16 pt-10">
        <p className="font-mono text-xs uppercase tracking-wider text-gray-500">Private</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
          Learning paths
        </h1>
        <p className="text-gray-600 dark:text-gray-400">
          This part of the site is private. Sign in with an allowed GitHub account to continue.
        </p>
        {error && (
          <p
            role="alert"
            className="rounded-md bg-primary-100 px-3 py-2 text-sm text-primary-900 dark:bg-primary-900/40 dark:text-primary-200"
          >
            {error}
          </p>
        )}
        {configured ? (
          <button
            type="button"
            onClick={() => signIn('github', { callbackUrl })}
            className="rounded-md bg-gray-900 px-5 py-2.5 font-medium text-white hover:bg-gray-700 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-300"
          >
            Sign in with GitHub
          </button>
        ) : (
          <p className="text-sm text-gray-500">Sign-in isn’t set up on this deployment yet.</p>
        )}
      </div>
    </>
  )
}
