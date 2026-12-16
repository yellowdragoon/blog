import { getSectionSession, signInProviders } from '@/lib/auth'

/**
 * getServerSideProps for a /gym page. Signed out, the page gets `signIn` props and shows the
 * sign-in screen in place, so the URL stays as it is. `props(ctx)` adds the page's own props;
 * it may return { notFound: true }.
 */
export function gymPage(props = () => ({})) {
  return async function getServerSideProps(ctx) {
    ctx.res.setHeader('Cache-Control', 'private, no-store')
    const { session, denied } = await getSectionSession(ctx.req, ctx.res, 'gym')
    if (!session) {
      return {
        props: {
          signIn: {
            providers: signInProviders(),
            callbackUrl: ctx.resolvedUrl,
            section: 'gym',
            error: denied ? 'AccessDenied' : null,
          },
        },
      }
    }
    const own = await props(ctx)
    // `me` is your internal id: the browser keeps your data in a store of its own per person.
    return own?.notFound ? own : { props: { ...(own || {}), me: session.uid } }
  }
}
