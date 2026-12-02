import Head from 'next/head'

// Private pages: keep them out of search engines. (_document links the /learn manifest.)
export default function LearnHead({ title }) {
  return (
    <Head>
      <title>{title}</title>
      <meta name="robots" content="noindex, nofollow" />
    </Head>
  )
}
