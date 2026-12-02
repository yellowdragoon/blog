import GitHubProvider from 'next-auth/providers/github'
import { getServerSession } from 'next-auth/next'
import { isAllowedGithubId } from './allowlist.mjs'

const allowlist = () => process.env.LEARN_ALLOWED_GITHUB_IDS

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
  pages: { signIn: '/learn/signin', error: '/learn/signin' },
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
 * LEARN_ALLOWED_GITHUB_IDS locks that account out without waiting for its cookie to expire.
 */
export async function getLearnSession(req, res) {
  if (!process.env.NEXTAUTH_SECRET) return null
  const session = await getServerSession(req, res, authOptions)
  if (!session || !isAllowedGithubId(session.githubId, allowlist())) return null
  return session
}

export const authConfigured = () =>
  Boolean(process.env.GITHUB_ID && process.env.GITHUB_SECRET && process.env.NEXTAUTH_SECRET)
