import { useMemo, useState } from 'react'
import GymShell from '@/components/gym/GymShell'
import ChatPlan from '@/components/gym/ChatPlan'
import ProgrammeView from '@/components/gym/ProgrammeView'
import { formatDate, localToday, useLibrary, usePlan } from '@/lib/gym/client'
import { DEFAULT_EQUIPMENT } from '@/lib/gym/library'

const field =
  'w-full rounded-md border-gray-300 bg-transparent text-sm dark:border-gray-700 dark:bg-transparent'

function ProfileForm({ profile, onSave, busy }) {
  const [form, setForm] = useState(() => ({
    goals: profile?.goals || '',
    equipment: profile?.equipment || DEFAULT_EQUIPMENT,
    notes: profile?.notes || '',
    gymDays: profile?.gymDays ?? 3,
    runDays: profile?.runDays ?? 1,
    sessionMinutes: profile?.sessionMinutes ?? 60,
    bodyweightKg: profile?.bodyweightKg ?? '',
  }))
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(form)
      }}
    >
      <label className="block text-sm">
        <span className="font-medium">Goals</span>
        <textarea
          value={form.goals}
          onChange={set('goals')}
          rows={4}
          className={field}
          placeholder="What you're training for, what matters most, weak points to bring up…"
        />
      </label>
      <label className="block text-sm">
        <span className="font-medium">Equipment</span>
        <textarea value={form.equipment} onChange={set('equipment')} rows={3} className={field} />
      </label>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['gymDays', 'Gym days / week'],
          ['runDays', 'Run days / week'],
          ['sessionMinutes', 'Minutes / session'],
          ['bodyweightKg', 'Bodyweight (kg, optional)'],
        ].map(([k, label]) => (
          <label key={k} className="block text-sm">
            <span className="text-xs text-gray-500">{label}</span>
            <input value={form[k]} onChange={set(k)} inputMode="decimal" className={field} />
          </label>
        ))}
      </div>
      <label className="block text-sm">
        <span className="font-medium">Anything else</span>
        <textarea
          value={form.notes}
          onChange={set('notes')}
          rows={2}
          className={field}
          placeholder="Injuries, exercises you like or hate, upcoming events…"
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="rounded-md bg-gray-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900"
      >
        {busy ? 'Saving…' : 'Save'}
      </button>
    </form>
  )
}

function Section({ title, children, right }) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  )
}

