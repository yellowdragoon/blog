import GitHubProvider from 'next-auth/providers/github'
import GoogleProvider from 'next-auth/providers/google'
import { getServerSession } from 'next-auth/next'
import { command, storeConfigured } from '@/lib/redis'
import { isOwner, maySignIn, sectionAllows } from './allowlist.mjs'
import { resolveUid } from './users.mjs'

// Who gets in:
//   ALLOWED_GITHUB_IDS  GitHub numeric ids that open every private section (/learn, /gym).
//                       LEARN_ALLOWED_GITHUB_IDS is its earlier name, still read.
//   GYM_ALLOWED_EMAILS  verified emails (Google or GitHub) that open /gym only.
const lists = () => ({
  githubIds: process.env.ALLOWED_GITHUB_IDS || process.env.LEARN_ALLOWED_GITHUB_IDS,
  gymEmails: process.env.GYM_ALLOWED_EMAILS,
})

const googleConfigured = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)

/** GitHub's verified emails for this sign-in (needs the user:email scope). */
async function githubVerifiedEmails(accessToken) {
  if (!accessToken) return []
  try {
    const res = await fetch('https://api.github.com/user/emails', {
      headers: { Authorization: `Bearer ${accessToken}`, 'User-Agent': 'henryli.dev' },
    })
    if (!res.ok) return []
    const emails = await res.json()
    return emails.filter((e) => e.verified && e.email).map((e) => e.email.toLowerCase())
  } catch {
    return []
  }
}

/** Who this sign-in is: { provider, id, githubId, emails } with verified emails only. */
async function identify(account, profile) {
  if (account?.provider === 'github' && profile?.id != null) {
    return {
      provider: 'github',
      id: String(profile.id),
      githubId: String(profile.id),
      emails: await githubVerifiedEmails(account.access_token),
    }
  }
  if (account?.provider === 'google' && profile?.sub) {
    const verified = profile.email_verified === true || profile.email_verified === 'true'
    return {
      provider: 'google',
      id: String(profile.sub),
      githubId: null,
      emails: verified && profile.email ? [profile.email.toLowerCase()] : [],
    }
  }
  return null
}

export const authOptions = {
  providers: [
    GitHubProvider({
      clientId: process.env.GITHUB_ID,
      clientSecret: process.env.GITHUB_SECRET,
      // The public profile for the account id, and its email addresses to check verified ones.
      authorization: { params: { scope: 'read:user user:email' } },
    }),
    ...(googleConfigured()
      ? [
          GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          }),
        ]
      : []),
  ],
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: 'jwt', maxAge: 90 * 24 * 60 * 60 },
  pages: { signIn: '/signin', error: '/signin' },
  callbacks: {
    // Refuse anyone on neither list. Nothing is stored for them.
    async signIn({ account, profile }) {
      const who = await identify(account, profile)
      return Boolean(who) && maySignIn(who, lists())
    },
    async jwt({ token, account, profile }) {
      if (account) {
        const who = await identify(account, profile)
        token.githubId = who?.githubId ?? null
        token.emails = who?.emails ?? []
        token.uid = storeConfigured()
          ? await resolveUid(who, command)
          : who?.githubId || `${who?.provider}-${who?.id}`
      }
      return token
    },
    async session({ session, token }) {
      session.githubId = token.githubId ?? null
      session.emails = token.emails ?? []
      // Sessions from before internal ids used the GitHub id, which is still that account's uid.
      session.uid = token.uid ?? token.githubId ?? null
      return session
    },
  },
}

/**
 * The signed-in session for this request if it may open `section` ('learn' or 'gym'), or null.
 * Checks the lists on every request, so removing someone locks them out at once.
 * `denied` is true when someone is signed in but this section isn't theirs.
 */
export async function getSectionSession(req, res, section) {
  if (!process.env.NEXTAUTH_SECRET) return { session: null, denied: false }
  const session = await getServerSession(req, res, authOptions)
  if (!session) return { session: null, denied: false }
  if (!session.uid || !sectionAllows(session, section, lists()))
    return { session: null, denied: true }
  return { session, denied: false }
}

/** As getSectionSession, for pages only the site's owner may open. */
export async function getOwnerSession(req, res) {
  const { session, denied } = await getSectionSession(req, res, 'gym')
  if (session && !isOwner(session, lists())) return { session: null, denied: true }
  return { session, denied }
}

export async function getPrivateSession(req, res, section) {
  return (await getSectionSession(req, res, section)).session
}

/** Which sign-in buttons to show; none when sign-in isn't set up. */
export function signInProviders() {
  if (!process.env.NEXTAUTH_SECRET) return []
  return [
    ...(process.env.GITHUB_ID && process.env.GITHUB_SECRET ? ['github'] : []),
    ...(googleConfigured() ? ['google'] : []),
  ]
}

export const authConfigured = () => signInProviders().length > 0
