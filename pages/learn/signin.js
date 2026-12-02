import SignIn from '@/components/learn/SignIn'
import { authConfigured, getLearnSession } from '@/lib/learn/auth'

// NextAuth sends failed sign-ins here with ?error=…; everything else goes back to the path,
// which shows its own sign-in screen.
const DEFAULT_PATH = '/learn/rust'

// Only allow redirects back into /learn, never to another site.
const safeCallback = (url) =>
  typeof url === 'string' && url.startsWith('/learn/') && !url.startsWith('//') ? url : DEFAULT_PATH

export async function getServerSideProps({ req, res, query }) {
  res.setHeader('Cache-Control', 'private, no-store')
  const callbackUrl = safeCallback(query.callbackUrl)
  if (!query.error || (await getLearnSession(req, res))) {
    return { redirect: { destination: callbackUrl, permanent: false } }
  }
  return {
    props: { configured: authConfigured(), callbackUrl, error: String(query.error) },
  }
}

export default SignIn
