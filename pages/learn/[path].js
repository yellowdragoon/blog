import LearnHead from '@/components/learn/LearnHead'
import LearnPath from '@/components/learn/LearnPath'
import { getLearnSession } from '@/lib/learn/auth'
import { PATHS } from '@/lib/learn/paths'

export async function getServerSideProps({ req, res, params, resolvedUrl }) {
  res.setHeader('Cache-Control', 'private, no-store')
  const path = PATHS[params.path]
  if (!path) return { notFound: true }
  const session = await getLearnSession(req, res)
  if (!session) {
    return {
      redirect: {
        destination: `/learn/signin?callbackUrl=${encodeURIComponent(resolvedUrl)}`,
        permanent: false,
      },
    }
  }
  return { props: { pathId: params.path, path } }
}

export default function LearnPathPage({ pathId, path }) {
  return (
    <>
      <LearnHead title={`${path.title} · Learn`} />
      <LearnPath pathId={pathId} path={path} />
    </>
  )
}
