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
