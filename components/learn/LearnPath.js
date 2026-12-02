import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

const STATES = [
  ['todo', 'To do'],
  ['done', 'Done'],
  ['known', 'Knew it'],
  ['skip', 'Skip'],
]
const KIND = { watch: 'Watch', read: 'Read', do: 'Do' }

const SYNC_TEXT = {
  loading: 'Loading your progress…',
  synced: 'Progress is saved to your account and follows you across devices.',
  saving: 'Saving…',
  local: 'Progress is saved in this browser only. Account storage isn’t set up yet.',
  error: 'Couldn’t reach your account just now. Progress is kept in this browser.',
}

const isHttps = (url) => typeof url === 'string' && url.startsWith('https://')

function formatMinutes(m) {
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`
}

function useProgress(pathId) {
  const lsKey = `learn-progress:${pathId}`
  const url = `/api/learn/progress?path=${encodeURIComponent(pathId)}`
  const [progress, setProgress] = useState({})
  const [sync, setSync] = useState('loading')
  const remoteOk = useRef(false)
  const timer = useRef(null)
  // Bumped on every local edit, so a fetch that started before an edit doesn't overwrite it.
  const edits = useRef(0)
  const saving = useRef(false)

  const writeLocal = useCallback(
    (p) => {
      try {
        localStorage.setItem(lsKey, JSON.stringify(p))
      } catch {
        // Storage can be unavailable (private mode); the page still works for this visit.
      }
    },
    [lsKey]
  )

  const pushRemote = useCallback(
    (p) => {
      if (!remoteOk.current) return
      clearTimeout(timer.current)
      saving.current = true
      setSync('saving')
      timer.current = setTimeout(async () => {
        try {
          const res = await fetch(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ progress: p }),
          })
          setSync(res.ok ? 'synced' : 'error')
        } catch {
          setSync('error')
        } finally {
          saving.current = false
        }
      }, 500)
    },
    [url]
  )

  // Fetch the account copy and show it. The account is the source of truth once reachable;
  // the browser copy is only used when storage is off, or uploaded on a device's first sync.
  const refresh = useCallback(
    async ({ initial = false } = {}) => {
      if (!initial && (!remoteOk.current || saving.current)) return
      const editsAtStart = edits.current
      let local = {}
      try {
        local = JSON.parse(localStorage.getItem(lsKey) || '{}') || {}
      } catch {
        local = {}
      }
      const fallBackToLocal = (state) => {
        if (!initial) return setSync(state)
        setProgress(local)
        setSync(state)
      }
      try {
        const res = await fetch(url, { cache: 'no-store' })
        if (res.status === 503) return fallBackToLocal('local')
        if (!res.ok) return fallBackToLocal('error')
        const remote = (await res.json()).progress || {}
        if (edits.current !== editsAtStart) return
        remoteOk.current = true
        if (initial && Object.keys(remote).length === 0 && Object.keys(local).length) {
          setProgress(local)
          pushRemote(local) // first sync from this device: move browser progress to the account
        } else {
          setProgress(remote)
          writeLocal(remote)
          setSync('synced')
        }
      } catch {
        fallBackToLocal('error')
      }
    },
    [lsKey, url, pushRemote, writeLocal]
  )

  useEffect(() => {
    // refresh() only sets state after awaiting the fetch, so this doesn't render synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh({ initial: true })
    // Coming back to the page (another tab, app or device in between) picks up changes made elsewhere.
    let last = 0
    const onReturn = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 2000) return
      last = Date.now()
      refresh()
    }
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    // A page left open on screen gets no focus event when you tick something on your phone,
    // so check quietly every 30 s while it's visible.
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, 30000)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
      clearInterval(poll)
      clearTimeout(timer.current)
    }
  }, [refresh])

  const setStatus = useCallback(
    (id, status) => {
      edits.current += 1
      setProgress((prev) => {
        const next = { ...prev }
        if (status === 'todo') delete next[id]
        else next[id] = status
        writeLocal(next)
        pushRemote(next)
        return next
      })
    },
    [pushRemote, writeLocal]
  )

  return { progress, setStatus, syncText: SYNC_TEXT[sync] }
}

function Meta({ item }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-gray-500 dark:text-gray-400">
      {item.source && <span>{item.source}</span>}
      {item.minutes ? <span className="tabular-nums">{formatMinutes(item.minutes)}</span> : null}
      {item.level && <span>{item.level}</span>}
      {item.hn && (
        <span className="rounded bg-amber-100 px-1.5 font-mono text-xs leading-5 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
          {item.hn.recommenders > 1 ? `HN pick · ${item.hn.recommenders} recommenders` : 'HN pick'}
        </span>
      )}
      {item.depth === 'deep' && (
        <span className="rounded border border-gray-300 px-1.5 font-mono text-xs leading-5 dark:border-gray-700">
          go deeper
        </span>
      )}
    </div>
  )
}

function StatusControl({ value, onChange }) {
  return (
    <div
      role="group"
      aria-label="Status"
      className="mt-1 inline-flex self-start overflow-hidden rounded-md border border-gray-300 dark:border-gray-700"
    >
      {STATES.map(([s, label], i) => {
        const on = value === s
        const onClass =
          s === 'done'
            ? 'bg-green-600 text-white'
            : 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
        return (
          <button
            key={s}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(s)}
            className={`px-3 py-1.5 text-sm ${i ? 'border-l border-gray-300 dark:border-gray-700' : ''} ${
              on
                ? onClass
                : 'text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'
            }`}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

function ItemRow({ item, status, onStatus }) {
  const finished = Boolean(status)
  return (
    <li className="grid grid-cols-1 gap-1 px-4 py-4 sm:grid-cols-[4rem_1fr] sm:gap-3">
      <div className="font-mono text-xs uppercase leading-6 tracking-wider text-gray-500">
        {KIND[item.kind] || item.kind}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <div
          className={`font-semibold ${finished ? 'text-gray-500' : 'text-gray-900 dark:text-gray-100'}`}
        >
          {isHttps(item.url) ? (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-gray-300 underline-offset-4 hover:decoration-primary-500 dark:decoration-gray-600"
            >
              {item.title}
            </a>
          ) : (
            item.title
          )}
        </div>
        <Meta item={item} />
        {item.note && (
          <p className="max-w-prose text-sm text-gray-700 dark:text-gray-300">{item.note}</p>
        )}
        {item.hn?.why && (
          <p className="max-w-prose text-sm text-amber-700 dark:text-amber-400">
            Why HN recommends it: {item.hn.why}
          </p>
        )}
        <StatusControl value={status || 'todo'} onChange={(s) => onStatus(item.id, s)} />
      </div>
    </li>
  )
}

export default function LearnPath({ pathId, path }) {
  const { progress, setStatus, syncText } = useProgress(pathId)
  const [showDeep, setShowDeep] = useState(true)
  const [hideFinished, setHideFinished] = useState(false)

  const pathItems = useMemo(
    () => path.stages.flatMap((s, i) => s.items.map((it) => ({ ...it, stageIndex: i }))),
    [path]
  )
  const core = pathItems.filter((i) => i.depth === 'core')
  const done = core.filter((i) => progress[i.id] === 'done').length
  const known = core.filter((i) => progress[i.id] === 'known' || progress[i.id] === 'skip').length
  const leftMin = core
    .filter((i) => !progress[i.id] && i.minutes)
    .reduce((a, i) => a + i.minutes, 0)
  const stagesDone = path.stages.filter((s) =>
    s.items.filter((i) => i.depth === 'core').every((i) => progress[i.id])
  ).length
  const next = core.find((i) => !progress[i.id])

  const visible = (it) => (showDeep || it.depth !== 'deep') && !(hideFinished && progress[it.id])

  return (
    <div className="mx-auto max-w-3xl space-y-10 pb-16 pt-6">
      <header className="space-y-4">
        <p className="font-mono text-xs uppercase tracking-wider text-gray-500">
          Learning path · private
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100 sm:text-4xl">
          {path.title}
        </h1>
        <p className="max-w-prose text-gray-600 dark:text-gray-400">{path.intro}</p>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums text-gray-600 dark:text-gray-400">
            <span>
              <b className="text-gray-900 dark:text-gray-100">
                {done + known}/{core.length}
              </b>{' '}
              core items finished
            </span>
            <span>
              <b className="text-gray-900 dark:text-gray-100">
                {stagesDone}/{path.stages.length}
              </b>{' '}
              stages complete
            </span>
            {leftMin > 0 && (
              <span>
                <b className="text-gray-900 dark:text-gray-100">{Math.round(leftMin / 6) / 10} h</b>{' '}
                of timed HN videos left
              </span>
            )}
          </div>
          <div
            className="flex h-2 overflow-hidden rounded bg-gray-200 dark:bg-gray-800"
            aria-hidden="true"
          >
            <span className="bg-green-600" style={{ width: `${(100 * done) / core.length}%` }} />
            <span
              className="bg-green-300 dark:bg-green-900"
              style={{ width: `${(100 * known) / core.length}%` }}
            />
          </div>
          <p className="text-xs text-gray-500" aria-live="polite">
            {syncText}
          </p>
        </div>
      </header>

      <section
        aria-live="polite"
        className="space-y-3 rounded-lg border border-l-4 border-gray-200 border-l-primary-500 p-5 dark:border-gray-800 dark:border-l-primary-500"
      >
        {next ? (
          <>
            <p className="font-mono text-xs uppercase tracking-wider text-gray-500">
              Next up · stage {next.stageIndex + 1}: {path.stages[next.stageIndex].title}
            </p>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{next.title}</h2>
            <Meta item={next} />
            {next.note && <p className="max-w-prose text-sm">{next.note}</p>}
            <div className="flex flex-wrap gap-2">
              {isHttps(next.url) && (
                <a
                  href={next.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-md bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700"
                >
                  {next.kind === 'watch' ? 'Watch on YouTube' : 'Open'}
                </a>
              )}
              <button
                type="button"
                onClick={() => setStatus(next.id, 'done')}
                className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-100 dark:border-gray-700 dark:hover:bg-gray-800"
              >
                Mark done
              </button>
              <button
                type="button"
                onClick={() => setStatus(next.id, 'known')}
                className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-100 dark:border-gray-700 dark:hover:bg-gray-800"
              >
                I already know this
              </button>
            </div>
          </>
        ) : (
          <h2 className="text-xl font-semibold">You’ve finished every core item.</h2>
        )}
      </section>

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-gray-600 dark:text-gray-400">
        <label className="inline-flex items-center gap-2">
          <input
            id="show-deep"
            type="checkbox"
            checked={showDeep}
            onChange={(e) => setShowDeep(e.target.checked)}
            className="rounded"
          />
          Show “go deeper” items
        </label>
        <label className="inline-flex items-center gap-2">
          <input
            id="hide-finished"
            type="checkbox"
            checked={hideFinished}
            onChange={(e) => setHideFinished(e.target.checked)}
            className="rounded"
          />
          Hide finished items
        </label>
      </div>

      <div className="space-y-10">
        {path.stages.map((stage, i) => {
          const stageCore = stage.items.filter((x) => x.depth === 'core')
          const fin = stageCore.filter((x) => progress[x.id]).length
          const complete = fin === stageCore.length
          const items = stage.items.filter(visible)
          return (
            <section key={stage.id} id={`stage-${stage.id}`} className="space-y-3">
              <div className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-3 gap-y-1">
                <span className="font-mono text-sm text-primary-600 dark:text-primary-400">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                  {stage.title}
                </h3>
                <span
                  className={`font-mono text-sm tabular-nums ${complete ? 'text-green-600' : 'text-gray-500'}`}
                >
                  {complete ? 'complete' : `${fin}/${stageCore.length}`}
                </span>
                <p className="col-start-2 col-end-4 text-sm text-gray-600 dark:text-gray-400">
                  {stage.goal}
                </p>
                {stage.error && (
                  <span className="col-start-2 col-end-4 justify-self-start rounded bg-primary-100 px-2 font-mono text-xs leading-6 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300">
                    Error you’ll meet: <b className="font-medium">{stage.error[0]}</b>{' '}
                    {stage.error[1]}
                  </span>
                )}
              </div>
              {items.length > 0 && (
                <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                  {items.map((it) => (
                    <ItemRow key={it.id} item={it} status={progress[it.id]} onStatus={setStatus} />
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </div>

      {path.shelf?.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Around Rust</h2>
          <p className="max-w-prose text-sm text-gray-600 dark:text-gray-400">
            Talks Hacker News keeps pointing to that aren’t on the main path: design history, a
            famous critique, and a bit of comedy.
          </p>
          <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
            {path.shelf
              .filter((it) => !(hideFinished && progress[it.id]))
              .map((it) => (
                <ItemRow key={it.id} item={it} status={progress[it.id]} onStatus={setStatus} />
              ))}
          </ul>
        </section>
      )}
    </div>
  )
}
