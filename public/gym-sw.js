// Shows a notification when a friend trains (/gym/friends). It handles nothing else: no caching, no
// requests. The push arrives empty, because the server doesn't know anyone's name.
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('A friend is training', {
      body: 'Open to see how they’re getting on.',
      icon: '/static/favicons/android-chrome-192x192.png',
      tag: 'gym-friends',
      renotify: true,
    })
  )
})

// Take over /gym pages that are already open, such as the one where notifications were just turned
// on: a worker can only navigate windows it controls.
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

async function openFriends() {
  // Only windows this worker controls. A tap allows one focus or one new window, so focusing a window
  // that then can't be navigated would leave no way to open Friends.
  const windows = await self.clients.matchAll({ type: 'window' })
  const app = windows.find((w) => /^\/gym(\/|$)/.test(new URL(w.url).pathname))
  if (app) {
    try {
      await app.focus()
      return await app.navigate('/gym/friends')
    } catch {
      // The window may have just closed: try opening another.
    }
  }
  return self.clients.openWindow('/gym/friends')
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(openFriends())
})
