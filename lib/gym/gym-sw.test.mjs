import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../../public/gym-sw.js', import.meta.url), 'utf8')

// Runs the worker with one open window. Like a browser, a tap allows one focus or new window, and
// only a controlled window can be navigated.
function start({ path, controlled }) {
  const handlers = {}
  const opened = []
  let actions = 1
  const act = () => {
    if (actions-- < 1) throw new Error('Not allowed to focus or open a window')
  }
  const page = {
    url: `https://example.com${path}`,
    focus: async () => act(),
    navigate: async (to) => {
      if (!controlled) throw new TypeError('This worker does not control the window')
      page.url = `https://example.com${to}`
    },
  }
  const clients = {
    claim: async () => {
      controlled = true
    },
    matchAll: async ({ includeUncontrolled } = {}) =>
      controlled || includeUncontrolled ? [page] : [],
    openWindow: async (to) => {
      act()
      opened.push(to)
    },
  }
  const self = { clients, addEventListener: (type, handler) => (handlers[type] = handler) }
  runInNewContext(source, { self, URL })
  const fire = async (type) => {
    let work
    handlers[type]?.({ notification: { close() {} }, waitUntil: (promise) => (work = promise) })
    await work
  }
  return { fire, opened, page }
}

test('a tap moves the page where notifications were just turned on', async () => {
  const { fire, opened, page } = start({ path: '/gym', controlled: false })
  await fire('activate')
  await fire('notificationclick')
  assert.equal(page.url, 'https://example.com/gym/friends')
  assert.deepEqual(opened, [])
})

test('a tap opens a new window when the open one can’t be moved', async () => {
  const { fire, opened } = start({ path: '/gym', controlled: false })
  await fire('notificationclick')
  assert.deepEqual(opened, ['/gym/friends'])
})
