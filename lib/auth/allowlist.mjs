// Who may open /learn. GitHub sign-in only proves which GitHub account someone has;
// this check is what keeps everyone else out. It matches GitHub's permanent numeric
// account id, never the username (usernames can be renamed and re-registered).

/** Parse a comma-separated list of GitHub numeric ids, e.g. "62111018,123". */
export function parseAllowedIds(raw) {
  return new Set(
    String(raw ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^\d+$/.test(s))
  )
}

/**
 * True only when `githubId` is a numeric id on the allowlist.
 * An empty or missing allowlist allows nobody (fail closed).
 */
export function isAllowedGithubId(githubId, rawAllowlist) {
  if (githubId === null || githubId === undefined || githubId === '') return false
  const id = String(githubId)
  if (!/^\d+$/.test(id)) return false
  return parseAllowedIds(rawAllowlist).has(id)
}

// Who may open /gym besides the accounts above: friends, by email. Only an email the sign-in
// provider has verified counts (Google's verified address, or one of GitHub's verified ones).

/** Parse a comma-separated list of emails, lower-cased. */
export function parseAllowedEmails(raw) {
  return new Set(
    String(raw ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s))
  )
}

/**
 * May this signed-in person open `section` ('learn' or 'gym')?
 * `who` is { githubId, emails } from the session; `lists` is { githubIds, gymEmails }, the raw
 * env values. GitHub ids on the main list open every section; the email list opens /gym only.
 */
export function sectionAllows(who, section, lists) {
  if (isAllowedGithubId(who?.githubId, lists.githubIds)) return true
  if (section !== 'gym') return false
  const allowed = parseAllowedEmails(lists.gymEmails)
  return (who?.emails || []).some((e) => allowed.has(String(e).toLowerCase()))
}

/**
 * Is this the site's owner (an account on the main GitHub list)? Signed in with Google there's no
 * `githubId`, but an account first made with GitHub has that id as its `uid` either way.
 */
export const isOwner = (who, lists) =>
  isAllowedGithubId(who?.githubId, lists.githubIds) || isAllowedGithubId(who?.uid, lists.githubIds)

/** May this person sign in at all? (Allowed into at least one section.) */
export const maySignIn = (who, lists) =>
  sectionAllows(who, 'learn', lists) || sectionAllows(who, 'gym', lists)
