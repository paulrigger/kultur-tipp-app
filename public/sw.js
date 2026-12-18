// Kultur service worker: offline app shell, push notifications, home screen badge.
// Bump CACHE on every change to the app shell, otherwise installed apps keep the old version.
const CACHE = 'kultur-v24';
const SHELL = [
  '/', '/index.html', '/app.js', '/app.css', '/manifest.webmanifest',
  '/fonts/space-grotesk-latin-400.woff2', '/fonts/space-grotesk-latin-700.woff2',
  '/vendor/leaflet/leaflet.js', '/vendor/leaflet/leaflet.css', '/icon-192.png', '/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // API data is always fresh from the network (never cached: it holds personal ratings).
  if (url.pathname.startsWith('/api/')) return;
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok && SHELL.includes(url.pathname)) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match('/index.html'))),
  );
});

// Push: show the notification and set the home screen badge to the unread count sent along.
self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { title: 'Kultur', body: e.data?.text() ?? '' }; }
  const work = [
    self.registration.showNotification(data.title || 'Kultur', {
      body: data.body || '',
      tag: data.tag || 'kultur',
      icon: '/icon-192.png',
      data: { url: data.url || '/' },
    }),
  ];
  if (typeof data.badge === 'number' && self.navigator.setAppBadge) {
    work.push(data.badge > 0 ? self.navigator.setAppBadge(data.badge) : self.navigator.clearAppBadge());
  }
  e.waitUntil(Promise.all(work));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = e.notification.data?.url || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const win = list.find((c) => c.url.startsWith(self.location.origin));
      if (win) {
        win.postMessage({ type: 'navigate', url: target });
        return win.focus();
      }
      return self.clients.openWindow(target);
    }),
  );
});