/** Your profile, your approved programme, and drafting a new one with the coach. */
export default function PlanPage() {
  const [today] = useState(localToday)
  const { library } = useLibrary()
  const {
    plan,
    error,
    busy,
    saveProfile,
    approve,
    restore,
    undoAdjustment,
    discard,
    draft,
    paste,
    requestText,
  } = usePlan(today)
  const [editingProfile, setEditingProfile] = useState(false)
  const [feedback, setFeedback] = useState('')
  const names = useMemo(
    () => Object.fromEntries((library?.exercises || []).map((e) => [e.id, e.name])),
    [library]
  )

  if (!plan) {
    return (
      <GymShell title="Plan">
        <p className="text-gray-500">{error || 'Loading…'}</p>
      </GymShell>
    )
  }

  const { profile, programme, draft: pending, past, coach } = plan
  const showProfileForm = editingProfile || !profile
  const drafting = busy === 'draft'

  return (
    <GymShell title="Plan">
      <h1 className="mb-6 text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
        Plan
      </h1>
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-900/30 dark:text-red-200"
        >
          {error}
        </p>
      )}

      <Section
        title="About you"
        right={
          profile && !editingProfile ? (
            <button
              type="button"
              onClick={() => setEditingProfile(true)}
              className="text-sm text-gray-500 underline"
            >
              Edit
            </button>
          ) : null
        }
      >
        {showProfileForm ? (
          <ProfileForm
            profile={profile}
            busy={busy === 'profile'}
            onSave={async (p) => {
              if (await saveProfile(p)) setEditingProfile(false)
            }}
          />
        ) : (
          <div className="space-y-1 text-sm text-gray-700 dark:text-gray-300">
            <p className="whitespace-pre-line">{profile.goals || 'No goals written yet.'}</p>
            <p className="text-gray-500">
              {profile.gymDays} gym and {profile.runDays} run{' '}
              {profile.gymDays + profile.runDays === 1 ? 'day' : 'days'} a week · ~
              {profile.sessionMinutes} min
              {profile.bodyweightKg ? ` · ${profile.bodyweightKg} kg` : ''}
            </p>
          </div>
        )}
      </Section>

      {drafting && (
        <p
          className="mb-6 rounded-md bg-gray-50 p-3 text-sm text-gray-700 dark:bg-gray-900 dark:text-gray-300"
          role="status"
        >
          The coach is writing your plan from your profile and history. This takes up to a minute;
          keep this page open.
        </p>
      )}

      {pending && (
        <Section title={`Draft: ${pending.name}`}>
          <p className="mb-3 text-xs text-gray-500">
            Drafted {formatDate(pending.createdAt.slice(0, 10))}. Nothing changes until you approve
            it{programme ? ', and your current plan is kept so you can go back' : ''}.
          </p>
          <ProgrammeView programme={pending} names={names} />
          <div className="mt-4 space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={approve}
                disabled={Boolean(busy)}
                className="rounded-md bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy === 'approve' ? 'Approving…' : 'Approve this plan'}
              </button>
              <button
                type="button"
                onClick={discard}
                disabled={Boolean(busy)}
                className="px-3 py-2 text-sm text-gray-500"
              >
                Discard
              </button>
            </div>
            <div className="space-y-2">
              <textarea
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                rows={2}
                className={field}
                placeholder="Want changes? e.g. “swap barbell rows for something easier on my back”"
              />
              {coach && (
                <button
                  type="button"
                  onClick={async () => {
                    if (await draft('revise', feedback)) setFeedback('')
                  }}
                  disabled={Boolean(busy) || !feedback.trim()}
                  className="rounded-md px-3 py-2 text-sm ring-1 ring-gray-300 disabled:opacity-50 dark:ring-gray-700"
                >
                  Redo with these changes
                </button>
              )}
            </div>
          </div>
        </Section>
      )}

      <Section title={programme ? programme.name : 'Your programme'}>
        {programme ? (
          <>
            <p className="mb-3 text-xs text-gray-500">
              Approved {formatDate(programme.approvedAt.slice(0, 10))}.
            </p>
            {programme.adjusted?.length > 0 && (
              <details className="mb-4 rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-900" open>
                <summary className="cursor-pointer font-medium">Changed after sessions</summary>
                <ul className="mt-2 space-y-3">
                  {[...programme.adjusted].reverse().map((a, i) => (
                    <li key={i}>
                      <p className="text-xs text-gray-500">
                        {formatDate(a.date)} · “{a.said}”
                      </p>
                      <ul className="list-disc pl-5 text-gray-700 dark:text-gray-300">
                        {a.changes.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
                {plan.undo && (
                  <button
                    type="button"
                    onClick={undoAdjustment}
                    disabled={Boolean(busy)}
                    className="mt-3 underline disabled:opacity-50"
                  >
                    Undo changes from {formatDate(plan.undo.date)}
                  </button>
                )}
              </details>
            )}
            <ProgrammeView programme={programme} names={names} targets={plan.upcoming} />
          </>
        ) : (
          <p className="text-sm text-gray-600 dark:text-gray-400">
            No programme yet. Fill in “About you”, then let the coach draft one from your goals and
            history. You approve it before anything changes.
          </p>
        )}
        {profile && !pending && (
          <div className="mt-4 flex flex-wrap gap-2">
            {coach ? (
              <>
                <button
                  type="button"
                  onClick={() => draft('new')}
                  disabled={Boolean(busy)}
                  className="rounded-md bg-gray-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900"
                >
                  {programme ? 'Draft a new plan' : 'Draft my plan'}
                </button>
                {programme && (
                  <button
                    type="button"
                    onClick={() => draft('review')}
                    disabled={Boolean(busy)}
                    className="rounded-md px-4 py-2 text-sm ring-1 ring-gray-300 disabled:opacity-50 dark:ring-gray-700"
                  >
                    Review my progress
                  </button>
                )}
              </>
            ) : (
              <p className="text-sm text-gray-500">
                The coach isn’t set up on this deployment (no Groq or Anthropic API key), but you
                can plan in a Claude chat below.
              </p>
            )}
          </div>
        )}
      </Section>

      {past.length > 0 && (
        <Section title="Past plans">
          <ul className="space-y-2">
            {past.map(({ key, programme: p }) => (
              <li key={key} className="rounded-xl border border-gray-200 dark:border-gray-800">
                <details>
                  <summary className="cursor-pointer p-4">
                    <span className="font-medium text-gray-900 dark:text-gray-100">{p.name}</span>
                    <span className="block text-xs text-gray-500">
                      {p.approvedAt && `${formatDate(p.approvedAt.slice(0, 10))} to `}
                      {formatDate(p.endedAt.slice(0, 10))}
                    </span>
                  </summary>
                  <div className="space-y-4 px-4 pb-4">
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Go back to “${p.name}”? Your current plan moves to Past plans.`
                          )
                        )
                          restore(key)
                      }}
                      className="rounded-md bg-gray-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900"
                    >
                      Use this plan again
                    </button>
                    <ProgrammeView programme={p} names={names} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {profile && (
        <ChatPlan
          requests={
            pending
              ? [
                  [
                    'revise',
                    feedback.trim()
                      ? 'Copy request: redo draft with my changes'
                      : 'Copy request: redo this draft',
                  ],
                ]
              : programme
                ? [
                    ['new', 'Copy request: new plan'],
                    ['review', 'Copy request: review my progress'],
                  ]
                : [['new', 'Copy request: my plan']]
          }
          feedback={pending ? feedback : ''}
          requestText={requestText}
          paste={async (text) => {
            const skipped = await paste(text)
            if (skipped) setFeedback('')
            return skipped
          }}
          busy={busy}
        />
      )}
    </GymShell>
  )
}
