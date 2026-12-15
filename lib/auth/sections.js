// The private sections of the site. Each one sits behind GitHub sign-in and the allowlist.
export const SECTIONS = {
  learn: { pattern: /^\/learn\/[^/]/, title: 'Learning paths', label: 'Learn' },
  gym: { pattern: /^\/gym(?:[/?#]|$)/, title: 'Training', label: 'Gym' },
}

/** The section a same-site path belongs to ('learn', 'gym'), or null. */
export function sectionFor(url) {
  if (typeof url !== 'string' || url.startsWith('//')) return null
  const hit = Object.entries(SECTIONS).find(([, s]) => s.pattern.test(url))
  return hit ? hit[0] : null
}
