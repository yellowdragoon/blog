import Link from 'next/link'
import GymShell from '@/components/gym/GymShell'
import { useLibrary } from '@/lib/gym/client'

/** Every exercise in your library, by muscle group. */
export default function ExerciseList() {
  const { library, error } = useLibrary()
  return (
    <GymShell title="Exercises">
      <h1 className="mb-4 text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
        Exercises
      </h1>
      {error && !library && <p className="text-sm text-red-600">{error.message}</p>}
      {!library && !error && <p className="text-gray-500">Loading…</p>}
      {library &&
        [...Object.entries(library.muscles), ['other', 'Other']].map(([m, label]) => {
          const list = library.exercises
            .filter((e) => (library.muscles[e.muscle] ? e.muscle : 'other') === m)
            .sort((a, b) => a.name.localeCompare(b.name))
          if (!list.length) return null
          return (
            <section key={m} className="mb-6">
              <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-400">
                {label}
              </h2>
              <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {list.map((e) => (
                  <li key={e.id}>
                    <Link
                      href={`/gym/exercises/${e.id}`}
                      className="flex items-center gap-2 py-2.5 hover:underline"
                    >
                      {e.name}
                      {e.custom && <span className="text-xs text-gray-400">yours</span>}
                      {library.notes?.[e.id] && (
                        <span className="text-xs" title="Has a note">
                          📝
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      <p className="mt-8 text-sm text-gray-500">
        Coming from FitNotes?{' '}
        <Link href="/gym/import" className="underline">
          Import your history
        </Link>
        .
      </p>
    </GymShell>
  )
}
