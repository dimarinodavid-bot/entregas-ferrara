// Service worker: deja la app abrible sin conexión (los datos necesitan red).
// Sube el número de versión al publicar cambios para forzar la actualización.
const CACHE = 'entregas-v3.6';
const PROPIOS = [
  './', './index.html', './app.js', './equipos.js', './actividad.js', './consumibles.js', './styles.css', './config.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png',
];
const CDN = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js',
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // cache: 'reload' = descargar del servidor, no de la caché del navegador (GitHub Pages la guarda 10 min)
      .then((c) => c.addAll([...PROPIOS.map((u) => new Request(u, { cache: 'reload' })), ...CDN]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('supabase.co')) return; // datos: siempre en red

  if (url.origin === location.origin) {
    // Archivos propios: siempre se comprueban con el servidor (no-cache), y si no hay red, la copia guardada
    e.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
    );
  } else {
    // Librerías de CDN (versión fija): caché primero
    e.respondWith(caches.match(req).then((r) => r || fetch(req)));
  }
});
