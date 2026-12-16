import { useState } from 'react'
import GymShell from '@/components/gym/GymShell'
import { CodeCard } from '@/components/gym/VaultGate'
import { formatDate, useVault } from '@/lib/gym/client'
import { addPasskey, newRecoveryCode, removePasskey, replaceRecoveryCode } from '@/lib/gym/keys'

/** The ways to unlock your data, and what this device holds. */
export default function SecurityPage() {
  const { keys, vault } = useVault()
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [newCode, setNewCode] = useState(null)
  const [saved, setSaved] = useState(false)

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

  const envelopes = keys?.envelopes || []
  const passkeys = envelopes.filter((e) => e.kind === 'passkey')
  const recovery = envelopes.find((e) => e.kind === 'recovery')

  return (
    <GymShell title="Security">
      <h1 className="mb-2 text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
        Security
      </h1>
      <p className="mb-6 text-sm text-gray-600 dark:text-gray-400">
        Your training data is encrypted on your devices with a key only you hold. These are the ways
        to unlock it on a new device.
      </p>
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-900/30 dark:text-red-200"
        >
          {error}
        </p>
      )}

      <h2 className="mb-2 text-lg font-bold text-gray-900 dark:text-gray-100">Passkeys</h2>
      <ul className="mb-3 divide-y divide-gray-200 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
        {passkeys.length === 0 && <li className="p-3 text-sm text-gray-500">None yet.</li>}
        {passkeys.map((e) => (
          <li key={e.id} className="flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-gray-900 dark:text-gray-100">{e.label || 'Passkey'}</p>
              <p className="text-xs text-gray-500">
                Added {e.createdAt ? formatDate(e.createdAt.slice(0, 10), { year: true }) : ''}
              </p>
            </div>
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => {
                if (
                  window.confirm(
                    `Remove the passkey “${e.label}”? It won’t unlock your data any more.`
                  )
                )
                  run('remove', () => removePasskey(vault, e.id))
              }}
              className="text-sm text-red-600 disabled:opacity-50 dark:text-red-400"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={Boolean(busy)}
        onClick={() => run('add', () => addPasskey(vault))}
        className="mb-8 w-full rounded-lg px-4 py-3 text-sm font-medium text-gray-700 ring-1 ring-gray-300 disabled:opacity-50 dark:text-gray-200 dark:ring-gray-700"
      >
        {busy === 'add' ? 'Waiting for your passkey…' : 'Add a passkey on this device'}
      </button>

      <h2 className="mb-2 text-lg font-bold text-gray-900 dark:text-gray-100">Recovery code</h2>
      <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
        {recovery
          ? `Set up ${recovery.createdAt ? formatDate(recovery.createdAt.slice(0, 10), { year: true }) : ''}. Lost it? Make a new one; the old one stops working.`
          : 'None set up.'}
      </p>
      {newCode ? (
        <div className="mb-8 space-y-3">
          <CodeCard code={newCode} />
          <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
            <input
              type="checkbox"
              checked={saved}
              onChange={(e) => setSaved(e.target.checked)}
              className="mt-0.5 rounded"
            />
            I’ve saved this new code somewhere safe.
          </label>
          <div className="flex gap-3">
            <button
              type="button"
              disabled={!saved || Boolean(busy)}
              onClick={() =>
                run('code', async () => {
                  await replaceRecoveryCode(vault, newCode)
                  setNewCode(null)
                  setSaved(false)
                })
              }
              className="flex-1 rounded-lg bg-gray-900 px-4 py-3 text-sm font-medium text-white disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900"
            >
              {busy === 'code' ? 'Saving…' : 'Use this code'}
            </button>
            <button
              type="button"
              onClick={() => setNewCode(null)}
              className="px-4 py-3 text-sm text-gray-500"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={() => {
            setSaved(false)
            setNewCode(newRecoveryCode())
          }}
          className="mb-8 w-full rounded-lg px-4 py-3 text-sm font-medium text-gray-700 ring-1 ring-gray-300 disabled:opacity-50 dark:text-gray-200 dark:ring-gray-700"
        >
          Make a new recovery code
        </button>
      )}

      <h2 className="mb-2 text-lg font-bold text-gray-900 dark:text-gray-100">This device</h2>
      <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
        Your data and key are kept here so the app opens without asking. Forgetting removes them
        from this device; your synced copy stays, and a passkey or your recovery code brings it
        back.
      </p>
      <button
        type="button"
        disabled={Boolean(busy)}
        onClick={() =>
          window.confirm('Remove your data and key from this device?') &&
          run('forget', async () => {
            await vault.forget()
            window.location.reload()
          })
        }
        className="w-full rounded-lg px-4 py-3 text-sm font-medium text-red-600 ring-1 ring-red-300 disabled:opacity-50 dark:text-red-400 dark:ring-red-900"
      >
        Forget this device
      </button>
    </GymShell>
  )
}
