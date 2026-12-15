import SignIn from '@/components/SignIn'
import ExerciseList from '@/components/gym/ExerciseList'
import { gymPage } from '@/lib/gym/page'
import { useHydrated } from '@/lib/gym/client'
import GymShell from '@/components/gym/GymShell'

export const getServerSideProps = gymPage()

export default function GymExercises({ signIn }) {
  const hydrated = useHydrated()
  if (signIn) return <SignIn {...signIn} />
  if (!hydrated) return <GymShell title="Gym" />
  return <ExerciseList />
}
