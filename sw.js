// Mel OS service worker: offline app shell. Data is never cached here (Supabase calls go to network).
const VERSION = 'melos-v10';
const SHELL = ['./', 'index.html', 'config.js', 'css/tokens.css', 'css/app.css', 'css/a.css', 'css/b.css', 'css/c.css', 'css/d.css', 'css/calendar.css', 'css/e.css', 'css/f.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // never touch API / CDN traffic
  // network-first for app files so updates show up; fall back to cache offline
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
