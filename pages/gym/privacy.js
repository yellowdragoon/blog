import Link from 'next/link'
import PrivateHead from '@/components/PrivateHead'

// Public on purpose: read it before you sign in.
const REPO = 'https://github.com/yellowdragoon/blog'

function Section({ title, children }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">{title}</h2>
      <div className="space-y-2 text-gray-600 dark:text-gray-400">{children}</div>
    </section>
  )
}

export default function GymPrivacy() {
  return (
    <>
      <PrivateHead title="Privacy · Gym" />
      <div className="mx-auto max-w-xl space-y-7 pb-[calc(4rem+env(safe-area-inset-bottom))] pt-[calc(2.5rem+env(safe-area-inset-top))]">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-gray-500">Gym</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
            Your data, and who can see it
          </h1>
          <p className="mt-2 text-gray-600 dark:text-gray-400">
            In short: your training log is encrypted on your phone with a key only you hold. The
            person who runs this site (Henry) can’t read it. Friends see a short summary, only if
            you turn that on. A few things are visible, and they’re all listed here.
          </p>
        </div>

        <Section title="Encrypted: only you can read it">
          <p>
            Your workouts, sets, notes, plan, profile and your own exercises. They’re encrypted on
            your device (AES-256-GCM) before they’re saved to your account, and even their names are
            scrambled, so the server can’t tell which days you trained.
          </p>
          <p>
            The key is unlocked by your passkey (Face ID or your device’s unlock) or your recovery
            code. The server only keeps locked copies of it, which it can’t open.{' '}
            <strong>
              If you lose every passkey and your recovery code, nobody can recover your data
            </strong>
            , including Henry.
          </p>
        </Section>

        <Section title="What the site can see">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Who you are:</strong> the email and account id from the Google or GitHub
              account you sign in with, to check you’re invited.
            </li>
            <li>
              <strong>That you use it:</strong> when your devices sync, and how many records you
              have and roughly how big they are. Not what’s in them. The time you last synced is
              kept with your account’s internal id, to count how many people use the app. Only the
              latest time is kept, not a history.
            </li>
            <li>
              <strong>Coach requests:</strong> when you tap “Draft my plan”, your profile, a summary
              of recent training and your goal pass through the site to the AI that writes the plan
              (Groq, or Anthropic’s Claude). They’re not stored or logged here, but that provider
              processes them under its own terms. To avoid that, use “Plan in a Claude chat”, which
              copies the request for you to paste into your own chat.
            </li>
            <li>
              <strong>Feedback after a session:</strong> if you tell the coach how it went, what you
              said, that session, your plan and recent results for each exercise go the same way. If
              you speak instead of typing, the recording goes to Groq to be turned into text. It’s
              not stored or logged here.
            </li>
            <li>
              <strong>Strava, if you connect it:</strong> your runs and Strava access are stored on
              the server unencrypted, so the coach can use them. Disconnect Strava to delete them.
            </li>
          </ul>
        </Section>

        <Section title="Friends, if you turn it on">
          <p>
            Sharing is off until you turn it on. Then your device makes a small summary card and
            encrypts it separately for each friend you’ve accepted, so only they can open it. The
            card has the name you chose, your workouts per week, your last five sessions (date,
            sets, volume, minutes and number of records) and up to six lifts (name, estimated
            one-rep max and change). It never has your notes, bodyweight, goals, plan, runs or
            individual sets.
          </p>
          <p>
            The site can see who your friends are, when cards are sent, that you trained on a given
            day, and the push address of each device with notifications on. It can’t see names or
            what’s on a card. It also passes the keys between you and your friends, so this relies
            on the site being honest, like the rest of the app.
          </p>
          <p>
            Turning sharing off removes your friends and deletes the shared cards, though a friend
            may already have seen them.
          </p>
        </Section>

        <Section title="On your devices">
          <p>
            Your data is kept readable on each device you unlock, so the app is fast and works
            offline. Anyone who can get into your unlocked phone can see it, as with your other
            apps. ⋯ → Security → Forget this device removes it.
          </p>
        </Section>

        <Section title="Why trust this">
          <p>
            The app’s code is public, so anyone can check what it does:{' '}
            <a href={REPO} className="text-primary-600 underline dark:text-primary-400">
              github.com/yellowdragoon/blog
            </a>{' '}
            (see <code>lib/gym/crypto.mjs</code>). The encryption protects your data from database
            leaks and from anyone browsing the database. It does rely on the site serving that
            honest code, as any web app does.
          </p>
          <p>To delete everything stored for your account, ask Henry; it’s removed, unread.</p>
        </Section>

        <Link href="/gym" className="inline-block text-primary-600 underline dark:text-primary-400">
          Back to the gym
        </Link>
      </div>
    </>
  )
}
