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

async function openFriends() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const app = windows.find((w) => /^\/gym(\/|$)/.test(new URL(w.url).pathname))
  if (app) {
    try {
      await app.focus()
      return await app.navigate('/gym/friends')
    } catch {
      // A window from before this worker started can't be moved: open another.
    }
  }
  return self.clients.openWindow('/gym/friends')
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(openFriends())
})
