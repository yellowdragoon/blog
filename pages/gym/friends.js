import SignIn from '@/components/SignIn'
import FriendsPage from '@/components/gym/FriendsPage'
import { gymPage } from '@/lib/gym/page'
import { useHydrated } from '@/lib/gym/client'
import GymShell from '@/components/gym/GymShell'

// ?add=<id> is an invite link: the id of whoever sent it.
export const getServerSideProps = gymPage(({ query }) => ({
  add: typeof query.add === 'string' ? query.add : null,
}))

export default function GymFriends({ signIn, add }) {
  const hydrated = useHydrated()
  if (signIn) return <SignIn {...signIn} />
  if (!hydrated) return <GymShell title="Friends" />
  return <FriendsPage add={add} />
}
