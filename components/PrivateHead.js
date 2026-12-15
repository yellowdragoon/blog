import Head from 'next/head'

// Private pages: keep them out of search engines. (_document links each section's manifest.)
export default function PrivateHead({ title }) {
  return (
    <Head>
      <title>{title}</title>
      <meta name="robots" content="noindex, nofollow" />
    </Head>
  )
}
