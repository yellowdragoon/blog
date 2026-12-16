import Link from 'next/link'
import { signIn } from 'next-auth/react'
import PrivateHead from '@/components/PrivateHead'
import { SECTIONS } from '@/lib/auth/sections'

const ERRORS = {
  AccessDenied: 'That account doesn’t have access to this page.',
  Configuration: 'Sign-in isn’t set up correctly on the server.',
  default: 'Sign-in didn’t work. Try again.',
}

const PROVIDERS = { github: 'GitHub', google: 'Google' }

export default function SignIn({ providers = [], callbackUrl, section, error }) {
  const message = error ? ERRORS[error] || ERRORS.default : null
  const { title, label } = SECTIONS[section] || SECTIONS.learn
  return (
    <>
      <PrivateHead title={`Sign in · ${label}`} />
      <div className="mx-auto max-w-md space-y-5 pb-16 pt-10">
        <p className="font-mono text-xs uppercase tracking-wider text-gray-500">Private</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
          {title}
        </h1>
        <p className="text-gray-600 dark:text-gray-400">
          This part of the site is private. Sign in with an allowed account to continue.
        </p>
        {message && (
          <p
            role="alert"
            className="rounded-md bg-primary-100 px-3 py-2 text-sm text-primary-900 dark:bg-primary-900/40 dark:text-primary-200"
          >
            {message}
          </p>
        )}
        {providers.length ? (
          <div className="flex flex-wrap gap-3">
            {providers.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => signIn(id, { callbackUrl })}
                className="rounded-md bg-gray-900 px-5 py-2.5 font-medium text-white hover:bg-gray-700 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-300"
              >
                Sign in with {PROVIDERS[id] || id}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-500">Sign-in isn’t set up on this deployment yet.</p>
        )}
        {section === 'gym' && (
          <p className="text-sm text-gray-500">
            Your training data is encrypted so only you can read it.{' '}
            <Link href="/gym/privacy" className="underline">
              How your data is kept private
            </Link>
          </p>
        )}
      </div>
    </>
  )
}
