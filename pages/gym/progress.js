import SignIn from '@/components/SignIn'
import GymShell from '@/components/gym/GymShell'
import ProgressPage from '@/components/gym/ProgressPage'
import { useHydrated } from '@/lib/gym/client'
import { gymPage } from '@/lib/gym/page'

export const getServerSideProps = gymPage()

export default function GymProgress({ signIn }) {
  const hydrated = useHydrated()
  if (signIn) return <SignIn {...signIn} />
  if (!hydrated) return <GymShell title="Progress" />
  return <ProgressPage />
}
