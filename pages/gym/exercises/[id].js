import SignIn from '@/components/SignIn'
import ExerciseHistory from '@/components/gym/ExerciseHistory'
import { gymPage } from '@/lib/gym/page'
import { useHydrated } from '@/lib/gym/client'
import GymShell from '@/components/gym/GymShell'
import { isExerciseId } from '@/lib/gym/workout.mjs'

export const getServerSideProps = gymPage(({ params }) =>
  isExerciseId(params.id) ? { id: params.id } : { notFound: true }
)

export default function GymExercise({ signIn, id }) {
  const hydrated = useHydrated()
  if (signIn) return <SignIn {...signIn} />
  if (!hydrated) return <GymShell title="Gym" />
  return <ExerciseHistory key={id} id={id} />
}
