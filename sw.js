/* GIS SIEN 111 — service worker: app y mapas disponibles sin conexión.
   Al cambiar cualquier archivo de la app, sube VERSION para que los móviles se actualicen. */
const VERSION = 'gis-app-v3.3.0';
const TILE_CACHE = 'gis-tiles';
const SHELL = ['./', './index.html', './app.js', './herramientas.js', './config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const CDN = [
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/leaflet@1.9.4/dist/images/layers.png',
  'https://unpkg.com/leaflet@1.9.4/dist/images/layers-2x.png',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  'https://unpkg.com/@geoman-io/leaflet-geoman-free@2/dist/leaflet-geoman.css',
  'https://unpkg.com/@geoman-io/leaflet-geoman-free@2/dist/leaflet-geoman.js',
  'https://unpkg.com/jszip@3.10.1/dist/jszip.min.js'
];
// PNG transparente de 1x1 para teselas que no están descargadas
const VACIA = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), c => c.charCodeAt(0));

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
    await Promise.all(CDN.map(async u => {
      try { const r = await fetch(u, { mode: 'cors' }); if (r.ok) await c.put(u, r); } catch (err) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== TILE_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

function esTesela(url) {
  return (url.hostname === 'www.ign.es' && url.pathname.startsWith('/wmts/')) || url.hostname.endsWith('tile.opentopomap.org');
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                       // las llamadas a la API (POST) van directas a la red
  const url = new URL(req.url);
  if (/script\.google(usercontent)?\.com$/.test(url.hostname)) return;

  if (esTesela(url)) {                                   // mapas: primero el móvil, si no la red (y se guardan)
    e.respondWith((async () => {
      const cache = await caches.open(TILE_CACHE);
      const hit = await cache.match(req.url);
      if (hit) return hit;
      try {
        const r = await fetch(req.url, { mode: 'cors' });
        if (r.ok) cache.put(req.url, r.clone()).catch(() => {});
        return r;
      } catch (err) {
        try { return await fetch(req); } catch (err2) {
          return new Response(VACIA, { headers: { 'Content-Type': 'image/png' } });
        }
      }
    })());
    return;
  }

  if (req.mode === 'navigate') {                         // abrir la app: red si hay, si no la copia guardada
    e.respondWith((async () => {
      try {
        const r = await fetch(req, { cache: 'no-cache' });
        const c = await caches.open(VERSION); c.put('./index.html', r.clone()).catch(() => {});
        return r;
      } catch (err) {
        return (await caches.match('./index.html', { ignoreSearch: true })) || (await caches.match('./', { ignoreSearch: true }));
      }
    })());
    return;
  }

  // Archivos propios de la app: primero la red (así nunca se mezclan versiones); sin red, la copia guardada
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      try {
        const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 5000);
        const r = await fetch(req, { cache: 'no-cache', signal: ctrl.signal });
        clearTimeout(t);
        if (r.ok) c.put(req, r.clone()).catch(() => {});
        return r;
      } catch (err) {
        return (await c.match(req, { ignoreSearch: true })) || new Response('', { status: 504 });
      }
    })());
    return;
  }

  // Librerías externas: copia guardada al momento y actualización en segundo plano
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    const hit = await c.match(req, { ignoreSearch: url.origin === self.location.origin });
    const red = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()).catch(() => {}); return r; }).catch(() => null);
    if (hit) { e.waitUntil(red); return hit; }
    return (await red) || new Response('', { status: 504 });
  })());
});
