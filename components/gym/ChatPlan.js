import { useState } from 'react'

const field =
  'w-full rounded-md border-gray-300 bg-transparent text-sm dark:border-gray-700 dark:bg-transparent'

/**
 * Copy `getText()`'s result to the clipboard. The text comes from the server, and Safari only
 * allows a write during the tap itself, so hand it a ClipboardItem that waits for the text.
 * Resolves true when copied; false means show the text for copying by hand.
 */
async function copyFrom(getText) {
  const text = getText()
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      const blob = text.then((t) => new Blob([t], { type: 'text/plain' }))
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
      return true
    } catch {
      // Fall through to writeText, then to copying by hand.
    }
  }
  try {
    await navigator.clipboard.writeText(await text)
    return true
  } catch {
    return false
  }
}

/**
 * Planning without the API: copy the coach's request into any Claude chat, then paste the
 * reply back in, where it becomes a draft to approve like one the coach wrote.
 * `requests` lists the requests on offer as [mode, button label].
 */
export default function ChatPlan({ requests, feedback, requestText, paste, busy }) {
  const [copied, setCopied] = useState(null) // the mode just copied
  const [manual, setManual] = useState(null) // text to copy by hand when the clipboard refuses
  const [reply, setReply] = useState('')
  const [skipped, setSkipped] = useState(null)

  const copy = async (mode) => {
    setManual(null)
    setCopied(null)
    let fetched = null
    const ok = await copyFrom(async () => {
      fetched = fetched || requestText(mode, feedback)
      return fetched
    })
    if (ok) setCopied(mode)
    else if (fetched) setManual(await fetched.catch(() => null))
  }

  return (
    <section className="mb-8 rounded-lg p-4 ring-1 ring-gray-200 dark:ring-gray-800">
      <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">Plan in a Claude chat</h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
        No API credit needed. Copy the request, paste it into a Claude chat, then paste Claude’s
        whole reply below. It becomes a draft you approve as usual.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {requests.map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() => copy(mode)}
            disabled={Boolean(busy)}
            className="rounded-md px-3 py-2 text-sm ring-1 ring-gray-300 disabled:opacity-50 dark:ring-gray-700"
          >
            {copied === mode ? 'Copied ✓' : label}
          </button>
        ))}
      </div>
      {manual && (
        <label className="mt-3 block text-sm">
          <span className="text-xs text-gray-500">
            Your browser wouldn’t copy it. Select all of this and copy it yourself:
          </span>
          <textarea
            readOnly
            value={manual}
            rows={4}
            className={field}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}

      <form
        className="mt-4 space-y-2"
        onSubmit={async (e) => {
          e.preventDefault()
          const left = await paste(reply)
          if (left) {
            setReply('')
            setCopied(null)
            setManual(null)
            setSkipped(left)
          }
        }}
      >
        <textarea
          value={reply}
          onChange={(e) => {
            setReply(e.target.value)
            setSkipped(null)
          }}
          rows={3}
          className={field}
          placeholder="Paste Claude’s reply here"
        />
        <button
          type="submit"
          disabled={Boolean(busy) || !reply.trim()}
          className="rounded-md bg-gray-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900"
        >
          {busy === 'paste' ? 'Reading…' : 'Use this plan'}
        </button>
      </form>
      {skipped?.length > 0 && (
        <p className="mt-2 text-sm text-amber-600">
          Left out exercises this app doesn’t know: {skipped.join(', ')}.
        </p>
      )}
    </section>
  )
}
