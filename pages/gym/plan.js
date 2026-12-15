import SignIn from '@/components/SignIn'
import GymShell from '@/components/gym/GymShell'
import PlanPage from '@/components/gym/PlanPage'
import { useHydrated } from '@/lib/gym/client'
import { gymPage } from '@/lib/gym/page'

export const getServerSideProps = gymPage()

export default function GymPlan({ signIn }) {
  const hydrated = useHydrated()
  if (signIn) return <SignIn {...signIn} />
  if (!hydrated) return <GymShell title="Plan" />
  return <PlanPage />
}
