/* GIS SIEN 111 — service worker: app y mapas disponibles sin conexión.
   Al cambiar cualquier archivo de la app, sube VERSION para que los móviles se actualicen. */
const VERSION = 'gis-app-v3.7.0';
const TILE_CACHE = 'gis-tiles';
const SHELL = ['./', './index.html', './app.js', './herramientas.js', './relieve.js', './reja.js', './config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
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
// Tiempos máximos de espera a la red. Con cobertura mala es mejor tirar de lo guardado que dejar la app colgada.
const ESPERA_APP = 3500, ESPERA_TESELA = 9000;
// PNG transparente de 1x1 para teselas que no están descargadas (marcado para no guardarlo nunca como bueno)
const VACIA = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), c => c.charCodeAt(0));
const vacia = () => new Response(VACIA, { headers: { 'Content-Type': 'image/png', 'X-Gis-Vacia': '1' } });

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
  return (url.hostname === 'www.ign.es' && url.pathname.startsWith('/wmts/')) || url.hostname.endsWith('tile.opentopomap.org') ||
    (url.hostname === 's3.amazonaws.com' && url.pathname.startsWith('/elevation-tiles-prod/'));
}
// fetch con tiempo límite (aborta la petición si la red no responde)
async function conEspera(req, ms, opciones) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(req, Object.assign({}, opciones, { signal: ctrl.signal })); }
  finally { clearTimeout(t); }
}
// ¿Es una tesela vacía (marcada, o de 1x1 guardada por versiones antiguas)?
async function esVacia(r) {
  if (!r) return true;
  if (r.headers.get('X-Gis-Vacia')) return true;
  const n = +r.headers.get('Content-Length');
  if (n > 150) return false;
  try { return (await r.clone().blob()).size < 120; } catch (err) { return false; }
}

/* Sin la tesela de este zoom, se amplía la de un zoom menor ya guardada (hasta 6 niveles): se ve menos nítido
   pero no queda en blanco. No se hace con la elevación (sus colores codifican números y no se pueden mezclar). */
function zxy(url) {
  const h = url.href;
  if (url.hostname === 'www.ign.es') {
    const z = +(h.match(/tilematrix=(\d+)/i) || [])[1], y = +(h.match(/tilerow=(\d+)/i) || [])[1], x = +(h.match(/tilecol=(\d+)/i) || [])[1];
    if (!(z >= 0 && x >= 0 && y >= 0)) return null;
    return { z, x, y, png: /image\/png|image%2Fpng/i.test(h),
      url: (z2, x2, y2) => [h.replace(/tilematrix=\d+/i, 'tilematrix=' + z2).replace(/tilerow=\d+/i, 'tilerow=' + y2).replace(/tilecol=\d+/i, 'tilecol=' + x2)] };
  }
  const m = url.hostname.endsWith('tile.opentopomap.org') && url.pathname.match(/^\/(\d+)\/(\d+)\/(\d+)\.png$/);
  if (m) return { z: +m[1], x: +m[2], y: +m[3], png: true, url: (z2, x2, y2) => ['a', 'b', 'c'].map(s => `https://${s}.tile.opentopomap.org/${z2}/${x2}/${y2}.png`) };
  return null;
}
async function ampliar(cache, url) {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null;
  const t = zxy(url); if (!t) return null;
  for (let d = 1; d <= 6 && t.z - d >= 0; d++) {
    const xp = t.x >> d, yp = t.y >> d;
    for (const u of t.url(t.z - d, xp, yp)) {
      const hit = await cache.match(u);
      if (!hit || await esVacia(hit)) continue;
      try {
        const bmp = await createImageBitmap(await hit.blob());
        const lado = bmp.width / (1 << d), sx = (t.x - (xp << d)) * lado, sy = (t.y - (yp << d)) * lado;
        const cv = new OffscreenCanvas(256, 256), ctx = cv.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(bmp, sx, sy, lado, lado, 0, 0, 256, 256);
        const blob = await cv.convertToBlob(t.png ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.85 });
        return new Response(blob, { headers: { 'Content-Type': blob.type, 'X-Gis-Ampliada': '1' } });
      } catch (err) { return null; }
    }
  }
  return null;
}

// Si al abrir la app no hay red, durante un rato se sirve todo lo guardado (así nunca se mezclan versiones)
let soloCacheHasta = 0;

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return; // las llamadas a la API (POST) van directas a la red
  const url = new URL(req.url);
  if (/script\.google(usercontent)?\.com$/.test(url.hostname)) return;

  if (esTesela(url)) { // mapas y elevación: primero el móvil; si no, la red (y se guardan); sin red, ampliación
    e.respondWith((async () => {
      const cache = await caches.open(TILE_CACHE);
      const hit = await cache.match(req.url);
      if (hit && !(await esVacia(hit))) return hit;
      try {
        const r = await conEspera(req.url, ESPERA_TESELA, { mode: 'cors' });
        if (r.ok) { cache.put(req.url, r.clone()).catch(() => {}); return r; }
      } catch (err) {
        if (err && err.name !== 'AbortError' && navigator.onLine !== false) {   // servidor sin CORS: se pide tal cual (no se guarda)
          try { return await conEspera(req, ESPERA_TESELA); } catch (err2) {}
        }
      }
      return (await ampliar(cache, url)) || vacia();
    })());
    return;
  }

  if (req.mode === 'navigate') { // abrir la app: red si responde pronto; si no, la copia guardada
    e.respondWith((async () => {
      try {
        const r = await conEspera(req, ESPERA_APP, { cache: 'no-cache' });
        if (r && r.ok) { const c = await caches.open(VERSION); c.put('./index.html', r.clone()).catch(() => {}); soloCacheHasta = 0; return r; }
      } catch (err) {}
      soloCacheHasta = Date.now() + 60000;
      return (await caches.match('./index.html', { ignoreSearch: true })) || (await caches.match('./', { ignoreSearch: true })) || fetch(req);
    })());
    return;
  }

  // Archivos propios de la app: primero la red (así nunca se mezclan versiones); sin red o muy lenta, la copia guardada
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      if (Date.now() < soloCacheHasta) { const hit = await c.match(req, { ignoreSearch: true }); if (hit) return hit; }
      try {
        const r = await conEspera(req, ESPERA_APP, { cache: 'no-cache' });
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
    const hit = await c.match(req);
    const red = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()).catch(() => {}); return r; }).catch(() => null);
    if (hit) { e.waitUntil(red); return hit; }
    return (await red) || new Response('', { status: 504 });
  })());
});
