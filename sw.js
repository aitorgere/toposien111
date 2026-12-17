/* GIS SIEN 111 — service worker: app y mapas disponibles sin conexión.
   Al cambiar cualquier archivo de la app, sube VERSION para que los móviles se actualicen. */
const VERSION = 'gis-app-v3.9.0';
const TILE_CACHE = 'gis-tiles';       // mapas descargados a propósito: no se borran nunca solos
const NAV_CACHE = 'gis-tiles-nav';    // mapas vistos al navegar: se guardan para sin conexión, con un tope
const NAV_MAX = 3500;                 // ~70-120 MB como mucho; al pasarlo se borran los más antiguos
const SHELL = ['./', './index.html', './nucleo.js', './mapa.js', './capas.js', './operaciones.js', './posicion.js', './app.js', './herramientas.js', './relieve.js', './reja.js', './config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
// Librerías del mapa (Leaflet 1.9.4, Geoman 2.20.9, JSZip 3.10.1): van dentro de la app, ya no dependen de unpkg.com
const LIBS = [
  './lib/leaflet/leaflet.css', './lib/leaflet/leaflet.js',
  './lib/leaflet/images/layers.png', './lib/leaflet/images/layers-2x.png', './lib/leaflet/images/marker-icon.png',
  './lib/leaflet/images/marker-icon-2x.png', './lib/leaflet/images/marker-shadow.png',
  './lib/geoman/leaflet-geoman.css', './lib/geoman/leaflet-geoman.js', './lib/jszip/jszip.min.js'
];
// Tiempos máximos de espera a la red. Con cobertura mala es mejor tirar de lo guardado que dejar la app colgada.
const ESPERA_APP = 3500, ESPERA_TESELA = 9000;
// PNG transparente de 1x1 para teselas que no están descargadas (marcado para no guardarlo nunca como bueno)
const VACIA = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), c => c.charCodeAt(0));
const vacia = () => new Response(VACIA, { headers: { 'Content-Type': 'image/png', 'X-Gis-Vacia': '1' } });

// Comprueba que las librerías están guardadas y reintenta las que falten. Devuelve las que no se han podido guardar.
async function cachearLibs() {
  const c = await caches.open(VERSION), faltan = [];
  await Promise.all(LIBS.map(async u => {
    if (await c.match(u)) return;
    try { const r = await fetch(new Request(u, { cache: 'reload' })); if (r.ok) { await c.put(u, r); return; } } catch (err) {}
    faltan.push(u);
  }));
  return faltan;
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(SHELL.concat(LIBS).map(u => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

// La app pregunta si está lista para usarse sin conexión; se reintenta lo que falte y se le responde
self.addEventListener('message', e => {
  if (e.data !== 'comprobarLibs') return;
  e.waitUntil(cachearLibs().then(faltan => { if (e.source) e.source.postMessage({ tipo: 'libs', faltan: faltan.length }); }));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== TILE_CACHE && k !== NAV_CACHE) await caches.delete(k);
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
async function ampliar(buscar, url) {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null;
  const t = zxy(url); if (!t) return null;
  for (let d = 1; d <= 6 && t.z - d >= 0; d++) {
    const xp = t.x >> d, yp = t.y >> d;
    for (const u of t.url(t.z - d, xp, yp)) {
      const hit = await buscar(u);
      if (!hit) continue;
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

// Tesela guardada y buena: primero las descargadas, luego las vistas al navegar
async function buscarTesela(u) {
  for (const n of [TILE_CACHE, NAV_CACHE]) {
    const hit = await (await caches.open(n)).match(u);
    if (hit && !(await esVacia(hit))) return hit;
  }
  return null;
}
// Las teselas vistas con cobertura se guardan; cada cierto número se recorta la caché para no llenar el móvil
let guardadas = 0, recortando = false;
async function guardarVista(u, r) {
  try {
    const c = await caches.open(NAV_CACHE);
    await c.put(u, r);
    if (++guardadas % 150 === 0 && !recortando) {
      recortando = true;
      try {
        const ks = await c.keys();
        if (ks.length > NAV_MAX) for (const k of ks.slice(0, ks.length - Math.floor(NAV_MAX * 0.85))) await c.delete(k);
      } finally { recortando = false; }
    }
  } catch (err) {}
}

// Si al abrir la app no hay red, durante un rato se sirve todo lo guardado (así nunca se mezclan versiones)
let soloCacheHasta = 0;

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return; // las llamadas a la API (POST) van directas a la red
  const url = new URL(req.url);
  if (/script\.google(usercontent)?\.com$/.test(url.hostname)) return;

  if (esTesela(url)) { // mapas y elevación: primero el móvil; si no, la red (y se guardan); sin red, ampliación
    const descarga = req.headers.get('X-Gis-Descarga') === '1';   // la pide «Descargar mapas»: la guarda la propia app
    e.respondWith((async () => {
      const hit = await buscarTesela(req.url);
      if (hit) return hit;
      if (descarga) {   // sin trucos: o la tesela real o un fallo (para que la descarga la reintente)
        try { const r = await conEspera(req.url, 20000, { mode: 'cors' }); if (r.ok || r.status === 404) return r; } catch (err) {}
        return new Response('', { status: 504 });
      }
      try {
        const r = await conEspera(req.url, ESPERA_TESELA, { mode: 'cors' });
        if (r.ok) { guardarVista(req.url, r.clone()); return r; }
      } catch (err) {
        if (err && err.name !== 'AbortError' && navigator.onLine !== false) {   // servidor sin CORS: se pide tal cual (no se guarda)
          try { return await conEspera(req, ESPERA_TESELA); } catch (err2) {}
        }
      }
      return (await ampliar(buscarTesela, url)) || vacia();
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

  // Librerías (no cambian nunca: si cambian, cambia la carpeta): primero lo guardado, así abre igual de rápido sin cobertura
  if (url.origin === self.location.origin && url.pathname.includes('/lib/')) {
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) c.put(req, r.clone()).catch(() => {});
      return r;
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
