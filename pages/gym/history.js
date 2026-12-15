import SignIn from '@/components/SignIn'
import WorkoutList from '@/components/gym/WorkoutList'
import { gymPage } from '@/lib/gym/page'
import { useHydrated } from '@/lib/gym/client'
import GymShell from '@/components/gym/GymShell'

export const getServerSideProps = gymPage()

export default function GymHistory({ signIn }) {
  const hydrated = useHydrated()
  if (signIn) return <SignIn {...signIn} />
  if (!hydrated) return <GymShell title="Gym" />
  return <WorkoutList />
}
