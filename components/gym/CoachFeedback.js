import { useState } from 'react'
import { useFeedback } from '@/lib/gym/client'
import { FEEDBACK_MAX } from '@/lib/gym/feedback.mjs'
import { MAX_SECONDS, canRecord, useRecorder } from '@/lib/gym/recorder'

const primary =
  'flex-1 rounded-lg bg-gray-900 px-4 py-3 text-sm font-medium text-white disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900'
const quiet =
  'rounded-lg px-4 py-3 text-sm font-medium text-gray-700 ring-1 ring-gray-300 disabled:opacity-50 dark:text-gray-300 dark:ring-gray-700'

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** The coach's answer: its reply, and each change to take or leave. */
function Answer({ answer, results, busy, onAccept, onDismiss, onEdit }) {
  const [skip, setSkip] = useState(() => new Set())
  const offered = results.map((r, i) => ({ ...r, i, fits: Boolean(r) })).filter((r) => r.fits)
  const taking = offered.filter((r) => !skip.has(r.i)).length
  const missed = results.length - offered.length
  const toggle = (i) =>
    setSkip((was) => {
      const next = new Set(was)
      if (!next.delete(i)) next.add(i)
      return next
    })
  return (
    <div className="mt-3 space-y-3">
      <p className="text-gray-700 dark:text-gray-300">{answer.reply}</p>
      {offered.length > 0 && (
        <ul className="space-y-2">
          {offered.map((r) => (
            <li key={r.i}>
              <label className="flex gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
                <input
                  type="checkbox"
                  checked={!skip.has(r.i)}
                  onChange={() => toggle(r.i)}
                  className="mt-0.5 h-5 w-5 rounded"
                />
                <span className="flex-1 text-sm">
                  <span className="text-xs text-gray-500">{r.day}</span>
                  <span className="block font-medium text-gray-900 dark:text-gray-100">
                    {r.text}
                  </span>
                  {r.why && <span className="block text-gray-500">{r.why}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {missed > 0 && (
        <p className="text-sm text-gray-500">
          {missed === 1 ? 'One suggestion' : `${missed} suggestions`} didn’t fit your plan and{' '}
          {missed === 1 ? 'was' : 'were'} left out.
        </p>
      )}
      <div className="flex gap-2">
        {offered.length > 0 ? (
          <>
            <button
              type="button"
              className={primary}
              disabled={busy || !taking}
              onClick={() => onAccept(skip)}
            >
              {taking === 1 ? 'Make this change' : `Make these ${taking} changes`}
            </button>
            <button type="button" className={quiet} disabled={busy} onClick={onDismiss}>
              No thanks
            </button>
          </>
        ) : (
          <button type="button" className={quiet} onClick={onDismiss}>
            OK
          </button>
        )}
      </div>
      <button type="button" onClick={onEdit} disabled={busy} className="text-sm underline">
        Not what I meant: change what I said
      </button>
    </div>
  )
}

/** After a session: say or type how it went, then take or leave what the coach would change. */
export default function CoachFeedback({ date, plan, onUndo }) {
  const { saved, results, transcribe, keep, send, accept, dismiss } = useFeedback(date)
  const [open, setOpen] = useState(Boolean(saved))
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(saved?.text || '')
  const [busy, setBusy] = useState(null) // 'voice' | 'coach' | 'save'
  const [error, setError] = useState(null)
  // A recording that couldn't be sent (no signal, say), kept so it needn't be said again.
  const [unsent, setUnsent] = useState(null)

  const run = async (what, task) => {
    setBusy(what)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(
        e instanceof TypeError ? 'No connection. Try again when you have signal.' : e.message
      )
    } finally {
      setBusy(null)
    }
  }

  const hear = (blob) => {
    setUnsent(blob)
    return run('voice', async () => {
      const heard = await transcribe(blob)
      setUnsent(null)
      if (!heard) throw new Error('Nothing was heard. Try again, or type instead.')
      const all = [text.trim(), heard].filter(Boolean).join(' ').slice(0, FEEDBACK_MAX)
      setText(all)
      await keep(all)
    })
  }

  const recorder = useRecorder({ onDone: hear, onError: setError })
  const speak = () => {
    setOpen(true)
    setError(null)
    recorder.start()
  }
  const recording = recorder.state === 'recording'
  const voice = plan.voice && canRecord()
  const made = (plan.programme.adjusted || []).filter((a) => a.date === date)
  const answered = saved?.answer && !editing

  const finish = (task) =>
    run('save', async () => {
      await task()
      setText('')
      setOpen(false)
    })

  return (
    <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      {made.length > 0 && (
        <div className="mb-4 text-sm" role="status">
          <p className="font-medium text-green-700 dark:text-green-400">✓ Plan updated</p>
          <ul className="mt-1 list-disc pl-5 text-gray-700 dark:text-gray-300">
            {made
              .flatMap((a) => a.changes)
              .map((c, i) => (
                <li key={i}>{c}</li>
              ))}
          </ul>
          {plan.undo?.date === date && (
            <button type="button" onClick={onUndo} className="mt-2 underline">
              Undo
            </button>
          )}
        </div>
      )}
      <h2 className="font-bold text-gray-900 dark:text-gray-100">
        {made.length ? 'Anything else?' : 'How did it go?'}
      </h2>
      {!open && (
        <>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Too easy, too hard, didn’t like something? Tell the coach and it’ll suggest changes to
            your plan.
          </p>
          <div className="mt-3 flex gap-2">
            {voice && (
              <button type="button" onClick={speak} className={primary}>
                🎙 Speak
              </button>
            )}
            <button type="button" onClick={() => setOpen(true)} className={voice ? quiet : primary}>
              Type
            </button>
          </div>
        </>
      )}
      {open && answered && (
        <>
          <p className="mt-1 text-sm text-gray-500">“{saved.text}”</p>
          <Answer
            answer={saved.answer}
            results={results}
            busy={Boolean(busy)}
            onAccept={(skip) => finish(() => accept(skip))}
            onDismiss={() => finish(dismiss)}
            onEdit={() => {
              setText(saved.text)
              setEditing(true)
            }}
          />
        </>
      )}
      {open && !answered && (
        <div className="mt-3 space-y-3">
          {recorder.state !== 'idle' ? (
            <div className="flex items-center gap-3" role="status">
              <span className="h-3 w-3 animate-pulse rounded-full bg-red-600" aria-hidden="true" />
              <span className="flex-1 text-sm">
                {recording ? 'Listening…' : 'Starting the microphone…'}{' '}
                <span className="tabular-nums text-gray-500">
                  {clock(recorder.seconds)} / {clock(MAX_SECONDS)}
                </span>
              </span>
              <button
                type="button"
                onClick={recorder.stop}
                disabled={!recording}
                className="rounded-lg bg-red-600 px-5 py-3 text-sm font-medium text-white disabled:opacity-50"
              >
                Done
              </button>
            </div>
          ) : (
            <>
              <textarea
                aria-label="How it went"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={4}
                maxLength={FEEDBACK_MAX}
                disabled={Boolean(busy)}
                placeholder="e.g. “Bench felt easy. I don’t like the shoulder press machine, swap it for something else.”"
                className="w-full rounded-md border-gray-300 bg-transparent text-base dark:border-gray-700"
              />
              {busy && busy !== 'save' && (
                <p role="status" className="text-sm text-gray-500">
                  {busy === 'voice' ? 'Turning that into text…' : 'The coach is thinking…'}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  className={primary}
                  disabled={Boolean(busy) || !text.trim()}
                  onClick={() =>
                    run('coach', async () => {
                      await send(text)
                      setEditing(false)
                    })
                  }
                >
                  Send to coach
                </button>
                {voice && (
                  <button type="button" className={quiet} disabled={Boolean(busy)} onClick={speak}>
                    🎙 {text.trim() ? 'Add more' : 'Speak'}
                  </button>
                )}
              </div>
              {unsent && !busy && (
                <button type="button" onClick={() => hear(unsent)} className="text-sm underline">
                  Try that recording again
                </button>
              )}
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => finish(dismiss)}
                className="block text-sm text-gray-500 underline"
              >
                Cancel
              </button>
            </>
          )}
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-900/30 dark:text-red-200"
        >
          {error}
        </p>
      )}
    </section>
  )
}
