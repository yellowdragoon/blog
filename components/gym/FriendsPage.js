import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useState } from 'react'
import { BarChart, TableView } from './charts'
import GymShell from './GymShell'
import { formatDate, localToday, useVault } from '@/lib/gym/client'
import { useFriends } from '@/lib/gym/friends-client'
import { MAX_NAME } from '@/lib/gym/friends.mjs'
import { pushOn, pushSupported, turnOffPush, turnOnPush } from '@/lib/gym/push-client'

const button =
  'rounded-lg bg-gray-900 px-4 py-3 text-sm font-medium text-white disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900'
const quiet =
  'rounded-lg px-4 py-3 text-sm font-medium text-gray-600 ring-1 ring-gray-300 disabled:opacity-50 dark:text-gray-300 dark:ring-gray-700'
const danger =
  'rounded-lg px-4 py-3 text-sm font-medium text-red-600 ring-1 ring-red-300 disabled:opacity-50 dark:text-red-400 dark:ring-red-900'
const text = 'text-sm text-gray-600 dark:text-gray-400'
const input = 'w-full rounded-md border-gray-300 bg-transparent dark:border-gray-700'

const COPY = {
  sees: 'Friends you accept see the name you choose, your workouts per week, your last five sessions (date, sets, total weight, minutes and number of records) and up to six lifts with their estimated one-rep max.',
  hidden: 'They never see your notes, bodyweight, goals, plan, runs or individual sets.',
  told: 'They can also be told, once a day, that a friend has started training.',
  waiting: 'You have an invite waiting. It carries on once sharing is on.',
  invite: 'Send this link to a friend. When they ask to be friends, accept them here.',
  allowed: 'They need to be invited to the app by Henry too, to sign in.',
  unsupported:
    'This browser can’t show them. On an iPhone, add the app to your Home Screen first (Share → Add to Home Screen) and open it from there.',
  off: 'Turn off sharing? This removes all your friends and deletes every shared card. It can’t be undone.',
}

