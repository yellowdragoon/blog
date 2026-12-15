import GitHubProvider from 'next-auth/providers/github'
import { getServerSession } from 'next-auth/next'
import { isAllowedGithubId } from './allowlist.mjs'

// ALLOWED_GITHUB_IDS covers every private section (/learn, /gym). LEARN_ALLOWED_GITHUB_IDS is
// its earlier name, still read so existing deployments keep working.
const allowlist = () => process.env.ALLOWED_GITHUB_IDS || process.env.LEARN_ALLOWED_GITHUB_IDS

export const authOptions = {
  providers: [
    GitHubProvider({
      clientId: process.env.GITHUB_ID,
      clientSecret: process.env.GITHUB_SECRET,
      // Only the public profile is needed to learn the account id.
      authorization: { params: { scope: 'read:user' } },
    }),
  ],
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: 'jwt', maxAge: 90 * 24 * 60 * 60 },
  pages: { signIn: '/signin', error: '/signin' },
  callbacks: {
    // Refuse every GitHub account not on the allowlist. No account is created.
    async signIn({ account, profile }) {
      if (account?.provider !== 'github') return false
      return isAllowedGithubId(profile?.id, allowlist())
    },
    async jwt({ token, account, profile }) {
      if (account?.provider === 'github' && profile?.id != null) token.githubId = String(profile.id)
      return token
    },
    async session({ session, token }) {
      session.githubId = token.githubId ?? null
      return session
    },
  },
}

/**
 * The signed-in, allowed session for this request, or null.
 * Checks the allowlist again on every request, so removing an id from
 * ALLOWED_GITHUB_IDS locks that account out without waiting for its cookie to expire.
 */
export async function getPrivateSession(req, res) {
  if (!process.env.NEXTAUTH_SECRET) return null
  const session = await getServerSession(req, res, authOptions)
  if (!session || !isAllowedGithubId(session.githubId, allowlist())) return null
  return session
}

export const authConfigured = () =>
  Boolean(process.env.GITHUB_ID && process.env.GITHUB_SECRET && process.env.NEXTAUTH_SECRET)
