// One private id per person, whichever way they sign in. Data is stored under this id, never
// under a provider's id, so Google and GitHub reach the same account. Keys in Redis:
//   user:login:<provider>:<account id>   → uid   (github:62111018, google:1098…)
//   user:email:<verified email>          → uid   (links a second provider by the same email)
// Accounts made before this existed keep their GitHub id as their uid, so no data moves.
import { randomBytes } from 'node:crypto'

const loginKey = (provider, id) => `user:login:${provider}:${id}`
const emailKey = (email) => `user:email:${String(email).toLowerCase()}`

export const newUid = () => `u${randomBytes(12).toString('hex')}`

/**
 * The uid for a sign-in: by this login if seen before, else by a verified email already linked
 * to someone, else a new one (a GitHub login's first uid is its GitHub id). Records the login and
 * emails so later sign-ins find it. `command` runs one Redis command.
 */
export async function resolveUid({ provider, id, emails = [] }, command) {
  if (!provider || !id) throw new RangeError('No account id from the sign-in provider.')
  const login = loginKey(provider, id)
  let uid = await command(['GET', login])
  if (!uid) {
    for (const email of emails) {
      uid = await command(['GET', emailKey(email)])
      if (uid) break
    }
  }
  if (!uid) uid = provider === 'github' ? String(id) : newUid()
  // NX: never repoint a login or an email that already belongs to someone.
  await command(['SET', login, uid, 'NX'])
  for (const email of emails) await command(['SET', emailKey(email), uid, 'NX'])
  return (await command(['GET', login])) || uid
}
