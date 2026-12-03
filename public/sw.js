/* SwiftPOS Pro service worker — ultra offline-first shell caching with background refresh.
 * VERSION har build par vite plugin se badalta hai (__SW_VERSION__ →
 * build stamp). Isi badlav se browser naya worker pehchanta hai.
 * NIYAM: naya worker khud laagu NAHI hota — wo "waiting" me rukta hai
 * jab tak dukaan-daar "Abhi update karo" na dabaye (billing ke beech
 * zabardasti reload kabhi nahi). Update sirf program files badalta
 * hai; IndexedDB/localStorage wala dukaan ka data isse kabhi nahi
 * udta — cache sirf app ki files ka hai. */
const VERSION = 'swiftpos-__SW_VERSION__';
const CORE = [
  './',
  './index.html',
  './menu.html',
  './manifest.webmanifest',
  './favicon.png',
  './apple-touch-icon.png',
  './icons/icon-72.png',
  './icons/icon-96.png',
  './icons/icon-128.png',
  './icons/icon-144.png',
  './icons/icon-152.png',
  './icons/icon-192.png',
  './icons/icon-384.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './data/catalog-lite.json',
  './data/catalog-pharmacy.json',
];

self.addEventListener('install', (e) => {
  // skipWaiting JANBOOJH kar nahi bulaya — naya worker waiting me
  // rukega; app use tabhi activate karegi jab user "Abhi update
  // karo" dabayega (neeche 'message' handler dekho).
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(CORE).catch((err) => console.warn('SW precache error:', err))),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting' || e.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // HTML / Navigation requests: Network first with fast fallback to cached index.html
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return r;
        })
        .catch(() => caches.match(req).then((m) => m || caches.match('./index.html') || caches.match('./'))),
    );
    return;
  }

  // Assets (JS, CSS, fonts, images, JSON): Cache first, refresh in background
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req)
        .then((r) => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return r;
        })
        .catch(() => hit);
      return hit || net;
    }),
  );
});
