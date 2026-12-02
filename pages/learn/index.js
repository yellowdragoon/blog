// Only one path for now: send /learn straight to it. The path page handles sign-in.
export async function getServerSideProps() {
  return { redirect: { destination: '/learn/rust', permanent: false } }
}

export default function LearnIndex() {
  return null
}
