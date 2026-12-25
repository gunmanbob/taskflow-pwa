// TaskFlow PWA service worker (v3).
// Strategy: always revalidate same-origin requests against the network so new
// deploys load immediately; fall back to the cached shell when offline, when the
// answer is an error, and when none has come within three seconds.
// Supabase requests (API, auth, realtime websockets) and any cross-origin or
// non-GET request are left completely untouched.
//
// Bumping CACHE forces this worker to replace the old one, claim open pages,
// and delete the previous cache — which is what clears a stuck old copy.

const CACHE = 'taskflow-shell-v63';
const SHELL = [
  './',
  './index.html',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Leave everything that isn't a same-origin GET alone (incl. all Supabase calls).
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Revalidate with the server every time (download only if changed).
  const answer = fetch(req, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await caches.open(CACHE).then((cache) => cache.put(req, res.clone())).catch(() => {}); // never keep an error page in place of the app
    return res;
  });
  event.waitUntil(answer.catch(() => {})); // one that comes late is still kept for the next time
  event.respondWith((async () => {
    const first = await Promise.race([answer.catch(() => null), new Promise((done) => setTimeout(done, 3000))]);
    if (first && first.ok) return first;
    const kept = await caches.match(req) || (req.mode === 'navigate' && await caches.match('./index.html'));
    return kept || answer;
  })());
});
