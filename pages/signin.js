import SignIn from '@/components/SignIn'
import { getPrivateSession, signInProviders } from '@/lib/auth'
import { sectionFor } from '@/lib/auth/sections'

// NextAuth sends failed sign-ins here with ?error=…; everything else goes back to the private
// page it came from, which shows its own sign-in screen.
const DEFAULT_PATH = '/learn/rust'

// Only allow redirects back into a private section of this site, never to another site.
const safeCallback = (url) =>
  typeof url === 'string' && !url.startsWith('//') && sectionFor(url) ? url : DEFAULT_PATH

export async function getServerSideProps({ req, res, query }) {
  res.setHeader('Cache-Control', 'private, no-store')
  const callbackUrl = safeCallback(query.callbackUrl)
  if (!query.error || (await getPrivateSession(req, res, sectionFor(callbackUrl)))) {
    return { redirect: { destination: callbackUrl, permanent: false } }
  }
  return {
    props: {
      providers: signInProviders(),
      callbackUrl,
      section: sectionFor(callbackUrl),
      error: String(query.error),
    },
  }
}

export default SignIn
