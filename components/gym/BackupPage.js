import { useState } from 'react'
import GymShell from '@/components/gym/GymShell'
import {
  formatDate,
  localToday,
  openBackup,
  restoreBackup,
  useLibrary,
  useVault,
} from '@/lib/gym/client'
import { makeBackup, setsCsv } from '@/lib/gym/backup.mjs'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Save text as a file on this device. */
function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

const button =
  'w-full rounded-lg px-4 py-3 text-sm font-medium text-gray-700 ring-1 ring-gray-300 disabled:opacity-50 dark:text-gray-200 dark:ring-gray-700'

/** Keep a copy of your data in a file, and put one back. Both happen on this device. */
export default function BackupPage() {
  const { ready, data } = useVault()
  const { library } = useLibrary()
  const [file, setFile] = useState(null) // a backup that's been read: { createdAt, missing, kept }
  const [error, setError] = useState(null)
  const [restored, setRestored] = useState(null)
  const [busy, setBusy] = useState(false)

  const read = async (picked) => {
    setError(null)
    setFile(null)
    setRestored(null)
    if (!picked) return
    try {
      setFile(openBackup(await picked.text()))
    } catch (e) {
      setError(e.message)
    }
  }

  const restore = async () => {
    setBusy(true)
    try {
      await restoreBackup(file.missing)
      setRestored(file.missing.length)
      setFile(null)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const workouts = file?.missing.filter(([id]) => id.startsWith('workout:')).length
  const others = file ? file.missing.length - workouts : 0

  return (
    <GymShell title="Backup">
      <h1 className="mb-2 text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
        Backup
      </h1>
      <p className="mb-6 text-sm text-gray-600 dark:text-gray-400">
        Your synced data can only be opened with your passkey or recovery code. A backup file is a
        copy that needs neither, in case you lose both.
      </p>

      <h2 className="mb-2 text-lg font-bold text-gray-900 dark:text-gray-100">Save a copy</h2>
      <div className="space-y-2">
        <button
          type="button"
          disabled={!ready}
          onClick={() =>
            download(
              `gym-backup-${localToday()}.json`,
              'application/json',
              makeBackup(data, new Date().toISOString())
            )
          }
          className="w-full rounded-lg bg-gray-900 px-4 py-3 text-sm font-medium text-white disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900"
        >
          Download a backup
        </button>
        <button
          type="button"
          disabled={!ready || !library}
          onClick={() =>
            download(
              `gym-sets-${localToday()}.csv`,
              'text/csv',
              setsCsv(data, Object.fromEntries(library.exercises.map((e) => [e.id, e])))
            )
          }
          className={button}
        >
          Download every set as a spreadsheet
        </button>
      </div>
      <p className="mb-8 mt-2 text-xs text-gray-500">
        These files aren’t encrypted: anyone who has them can read them, so keep them somewhere
        private. The backup has your workouts, exercises, notes, profile and plan. The spreadsheet
        is for looking at; it can’t be put back.
      </p>

      <h2 className="mb-2 text-lg font-bold text-gray-900 dark:text-gray-100">Put a copy back</h2>
      <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
        Adds what’s missing here. Anything you already have is left as it is.
      </p>
      <input
        type="file"
        accept=".json,application/json"
        aria-label="Backup file"
        onChange={(e) => {
          read(e.target.files?.[0])
          e.target.value = ''
        }}
        className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-gray-900 file:px-3 file:py-2 file:text-white dark:file:bg-gray-100 dark:file:text-gray-900"
      />
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
      {file && (
        <div className="mt-4 space-y-3 text-sm">
          <p className="text-gray-800 dark:text-gray-200">
            {file.createdAt &&
              `Backup from ${formatDate(file.createdAt.slice(0, 10), { year: true })}. `}
            {file.missing.length
              ? `It has ${plural(workouts, 'workout')}${others ? ` and ${plural(others, 'other item')}` : ''} you don’t have here.`
              : 'You already have everything in it.'}
            {file.missing.length > 0 &&
              file.kept > 0 &&
              ` ${plural(file.kept, 'item')} already here.`}
          </p>
          {file.missing.length > 0 && (
            <button type="button" disabled={busy} onClick={restore} className={button}>
              {busy ? 'Adding…' : 'Add what’s missing'}
            </button>
          )}
        </div>
      )}
      {restored !== null && (
        <p
          role="status"
          className="mt-4 rounded-md bg-green-50 p-3 text-sm text-green-900 dark:bg-green-900/30 dark:text-green-200"
        >
          Added {plural(restored, 'item')} from the backup.
        </p>
      )}
    </GymShell>
  )
}
