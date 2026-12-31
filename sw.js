const CACHE = 'pwa-cam-v11';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './filters.js',
  './shaders.js',
  './shaders/bw.js',
  './shaders/nothing.js',
  './shaders/iphone.js',
  './shaders/retro.js',
  './shaders/dither.js',
  './shaders/film.js',
  './shaders/digicam.js',
  './shaders/optical.js',
  './shaders/weird.js',
  './gallery.js',
  './rails.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
