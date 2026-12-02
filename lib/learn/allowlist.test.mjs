// Run with: npm run test:learn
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
