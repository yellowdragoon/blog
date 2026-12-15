import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sectionFor } from './sections.js'

test('recognises each private section', () => {
  assert.equal(sectionFor('/learn/rust'), 'learn')
  assert.equal(sectionFor('/gym'), 'gym')
  assert.equal(sectionFor('/gym/exercise/bench'), 'gym')
  assert.equal(sectionFor('/gym?date=2026-12-15'), 'gym')
})

test('refuses other pages and other sites', () => {
  for (const url of [
    '/',
    '/learn',
    '/learn/',
    '/gymnastics',
    '//evil.com/gym',
    'https://evil.com/gym',
    null,
  ]) {
    assert.equal(sectionFor(url), null, String(url))
  }
})
