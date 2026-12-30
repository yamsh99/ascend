// Offline support. Each release is one complete saved copy, so old and new files never mix.
// CACHE is a fingerprint of the files below: run `npm run stamp` after changing any of them.
// A changed fingerprint is what makes installed apps download the new release.
const CACHE = 'ascend-6ce0e0195867';
const FILES = [
  './', 'style.css', 'manifest.webmanifest',
  'js/app.js', 'js/logic.js', 'js/store.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => e.waitUntil(activate()));

async function activate() {
  // Other apps can share this address, so only remove our own old caches.
  const old = (await caches.keys()).filter((k) => k.startsWith('ascend-') && k !== CACHE);
  await Promise.all(old.map((k) => caches.delete(k)));
  await self.clients.claim();
  // The first release cannot reload itself. Not awaited: the reload waits for this function to end.
  if (old.includes('ascend-v1')) {
    for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
  }
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(respond(e.request));
});

async function respond(request) {
  const cache = await caches.open(CACHE);
  const key = request.mode === 'navigate' ? './' : request;
  return (await cache.match(key, { ignoreSearch: true })) ?? fetch(request);
}
