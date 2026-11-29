// Service worker: mette in cache l'app e le librerie per l'uso senza rete dopo il primo avvio.
const CACHE = 'bikemotion-v6';
const SHELL = ['./', './index.html', './app.css', './app.js', './icon.svg', './manifest.webmanifest', './sessions.js',
  '../js/pose.js', '../js/guide.js', '../js/markers.js', '../js/videoproc.js', '../js/analysis.js',
  '../js/recommendations.js', '../js/report.js', '../js/draw.js', '../js/geometry.js', '../js/reliability.js', '../js/tutorial.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.pathname.endsWith('.mp4')) return; // video: richieste parziali (Range) gestite dal browser, niente cache
  const isLib = /cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|storage\.googleapis\.com|fonts\.(googleapis|gstatic)\.com/.test(url.host);
  if (url.origin === location.origin) {
    // rete prima (aggiornamenti), cache se offline
    e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
  } else if (isLib) {
    // librerie e modello versionati: cache prima
    e.respondWith(caches.match(e.request).then((m) => m || fetch(e.request).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); return r; })));
  }
});
