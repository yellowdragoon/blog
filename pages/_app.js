import '@/css/tailwind.css'
import '@/css/prism.css'
import '@/css/extra.css'
import 'katex/dist/katex.css'
import '@fontsource/inter/variable-full.css'
import { ThemeProvider } from 'next-themes'
import Head from 'next/head'
import Router, { useRouter } from 'next/router'
import NProgress from 'nprogress'
import siteMetadata from '@/data/siteMetadata'
import { Analytics } from '@vercel/analytics/next'
import LayoutWrapper from '@/components/LayoutWrapper'
import ScrollProgressBar from '@/components/ScrollProgressBar'
import ScrollTop from '@/components/ScrollTop'
import { openGymVault } from '@/lib/gym/client'

NProgress.configure({ showSpinner: false })

Router.events.on('routeChangeStart', () => NProgress.start())

Router.events.on('routeChangeComplete', () => NProgress.done())

Router.events.on('routeChangeError', () => NProgress.done())

const defaultTheme = {
  colors: {
    primary: '#71717a',
    secondary: '#ff00c3',
    text: '#fff',
    highlight: '#ff00c3',
    icon: '#fff',
    background: 'transparent',
  },
  fonts: {
    body: 'inherit',
  },
}

// Installed sections run like apps: no blog header, footer or scroll extras around them.
const isApp = (pathname) => pathname === '/gym' || pathname.startsWith('/gym/')

export default function App({ Component, pageProps }) {
  const { pathname } = useRouter()
  const app = isApp(pathname)
  // Signed in to /gym: open your data on this device before the page reads it.
  if (app && pageProps.me && typeof window !== 'undefined') openGymVault(pageProps.me)
  return (
    <ThemeProvider attribute="class" defaultTheme={siteMetadata.theme}>
      <Head>
        <meta
          content={`width=device-width, initial-scale=1${app ? ', viewport-fit=cover' : ''}`}
          name="viewport"
        />
      </Head>
      <Analytics />
      {app ? (
        <div className="app-shell min-h-screen px-4 sm:px-6">
          <Component {...pageProps} />
        </div>
      ) : (
        <>
          <ScrollProgressBar color="#DE1D8D" />
          <ScrollTop />
          <LayoutWrapper>
            <Component {...pageProps} />
          </LayoutWrapper>
        </>
      )}
    </ThemeProvider>
  )
}
