import SignIn from '@/components/SignIn'
import SecurityPage from '@/components/gym/SecurityPage'
import { gymPage } from '@/lib/gym/page'
import { useHydrated } from '@/lib/gym/client'
import GymShell from '@/components/gym/GymShell'

export const getServerSideProps = gymPage()

export default function GymSecurity({ signIn }) {
  const hydrated = useHydrated()
  if (signIn) return <SignIn {...signIn} />
  if (!hydrated) return <GymShell title="Security" />
  return <SecurityPage />
}
