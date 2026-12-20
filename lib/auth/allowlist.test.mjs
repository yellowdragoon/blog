// Run with: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isAllowedGithubId, parseAllowedIds } from './allowlist.mjs'

const LIST = '62111018, 42'

test('allows ids on the list, as number or string', () => {
  assert.equal(isAllowedGithubId(62111018, LIST), true)
  assert.equal(isAllowedGithubId('42', LIST), true)
})

test('refuses any other GitHub account', () => {
  assert.equal(isAllowedGithubId(1, LIST), false)
  assert.equal(isAllowedGithubId(621110180, LIST), false)
  assert.equal(isAllowedGithubId(6211101, LIST), false)
})

test('refuses usernames and junk, even if they look close', () => {
  assert.equal(isAllowedGithubId('yellowdragoon', LIST), false)
  assert.equal(isAllowedGithubId('62111018 ', LIST), false)
  assert.equal(isAllowedGithubId('62111018,1', LIST), false)
  assert.equal(isAllowedGithubId(null, LIST), false)
  assert.equal(isAllowedGithubId(undefined, LIST), false)
  assert.equal(isAllowedGithubId('', LIST), false)
})

test('fails closed when the allowlist is missing or empty', () => {
  assert.equal(isAllowedGithubId(62111018, undefined), false)
  assert.equal(isAllowedGithubId(62111018, ''), false)
  assert.equal(isAllowedGithubId(62111018, ' , ,'), false)
})

test('ignores malformed entries in the allowlist', () => {
  assert.deepEqual([...parseAllowedIds('abc, 7 ,,8x, 9')], ['7', '9'])
})

import { isOwner, maySignIn, parseAllowedEmails, sectionAllows } from './allowlist.mjs'

const lists = { githubIds: '62111018', gymEmails: ' Friend@Example.com, bad, other@x.io ' }

test('parses the email list, lower-cased, skipping junk', () => {
  assert.deepEqual([...parseAllowedEmails(lists.gymEmails)], ['friend@example.com', 'other@x.io'])
})

test('GitHub ids on the main list open every section', () => {
  const owner = { githubId: '62111018', emails: [] }
  assert.equal(sectionAllows(owner, 'learn', lists), true)
  assert.equal(sectionAllows(owner, 'gym', lists), true)
})

test('an allowed email opens /gym only', () => {
  const friend = { githubId: null, emails: ['friend@example.com'] }
  assert.equal(sectionAllows(friend, 'gym', lists), true)
  assert.equal(sectionAllows(friend, 'learn', lists), false)
  assert.equal(maySignIn(friend, lists), true)
})

test('anyone else is refused, and an empty list allows nobody', () => {
  const stranger = { githubId: '1', emails: ['me@else.com'] }
  assert.equal(maySignIn(stranger, lists), false)
  assert.equal(maySignIn({ emails: ['friend@example.com'] }, {}), false)
  assert.equal(maySignIn(null, lists), false)
})

test('the owner is recognised by GitHub id or by account, and friends are not', () => {
  const ids = { githubIds: '62', gymEmails: 'friend@example.com' }
  assert.equal(isOwner({ githubId: '62', uid: '62' }, ids), true)
  // Signed in with Google, linked to the account first made with GitHub.
  assert.equal(isOwner({ githubId: null, uid: '62' }, ids), true)
  assert.equal(isOwner({ githubId: null, uid: 'u62', emails: ['friend@example.com'] }, ids), false)
  assert.equal(isOwner({ githubId: '7', uid: '7', emails: ['friend@example.com'] }, ids), false)
  assert.equal(isOwner({ githubId: '62', uid: '62' }, { githubIds: '' }), false)
  assert.equal(isOwner(null, ids), false)
})