const short = (date) => formatDate(date, { weekday: false })
const nameOf = (friend) => friend.card?.name || friend.name || 'A friend'
const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`

function lastTrained(card, today) {
  if (!card) return 'Nothing shared yet'
  const last = card.sessions[0]?.date
  if (!last) return 'No sessions yet'
  return last === today ? 'Trained today' : `Last trained ${formatDate(last)}`
}

function sessionText(s) {
  const parts = [count(s.sets, 'set')]
  if (s.volume) parts.push(`${s.volume.toLocaleString('en-GB')} kg`)
  if (s.minutes) parts.push(`${s.minutes} min`)
  if (s.records) parts.push(count(s.records, 'record'))
  return parts.join(' · ')
}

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

function Section({ title, children }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">{title}</h2>
      {children}
    </section>
  )
}

function Heading({ children }) {
  return (
    <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wider text-gray-500">
      {children}
    </h3>
  )
}

/** The name friends see, with a button to save it. */
function NameForm({ initial = '', action, disabled, onSave }) {
  const [name, setName] = useState(initial)
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(name)
      }}
    >
      <label
        htmlFor="friend-name"
        className="block text-sm font-medium text-gray-700 dark:text-gray-300"
      >
        Your name, as friends see it
      </label>
      <input
        id="friend-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={MAX_NAME}
        autoComplete="nickname"
        className={input}
      />
      <button type="submit" className={button} disabled={disabled || !name.trim()}>
        {action}
      </button>
    </form>
  )
}

function inviteNote(id, { me, friends }) {
  if (id === me.id) return 'This is your own invite link. Send it to a friend.'
  const status = friends.find((f) => f.id === id)?.status
  if (status === 'friend') return 'You’re already friends with whoever sent this invite.'
  if (status === 'out') return 'You’ve asked already. They still need to accept.'
  return null
}

/** An invite link you opened: asking takes a tap, so a link can't do it by itself. */
function Invite({ id, state, busy, onAsk, onClose }) {
  const note = inviteNote(id, state)
  return (
    <Section title="You have an invite">
      <p className={text}>{note || 'Ask to be friends? They’ll see your name and can accept.'}</p>
      <div className="flex gap-3">
        {!note && (
          <button type="button" className={button} disabled={Boolean(busy)} onClick={onAsk}>
            {busy === 'add' ? 'Asking…' : 'Ask to be friends'}
          </button>
        )}
        <button type="button" className={quiet} disabled={Boolean(busy)} onClick={onClose}>
          {note ? 'Close' : 'Not now'}
        </button>
      </div>
    </Section>
  )
}

function Requests({ friends, busy, onAccept, onRemove }) {
  const asked = friends.filter((f) => f.status === 'in')
  const sent = friends.filter((f) => f.status === 'out')
  if (!asked.length && !sent.length) return null
  return (
    <Section title="Requests">
      <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
        {asked.map((f) => (
          <li key={f.id} className="space-y-3 p-3">
            <p className="font-medium text-gray-900 dark:text-gray-100">{nameOf(f)}</p>
            <div className="flex gap-3">
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() => onAccept(f.id)}
              >
                Accept
              </button>
              <button
                type="button"
                className={quiet}
                disabled={busy}
                onClick={() => onRemove(f.id)}
              >
                Decline
              </button>
            </div>
          </li>
        ))}
        {sent.map((f) => (
          <li key={f.id} className="flex items-center gap-3 p-3">
            <p className="min-w-0 flex-1 text-sm text-gray-500">Waiting for them to accept</p>
            <button type="button" className={quiet} disabled={busy} onClick={() => onRemove(f.id)}>
              Cancel
            </button>
          </li>
        ))}
      </ul>
    </Section>
  )
}

/** What a friend shared: weeks, recent sessions, lifts. */
function CardView({ card }) {
  const { weeks, sessions, lifts } = card
  return (
    <div>
      {weeks.length > 0 && (
        <>
          <Heading>Workouts per week</Heading>
          <BarChart
            title={`${card.name}: workouts per week`}
            data={weeks.map((w, i) => ({
              key: w.week,
              label: i % 3 === 0 || i === weeks.length - 1 ? short(w.week) : '',
              value: w.count,
              tip: `Week of ${short(w.week)}: ${count(w.count, 'workout')}`,
            }))}
          />
          <TableView
            caption={`${card.name}: workouts per week`}
            columns={['Week of', 'Workouts']}
            rows={weeks.map((w) => [short(w.week), w.count])}
          />
        </>
      )}
      {sessions.length > 0 && (
        <>
          <Heading>Recent sessions</Heading>
          <ul className="space-y-1 text-sm">
            {sessions.map((s) => (
              <li key={s.date} className="flex gap-2">
                <span className="flex-1 text-gray-700 dark:text-gray-300">
                  {formatDate(s.date)}
                </span>
                <span className="text-right tabular-nums text-gray-500">{sessionText(s)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {lifts.length > 0 && (
        <>
          <Heading>Lifts, estimated one-rep max</Heading>
          <ul className="space-y-1 text-sm">
            {lifts.map((l, i) => (
              <li key={i} className="flex gap-2">
                <span className="flex-1 text-gray-700 dark:text-gray-300">{l.name}</span>
                <span className="text-right tabular-nums text-gray-500">
                  {`${l.kg} kg (${l.change < 0 ? '−' : '+'}${Math.abs(l.change)} since ${short(l.since)})`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function Friend({ friend, list, today, busy, onList, onRemove }) {
  const name = nameOf(friend)
  return (
    <details className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <summary className="cursor-pointer">
        <span className="font-medium text-gray-900 dark:text-gray-100">{name}</span>
        <span className="block text-xs text-gray-500">
          {lastTrained(friend.card, today)}
          {list && ` · ${list}`}
        </span>
      </summary>
      {friend.card && <CardView card={friend.card} />}
      <Heading>List</Heading>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          onList(new FormData(e.currentTarget).get('list'))
        }}
      >
        <input
          key={list}
          name="list"
          defaultValue={list}
          list="friend-lists"
          maxLength={MAX_NAME}
          autoComplete="off"
          placeholder="Such as Gym crew"
          aria-label={`List for ${name}`}
          className={input}
        />
        <button type="submit" className={quiet}>
          Save
        </button>
      </form>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (window.confirm(`Remove ${name}? You’ll stop sharing progress.`)) onRemove()
        }}
        className="mt-3 text-sm text-red-600 disabled:opacity-50 dark:text-red-400"
      >
        Remove friend
      </button>
    </details>
  )
}

/** Accepted friends, whoever trained last first, filtered by list. */
function FriendList({ friends, lists, today, busy, onList, onRemove }) {
  const [filter, setFilter] = useState(null)
  const names = [...new Set(friends.map((f) => lists[f.id]).filter(Boolean))].sort()
  // The list you were looking at can go, when its last friend leaves it.
  const chosen = names.includes(filter) ? filter : null
  const last = (f) => f.card?.sessions[0]?.date || ''
  const shown = friends
    .filter((f) => !chosen || lists[f.id] === chosen)
    .sort((a, b) => last(b).localeCompare(last(a)) || nameOf(a).localeCompare(nameOf(b)))
  return (
    <Section title="Friends">
      {friends.length === 0 && <p className={text}>No friends yet. Send your link below.</p>}
      {names.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Lists">
          {[null, ...names].map((name) => (
            <button
              key={name ?? ''}
              type="button"
              onClick={() => setFilter(name)}
              aria-pressed={chosen === name}
              className={`rounded-full px-3 py-1.5 text-sm ${
                chosen === name
                  ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
                  : 'text-gray-600 ring-1 ring-gray-300 dark:text-gray-300 dark:ring-gray-700'
              }`}
            >
              {name ?? 'All'}
            </button>
          ))}
        </div>
      )}
      <datalist id="friend-lists">
        {names.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {shown.map((f) => (
        <Friend
          key={f.id}
          friend={f}
          list={lists[f.id] || ''}
          today={today}
          busy={busy}
          onList={(list) => onList(f.id, list)}
          onRemove={() => onRemove(f.id)}
        />
      ))}
    </Section>
  )
}

function InviteLink({ id }) {
  const [copied, setCopied] = useState(false)
  const link = `${window.location.origin}/gym/friends?add=${id}`
  return (
    <Section title="Invite a friend">
      <p className={text}>{COPY.invite}</p>
      <input
        readOnly
        value={link}
        onFocus={(e) => e.target.select()}
        aria-label="Your invite link"
        className={input}
      />
      <button
        type="button"
        className={button}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link)
            setCopied(true)
          } catch {
            setCopied(false)
          }
        }}
      >
        {copied ? 'Copied' : 'Copy link'}
      </button>
      <p className="text-xs text-gray-500">{COPY.allowed}</p>
    </Section>
  )
}

/** Turn notifications on or off for this device. */
function Notifications({ pushKey }) {
  const uid = useVault().vault?.uid
  const [supported] = useState(pushSupported)
  const [on, setOn] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    pushOn(uid).then(setOn, () => setOn(false))
  }, [uid])

  const toggle = async () => {
    setBusy(true)
    setError(null)
    try {
      await (on ? turnOffPush() : turnOnPush(pushKey, uid))
      setOn(!on)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="Notifications">
      <p className={text}>Hear on this device when a friend starts training, once a day each.</p>
      <Alert>{error}</Alert>
      {supported ? (
        <button
          type="button"
          className={on ? quiet : button}
          disabled={busy || on === null}
          onClick={toggle}
        >
          {on ? 'Turn off notifications' : 'Turn on notifications'}
        </button>
      ) : (
        <p className={text}>{COPY.unsupported}</p>
      )}
    </Section>
  )
}

function SharingOff({ invited, busy, onTurnOn }) {
  return (
    <div className="space-y-4">
      {invited && <p className={text}>{COPY.waiting}</p>}
      <p className={text}>Share a summary of your training with friends, and see theirs.</p>
      <p className={text}>{COPY.sees}</p>
      <p className={text}>{COPY.hidden}</p>
      <p className={text}>{COPY.told}</p>
      <p className={text}>
        <Link href="/gym/privacy" className="underline">
          What the site can see
        </Link>
      </p>
      <NameForm
        action={busy === 'on' ? 'Turning on…' : 'Turn on sharing'}
        disabled={Boolean(busy)}
        onSave={onTurnOn}
      />
    </div>
  )
}

// Inside GymShell, so it only starts once your data is unlocked on this device.
function Friends({ add }) {
  const router = useRouter()
  const [today] = useState(localToday)
  const friends = useFriends()
  const { state, social, error, busy } = friends
  const closeInvite = () => router.replace('/gym/friends')

  if (!state) {
    if (!error) return <p className="text-gray-500">Loading…</p>
    return (
      <div className="space-y-3">
        <Alert>{error}</Alert>
        <button type="button" className={quiet} onClick={friends.reload}>
          Try again
        </button>
      </div>
    )
  }

  if (!state.on || !social) {
    return (
      <div className="space-y-4">
        <Alert>{error}</Alert>
        <SharingOff invited={Boolean(add)} busy={busy} onTurnOn={friends.turnOn} />
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <Alert>{error}</Alert>
      {add && (
        <Invite
          id={add}
          state={state}
          busy={busy}
          onAsk={async () => {
            if (await friends.add(add)) closeInvite()
          }}
          onClose={closeInvite}
        />
      )}
      <Requests
        friends={state.friends}
        busy={Boolean(busy)}
        onAccept={friends.accept}
        onRemove={friends.remove}
      />
      <FriendList
        friends={state.friends.filter((f) => f.status === 'friend')}
        lists={social.lists || {}}
        today={today}
        busy={Boolean(busy)}
        onList={friends.setList}
        onRemove={friends.remove}
      />
      <InviteLink id={state.me.id} />
      {state.pushKey && <Notifications pushKey={state.pushKey} />}
      <Section title="Sharing">
        <NameForm
          key={social.name}
          initial={social.name}
          action={busy === 'rename' ? 'Saving…' : 'Save name'}
          disabled={Boolean(busy)}
          onSave={friends.rename}
        />
        <p className={text}>{COPY.sees}</p>
        <button
          type="button"
          className={danger}
          disabled={Boolean(busy)}
          onClick={() => window.confirm(COPY.off) && friends.turnOff()}
        >
          {busy === 'off' ? 'Turning off…' : 'Turn off sharing'}
        </button>
      </Section>
    </div>
  )
}

/** Friends' progress, and what you share with them. `add` is the id from an invite link, or null. */
export default function FriendsPage({ add }) {
  return (
    <GymShell title="Friends">
      <h1 className="mb-4 text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
        Friends
      </h1>
      <Friends add={add} />
    </GymShell>
  )
}
