/* global self */
// Shows "your turn" notifications, and opens the game when one is tapped. It
// does nothing else: no caching, so the app is always the latest one. The
// message comes from packages/pair/src/server/push.ts. Newer iPhones show it without
// asking this file.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const { title, body, tag, navigate } = event.data.json().notification;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      // The same game's last notice is replaced, but this one still makes a sound.
      renotify: true,
      icon: '/icon-192.png',
      data: { navigate },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data.navigate;
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async (pages) => {
      const page = pages[0];
      if (!page) return self.clients.openWindow(url);
      await page.focus();
      return page.navigate(url);
    }),
  );
});
