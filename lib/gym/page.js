import { authConfigured, getPrivateSession } from '@/lib/auth'

/**
 * getServerSideProps for a /gym page. Signed out, the page gets `signIn` props and shows the
 * sign-in screen in place, so the URL stays as it is. `props(ctx)` adds the page's own props;
 * it may return { notFound: true }.
 */
export function gymPage(props = () => ({})) {
  return async function getServerSideProps(ctx) {
    ctx.res.setHeader('Cache-Control', 'private, no-store')
    if (!(await getPrivateSession(ctx.req, ctx.res))) {
      return {
        props: {
          signIn: { configured: authConfigured(), callbackUrl: ctx.resolvedUrl, section: 'gym' },
        },
      }
    }
    const own = await props(ctx)
    return own?.notFound ? own : { props: own || {} }
  }
}
