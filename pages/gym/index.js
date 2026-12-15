import SignIn from '@/components/SignIn'
import WorkoutDay from '@/components/gym/WorkoutDay'
import { gymPage } from '@/lib/gym/page'
import { useHydrated } from '@/lib/gym/client'
import GymShell from '@/components/gym/GymShell'
import { isDate } from '@/lib/gym/workout.mjs'

export const getServerSideProps = gymPage(({ query }) => ({
  date: isDate(query.date) ? query.date : null,
}))

export default function GymToday({ signIn, date }) {
  const hydrated = useHydrated()
  if (signIn) return <SignIn {...signIn} />
  if (!hydrated) return <GymShell title="Gym" />
  // Keyed by date so moving between days starts each one fresh.
  return <WorkoutDay key={date || 'today'} date={date} />
}
