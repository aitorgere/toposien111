/* GIS SIEN 111 — service worker: app y mapas disponibles sin conexión.
   Al cambiar cualquier archivo de la app, sube VERSION para que los móviles se actualicen. */
const VERSION = 'gis-app-v3.14.0';
const TILE_CACHE = 'gis-tiles';       // mapas descargados a propósito: no se borran nunca solos
const NAV_CACHE = 'gis-tiles-nav';    // mapas vistos al navegar: se guardan para sin conexión, con un tope
const NAV_MAX = 3500;                 // ~70-120 MB como mucho; al pasarlo se borran los más antiguos
const SHELL = ['./', './index.html', './nucleo.js', './mapa.js', './capas.js', './operaciones.js', './posicion.js', './app.js', './herramientas.js', './relieve.js', './reja.js', './config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
// Librerías del mapa (Leaflet 1.9.4, Geoman 2.20.9, JSZip 3.10.1): van dentro de la app, ya no dependen de unpkg.com.
// JSZip no se carga al abrir: solo al leer un KMZ (pero se guarda igual, para poder hacerlo sin conexión).
const LIBS = [
  './lib/leaflet/leaflet.css', './lib/leaflet/leaflet.js',
  './lib/leaflet/images/layers.png', './lib/leaflet/images/layers-2x.png', './lib/leaflet/images/marker-icon.png',
  './lib/leaflet/images/marker-icon-2x.png', './lib/leaflet/images/marker-shadow.png',
  './lib/geoman/leaflet-geoman.css', './lib/geoman/leaflet-geoman.min.js', './lib/jszip/jszip.min.js'
];
// Tiempo máximo de espera a la red para los mapas. Con cobertura mala es mejor tirar de lo guardado que dejar la app colgada.
const ESPERA_TESELA = 9000;     // no hay nada parecido guardado: se espera esto y, si no llega, se deja en blanco
const ESPERA_CORTA = 1200;      // hay un mapa menos detallado guardado: se enseña ese y el bueno sigue bajando por detrás
const LIMITE_TESELA = 45000;    // tiempo máximo para que acabe de bajar por detrás
const MAX_FONDO = 60;           // descargas por detrás a la vez: al mover el mapa se abandonan las más antiguas
const espera = ms => new Promise(r => setTimeout(r, ms));   // devuelve undefined
// PNG transparente de 1x1 para teselas que no están descargadas (marcado para no guardarlo nunca como bueno)
const VACIA = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), c => c.charCodeAt(0));
const vacia = () => new Response(VACIA, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Gis-Vacia': '1' } });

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

/* Instalar: o se guarda la app entera o no se activa. Con mala cobertura se reintenta lo que falte, y lo que ya se ha guardado
   sirve para la próxima vez. «no-cache» pregunta siempre al servidor, pero no vuelve a bajar lo que no ha cambiado. */
async function guardarArchivo(c, u) {
  if (await c.match(u)) return true;
  try { const r = await conEspera(new Request(u, { cache: 'no-cache' }), 60000); if (r.ok) { await c.put(u, r); return true; } } catch (err) {}
  return false;
}
async function guardarApp() {
  const c = await caches.open(VERSION);
  let faltan = SHELL.concat(LIBS);
  for (let i = 0; ; i++) {
    const ok = await Promise.all(faltan.map(u => guardarArchivo(c, u)));
    faltan = faltan.filter((u, k) => !ok[k]);
    if (!faltan.length) return;
    if (i >= 4) throw new Error('Faltan archivos de la app: ' + faltan.length);
    await espera(1500 * (i + 1));
  }
}
self.addEventListener('install', e => {
  e.waitUntil(guardarApp().then(() => self.skipWaiting()));
});

// La app pregunta si está lista para usarse sin conexión; se reintenta lo que falte y se le responde
self.addEventListener('message', e => {
  if (e.data === 'version') { if (e.source) e.source.postMessage({ tipo: 'version', v: VERSION }); return; }
  if (e.data && e.data.tipo === 'repasar') {   // ha vuelto la cobertura: se bajan las teselas en pantalla que no estaban guardadas
    const cola = (e.data.urls || []).slice(0, 200);
    const tanda = async () => { while (cola.length) { const u = cola.shift(); if (esTesela(new URL(u)) && !(await buscarTesela(u))) await porDetras(u, bajarTesela(u)); } };
    e.waitUntil(Promise.all(Array.from({ length: 6 }, tanda)));
    return;
  }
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
        return new Response(blob, { headers: { 'Content-Type': blob.type, 'Cache-Control': 'no-store', 'X-Gis-Ampliada': '1' } });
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

/* Con cobertura floja cada tesela puede tardar muchos segundos. Para no dejar el mapa en blanco:
   1) si llega enseguida, se enseña;  2) si no, y hay un mapa menos detallado guardado de esa zona, se enseña ampliado;
   3) la buena sigue bajando, se guarda y se avisa a la app para que la cambie en pantalla. */
const bajando = new Map();   // url → { p: promesa de {b, h} o null, guardada, ctrl, fondo }
let flojaHasta = 0;          // hace poco una tesela tardaba: las siguientes ya no esperan tanto
function bajarTesela(u) {
  let t = bajando.get(u);
  if (t) { t.fondo = false; return t; }
  const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), LIMITE_TESELA);
  t = { ctrl, fondo: false };
  t.p = (async () => {
    try {
      const r = await fetch(u, { mode: 'cors', signal: ctrl.signal });
      if (!r.ok) return null;
      const b = await r.blob();
      return { b, h: { 'Content-Type': r.headers.get('Content-Type') || b.type, 'Content-Length': String(b.size) } };
    } catch (err) { return null; }
    finally { clearTimeout(tm); bajando.delete(u); }
  })();
  t.guardada = t.p.then(x => (x ? guardarVista(u, new Response(x.b, { headers: x.h })).then(() => true) : false));
  bajando.set(u, t);
  return t;
}
async function porDetras(u, t) {
  t.fondo = true;
  const enFondo = [...bajando.values()].filter(x => x.fondo);
  if (enFondo.length > MAX_FONDO) enFondo[0].ctrl.abort();
  if (await t.guardada) for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ tipo: 'tesela', u });
}
async function servirTesela(e, url) {
  const u = e.request.url, buena = x => new Response(x.b, { headers: x.h });
  const hit = await buscarTesela(u);
  if (hit) return hit;
  const t = bajarTesela(u), corta = Date.now() < flojaHasta ? 250 : ESPERA_CORTA;
  e.waitUntil(t.guardada);
  let r = await Promise.race([t.p, espera(corta)]);   // undefined: sigue bajando · null: no se ha podido
  if (r) { flojaHasta = 0; return buena(r); }
  const parecida = await ampliar(buscarTesela, url);
  if (r === undefined) {
    flojaHasta = Date.now() + 20000;
    if (!parecida) { r = await Promise.race([t.p, espera(ESPERA_TESELA - corta)]); if (r) return buena(r); }
    if (r === undefined) e.waitUntil(porDetras(u, t));
  }
  return parecida || vacia();
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return; // las llamadas a la API (POST) van directas a la red
  const url = new URL(req.url);
  if (/script\.google(usercontent)?\.com$/.test(url.hostname)) return;

  if (esTesela(url)) { // mapas y elevación: primero el móvil; si no, la red (y se guardan); sin red, ampliación
    const descarga = req.headers.get('X-Gis-Descarga') === '1';   // la pide «Descargar mapas»: la guarda la propia app
    if (!descarga) { e.respondWith(servirTesela(e, url)); return; }
    e.respondWith((async () => {   // descarga: sin trucos, o la tesela real o un fallo (para que la reintente)
      const hit = await buscarTesela(req.url);
      if (hit) return hit;
      try { const r = await conEspera(req.url, 20000, { mode: 'cors' }); if (r.ok || r.status === 404) return r; } catch (err) {}
      return new Response('', { status: 504 });
    })());
    return;
  }

  // Abrir la app y sus archivos: SIEMPRE primero la copia guardada en el móvil (abre al instante, con o sin cobertura).
  // Las versiones nuevas no llegan archivo a archivo: el navegador comprueba sw.js en cada apertura y, si ha cambiado
  // VERSION, instala la versión nueva entera en segundo plano; la app se recarga sola si acaba de abrirse.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      const hit = (await c.match('./index.html', { ignoreSearch: true })) || (await c.match('./', { ignoreSearch: true }));
      if (hit) return hit;
      try {
        const r = await conEspera(req, 15000, { cache: 'no-cache' });
        if (r && r.ok) c.put('./index.html', r.clone()).catch(() => {});
        return r;
      } catch (err) { return (await caches.match('./index.html', { ignoreSearch: true })) || Response.error(); }
    })());
    return;
  }

  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        const r = await conEspera(req, 15000, { cache: 'no-cache' });
        if (r.ok) c.put(req, r.clone()).catch(() => {});
        return r;
      } catch (err) { return new Response('', { status: 504 }); }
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
