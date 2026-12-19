import SignIn from '@/components/SignIn'
import BackupPage from '@/components/gym/BackupPage'
import { gymPage } from '@/lib/gym/page'
import { useHydrated } from '@/lib/gym/client'
import GymShell from '@/components/gym/GymShell'

export const getServerSideProps = gymPage()

export default function GymBackup({ signIn }) {
  const hydrated = useHydrated()
  if (signIn) return <SignIn {...signIn} />
  if (!hydrated) return <GymShell title="Backup" />
  return <BackupPage />
}
