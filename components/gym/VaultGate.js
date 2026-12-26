import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useHydrated, useVault } from '@/lib/gym/client'
import {
  finishSetup,
  passkeyEnvelope,
  recoveryEnvelope,
  startSetup,
  unlockWithCode,
  unlockWithPasskey,
} from '@/lib/gym/keys'
import { passkeysSupported } from '@/lib/gym/passkey'

const button =
  'w-full rounded-lg bg-gray-900 px-4 py-3 font-medium text-white disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900'
const quiet =
  'w-full rounded-lg px-4 py-3 text-sm font-medium text-gray-600 ring-1 ring-gray-300 disabled:opacity-50 dark:text-gray-300 dark:ring-gray-700'

function Alert({ children }) {
  if (!children) return null
  return (
    <p
      role="alert"
      className="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-900/30 dark:text-red-200"
    >
      {children}
    </p>
  )
}

/** Your recovery code, big and copyable. */
export function CodeCard({ code }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <p className="break-all text-center font-mono text-lg font-semibold tracking-wider text-gray-900 dark:text-gray-100">
        {code}
      </p>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code)
            setCopied(true)
          } catch {
            setCopied(false)
          }
        }}
        className="mt-3 w-full text-sm text-gray-600 underline dark:text-gray-300"
      >
        {copied ? 'Copied' : 'Copy code'}
      </button>
    </div>
  )
}

/** First time: make your key, a passkey to unlock it, and a recovery code. */
function Setup({ vault }) {
  const [setup] = useState(startSetup)
  const [passkey, setPasskey] = useState(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [canPasskey, setCanPasskey] = useState(null)

  useEffect(() => {
    passkeysSupported().then(setCanPasskey)
  }, [])

  const run = async (what, task) => {
    setBusy(what)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-gray-500">Private</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
          Lock your training data
        </h1>
        <p className="mt-2 text-gray-600 dark:text-gray-400">
          Your workouts are encrypted on this device before they’re saved, with a key only you hold.
          Whoever runs this site can’t read them, and nobody else can unless you choose to share a
          summary with friends.{' '}
          <Link href="/gym/privacy" className="underline">
            How it works
          </Link>
        </p>
      </div>

      <section className="space-y-2">
        <h2 className="font-bold text-gray-900 dark:text-gray-100">1. A passkey to unlock it</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Face ID or your device’s unlock opens your data. Passkeys sync with iCloud Keychain or
          Google Password Manager, so your other devices get it too.
        </p>
        {passkey ? (
          <p className="text-sm font-medium text-green-700 dark:text-green-400">
            ✓ Passkey added ({passkey.label})
          </p>
        ) : canPasskey === false ? (
          <p className="text-sm text-gray-500">
            This browser can’t hold a key in a passkey. Your recovery code will unlock it instead.
          </p>
        ) : (
          <button
            type="button"
            className={button}
            disabled={Boolean(busy)}
            onClick={() =>
              run('passkey', async () => setPasskey(await passkeyEnvelope(setup.master)))
            }
          >
            {busy === 'passkey' ? 'Waiting for your passkey…' : 'Add a passkey'}
          </button>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-bold text-gray-900 dark:text-gray-100">2. Your recovery code</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          For a new phone, a lost passkey, or a browser without passkeys. Keep it somewhere safe,
          such as your password manager.{' '}
          <strong>Without it and a passkey, your data can’t be recovered</strong>, by you or anyone
          else.
        </p>
        <CodeCard code={setup.code} />
        <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
          <input
            type="checkbox"
            checked={saved}
            onChange={(e) => setSaved(e.target.checked)}
            className="mt-0.5 rounded"
          />
          I’ve saved my recovery code somewhere safe.
        </label>
      </section>

      <Alert>{error}</Alert>
      <button
        type="button"
        className={button}
        disabled={!saved || Boolean(busy)}
        onClick={() =>
          run('finish', async () => {
            const envelopes = [await recoveryEnvelope(setup.master, setup.code)]
            if (passkey) envelopes.push(passkey)
            await finishSetup(vault, setup.master, envelopes)
          })
        }
      >
        {busy === 'finish' ? 'Encrypting your data…' : 'Finish'}
      </button>
    </div>
  )
}

/** A device without your key: unlock with a passkey or the recovery code. */
function Unlock({ vault, keys }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const hasPasskey = keys?.envelopes.some((e) => e.kind === 'passkey')

  const run = async (what, task) => {
    setBusy(what)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-gray-500">Private</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
          Unlock your data
        </h1>
        <p className="mt-2 text-gray-600 dark:text-gray-400">
          Your training data is encrypted. Unlock it once on this device and it stays open here.
        </p>
      </div>
      {hasPasskey && (
        <button
          type="button"
          className={button}
          disabled={Boolean(busy)}
          onClick={() => run('passkey', () => unlockWithPasskey(vault))}
        >
          {busy === 'passkey' ? 'Waiting for your passkey…' : 'Unlock with passkey'}
        </button>
      )}
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault()
          run('code', () => unlockWithCode(vault, code))
        }}
      >
        <label
          htmlFor="recovery"
          className="block text-sm font-medium text-gray-700 dark:text-gray-300"
        >
          {hasPasskey ? 'Or use your recovery code' : 'Your recovery code'}
        </label>
        <input
          id="recovery"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-…"
          className="w-full rounded-md border-gray-300 bg-transparent font-mono dark:border-gray-700"
        />
        <button type="submit" className={quiet} disabled={Boolean(busy) || !code.trim()}>
          {busy === 'code' ? 'Checking…' : 'Unlock with recovery code'}
        </button>
      </form>
      <Alert>{error}</Alert>
      <p className="text-sm text-gray-500">
        After unlocking with the code, add a passkey for this device in the ⋯ menu → Security.
      </p>
    </div>
  )
}

/**
 * Shows the page once this device can open your data; until then, setup or unlock.
 * While nobody's signed in to the vault (signed-out pages), it shows the page as it is.
 */
export default function VaultGate({ children }) {
  const hydrated = useHydrated()
  const { ready, lock, keys, status, vault } = useVault()
  // Render what the server did until hydration is done, then decide.
  if (!hydrated || !vault || (ready && lock === 'open')) return children
  if (!ready || lock === 'unknown') {
    return (
      <p className="text-gray-500">
        {status === 'offline'
          ? 'Connect to the internet to open your data on this device.'
          : 'Opening your data…'}
      </p>
    )
  }
  if (lock === 'setup') return <Setup vault={vault} />
  return <Unlock vault={vault} keys={keys} />
}
