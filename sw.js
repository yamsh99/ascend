// Offline support. Uses the network first so updates arrive on their own,
// and falls back to the saved copy when offline or when the network is slow.
const CACHE = 'ascend-v1';
const FILES = [
  './', 'style.css', 'manifest.webmanifest',
  'js/app.js', 'js/logic.js', 'js/store.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  // Other apps can share this address, so only remove our own old caches.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ascend-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(respond(e));
});

async function respond(e) {
  const cache = await caches.open(CACHE);
  const network = fetch(e.request, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await cache.put(e.request, res.clone());
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  const saved = await cache.match(e.request, { ignoreSearch: true });
  if (!saved) return network;
  const timeout = new Promise((resolve) => { setTimeout(resolve, 2500, saved); });
  return Promise.race([network.catch(() => saved), timeout]);
}
