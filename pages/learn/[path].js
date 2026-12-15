import PrivateHead from '@/components/PrivateHead'
import LearnPath from '@/components/learn/LearnPath'
import SignIn from '@/components/SignIn'
import { authConfigured, getPrivateSession } from '@/lib/auth'
import { PATHS } from '@/lib/learn/paths'

// Signed out, the page shows the sign-in screen in place, so the URL stays /learn/<path>.
export async function getServerSideProps({ req, res, params }) {
  res.setHeader('Cache-Control', 'private, no-store')
  const path = PATHS[params.path]
  if (!path) return { notFound: true }
  const session = await getPrivateSession(req, res)
  if (!session) {
    return {
      props: {
        signIn: {
          configured: authConfigured(),
          callbackUrl: `/learn/${params.path}`,
          section: 'learn',
        },
      },
    }
  }
  return { props: { pathId: params.path, path } }
}

export default function LearnPathPage({ signIn, pathId, path }) {
  if (signIn) return <SignIn {...signIn} />
  return (
    <>
      <PrivateHead title={`${path.title} · Learn`} />
      <LearnPath pathId={pathId} path={path} />
    </>
  )
}
