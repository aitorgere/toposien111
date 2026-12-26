/* GIS SIEN 111 — nucleo.js: Catálogo de elementos, coordenadas UTM/MGRS, utilidades, almacenamiento en el móvil, llamadas al servidor y cola de envíos sin conexión.
   La app se reparte en varios archivos que se cargan en este orden (index.html): nucleo.js, mapa.js, capas.js,
   operaciones.js, posicion.js, app.js. Todos comparten las mismas variables globales. */
/* ===================== Catálogo de elementos ===================== */
const CATS = {
  sector:     { n: 'Sector de trabajo',            g: 'area',  c: '#2563eb' },
  perimetro:  { n: 'Perímetro del incendio',       g: 'area',  c: '#dc2626' },
  quemado:    { n: 'Zona quemada',                 g: 'area',  c: '#7f1d1d' },
  busqueda:   { n: 'Zona de búsqueda',             g: 'area',  c: '#9333ea' },
  inundada:   { n: 'Zona inundada / afectada',     g: 'area',  c: '#0284c7' },
  peligro_a:  { n: 'Zona de peligro / exclusión',  g: 'area',  c: '#f59e0b' },
  area:       { n: 'Otra área',                    g: 'area',  c: '#64748b' },
  defensa:    { n: 'Línea de defensa',             g: 'linea', c: '#16a34a' },
  frente:     { n: 'Frente / cabeza del incendio', g: 'linea', c: '#dc2626' },
  itinerario: { n: 'Itinerario / acceso',          g: 'linea', c: '#0891b2' },
  escape:     { n: 'Ruta de escape',               g: 'linea', c: '#22c55e', d: '10 6' },
  tendido:    { n: 'Tendido de mangueras',         g: 'linea', c: '#1d4ed8', d: '3 6' },
  reja:       { n: 'Enrejillado (cuadrícula A1, B2…)', g: 'area', c: '#111827' },
  linea:      { n: 'Otra línea',                   g: 'linea', c: '#64748b' },
  agua:       { n: 'Punto de agua',                g: 'punto', c: '#0ea5e9', t: 'PA' },
  pma:        { n: 'PMA',                          g: 'punto', c: '#111827', t: 'PMA' },
  reunion:    { n: 'Zona de reunión / espera',     g: 'punto', c: '#15803d', t: 'ZR' },
  zonaseg:    { n: 'Zona de seguridad',            g: 'punto', c: '#22c55e', t: 'ZS' },
  heli:       { n: 'Helisuperficie',               g: 'punto', c: '#7c3aed', t: 'H' },
  unidad:     { n: 'Unidad / vehículo',            g: 'punto', c: '#1e3a8a', t: 'U' },
  peligro:    { n: 'Peligro',                      g: 'punto', c: '#f59e0b', t: '!' },
  punto:      { n: 'Otro punto',                   g: 'punto', c: '#64748b', t: '•' }
};
const DEF_CAT = { area: 'area', linea: 'linea', punto: 'punto' };
const UNIDADES = ['—', 'Plana', '1.º Pelotón', '2.º Pelotón', 'Sección completa', 'Otra unidad'];
const ABREV = { 'Plana': 'PL', '1.º Pelotón': '1P', '2.º Pelotón': '2P', 'Sección completa': 'SC' };
const PERMISOS = { solo_admin: 'Dibujas en tu capa y solicitas publicar', propuestas: 'Dibujas en tu capa y solicitas publicar', libre: 'Puedes publicar directamente' };
const CAPA_COLORES = ['#e11d48', '#7c3aed', '#0891b2', '#ca8a04', '#16a34a', '#db2777', '#ea580c', '#334155'];

/* ===================== Coordenadas UTM / MGRS (ETRS89 ≈ WGS84) ===================== */
const ELL_A = 6378137, ELL_F = 1 / 298.257223563, K0 = 0.9996, E2 = ELL_F * (2 - ELL_F), EP2 = E2 / (1 - E2);
const BANDS = 'CDEFGHJKLMNPQRSTUVWXX';
function latBand(lat) { return BANDS[Math.max(0, Math.min(20, Math.floor((lat + 80) / 8)))]; }
function zoneFor(lat, lon) {
  let z = Math.floor((lon + 180) / 6) + 1;
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) z = 32;
  if (lat >= 72 && lat < 84) { if (lon >= 0 && lon < 9) z = 31; else if (lon >= 9 && lon < 21) z = 33; else if (lon >= 21 && lon < 33) z = 35; else if (lon >= 33 && lon < 42) z = 37; }
  return z;
}
function ll2utm(lat, lon, forceZone) {
  const zone = forceZone || zoneFor(lat, lon);
  const lon0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
  const phi = lat * Math.PI / 180, lam = lon * Math.PI / 180;
  const s = Math.sin(phi), c = Math.cos(phi), t = Math.tan(phi);
  const N = ELL_A / Math.sqrt(1 - E2 * s * s), T = t * t, C = EP2 * c * c, Aa = c * (lam - lon0);
  const M = ELL_A * ((1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 ** 3 / 256) * phi - (3 * E2 / 8 + 3 * E2 * E2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * phi)
    + (15 * E2 * E2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * phi) - (35 * E2 ** 3 / 3072) * Math.sin(6 * phi));
  const e = K0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5 / 120) + 500000;
  let n = K0 * (M + N * t * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6 / 720));
  if (lat < 0) n += 10000000;
  return { zone, band: latBand(lat), e, n };
}
function utm2ll(zone, e, n, north) {
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const x = e - 500000, y = north ? n : n - 10000000;
  const mu = (y / K0) / (ELL_A * (1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 ** 3 / 256));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const s = Math.sin(p1), c = Math.cos(p1), t = Math.tan(p1);
  const N1 = ELL_A / Math.sqrt(1 - E2 * s * s), T1 = t * t, C1 = EP2 * c * c, R1 = ELL_A * (1 - E2) / Math.pow(1 - E2 * s * s, 1.5), D = x / (N1 * K0);
  const lat = p1 - (N1 * t / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon = (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D ** 5 / 120) / c;
  return { lat: lat * 180 / Math.PI, lon: ((zone - 1) * 6 - 180 + 3) + lon * 180 / Math.PI };
}
const COLS = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ'], ROWS = 'ABCDEFGHJKLMNPQRSTUV';
function ll2mgrs(lat, lon, digits = 5) {
  const u = ll2utm(lat, lon), set = ((u.zone - 1) % 3);
  const col = COLS[set][Math.floor(u.e / 100000) - 1];
  const row = ROWS[(Math.floor(u.n / 100000) + (u.zone % 2 === 0 ? 5 : 0)) % 20];
  const div = Math.pow(10, 5 - digits);
  const pad = v => String(Math.floor((v % 100000) / div)).padStart(digits, '0');
  return `${u.zone}${u.band} ${col}${row} ${pad(u.e)} ${pad(u.n)}`;
}
function mgrs2ll(str) {
  const m = str.toUpperCase().replace(/\s+/g, '').match(/^(\d{1,2})([C-HJ-NP-X])([A-HJ-NP-Z])([A-HJ-NP-V])(\d*)$/);
  if (!m || m[5].length % 2) return null;
  const zone = +m[1], band = m[2], set = (zone - 1) % 3;
  const ci = COLS[set].indexOf(m[3]); if (ci < 0) return null;
  let ri = ROWS.indexOf(m[4]) - (zone % 2 === 0 ? 5 : 0); ri = ((ri % 20) + 20) % 20;
  const k = m[5].length / 2, mult = Math.pow(10, 5 - k);
  const de = k ? +m[5].slice(0, k) * mult : 0, dn = k ? +m[5].slice(k) * mult : 0;
  const e = (ci + 1) * 100000 + de + (k ? mult / 2 : 0);
  let n = ri * 100000 + dn + (k ? mult / 2 : 0);
  const minN = ll2utm(-80 + 8 * BANDS.indexOf(band), (zone - 1) * 6 - 180 + 3, zone).n;
  while (n < minN - 100000) n += 2000000;
  return utm2ll(zone, e, n, band >= 'N');
}
function parseCoord(txt) {
  const s = txt.trim().toUpperCase();
  let m = s.match(/^(\d{1,2})\s*([C-HJ-NP-X])?\s+(\d{5,6}(?:[.,]\d+)?)\s*E?\s+(\d{6,7}(?:[.,]\d+)?)\s*N?$/);
  if (m) return utm2ll(+m[1], parseFloat(m[3].replace(',', '.')), parseFloat(m[4].replace(',', '.')), !m[2] || m[2] >= 'N');
  m = s.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (m) return { lat: +m[1], lon: +m[2] };
  return mgrs2ll(s);
}
function coordRows(ll) {
  const u = ll2utm(ll.lat, ll.lng);
  return { mgrs: ll2mgrs(ll.lat, ll.lng), utm: `${u.zone}${u.band} ${Math.round(u.e)} ${Math.round(u.n)}`, gd: `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}` };
}

/* ===================== Utilidades ===================== */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function toast(msg, ms = 2500) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
function hace(t, ahora) {
  if (!t) return 'sin datos';
  const min = Math.round(((ahora || Date.now()) - t) / 60000);
  return min < 1 ? 'ahora' : min < 60 ? `hace ${min} min` : min < 1440 ? `hace ${Math.round(min / 60)} h` : `hace ${Math.round(min / 1440)} d`;
}
/* Icono del juego que va en index.html (mismo trazo en toda la app); toma el color del texto que lo rodea */
function icono(n) { return `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`; }
function modal(html) { $('modalBox').innerHTML = html; $('modal').hidden = false; }
function closeModal() { $('modal').hidden = true; }
window.closeModal = closeModal;
function confirmBox(msg, okTxt, onOk) {
  modal(`<h3>${esc(msg)}</h3><button class="btn del" id="mOk">${esc(okTxt)}</button><button class="btn sec" id="mNo">Cancelar</button>`);
  $('mOk').onclick = () => { closeModal(); onOk(); };
  $('mNo').onclick = closeModal;
}

/* JSZip (leer KMZ) no se carga al abrir la app, para que abra antes: se pide la primera vez que hace falta */
let _jszip = null;
function cargarJSZip() {
  if (window.JSZip) return Promise.resolve();
  if (!_jszip) _jszip = new Promise(res => {
    const s = document.createElement('script');
    s.src = 'lib/jszip/jszip.min.js';
    s.onload = res; s.onerror = () => { _jszip = null; res(); };
    document.head.appendChild(s);
  });
  return _jszip;
}

/* ===================== Almacenamiento en el móvil (IndexedDB) ===================== */
const DB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('gis-sien111', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = (mode, fn) => open().then(db => new Promise((res, rej) => {
    const t = db.transaction('kv', mode), req = fn(t.objectStore('kv'));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
  const poner = (k, v) => tx('readwrite', st => st.put(v, k)).then(() => true);
  return {
    get: k => tx('readonly', st => st.get(k)).catch(() => undefined),
    // Sin espacio, tus cambios van antes que los mapas: se borran los que solo se han visto al navegar y se vuelve a intentar
    set: (k, v) => poner(k, v).catch(async e => { if (await hacerSitio(e)) return poner(k, v); throw e; })
      .catch(e => { console.warn('DB', e); toastAlmacen(); return false; }),
    del: k => tx('readwrite', st => st.delete(k)).catch(() => {})
  };
})();
async function hacerSitio(e) {
  if (!e || e.name !== 'QuotaExceededError' || !window.caches) return false;
  try {
    const reserva = await caches.delete('gis-reserva'), vistos = await caches.delete('gis-tiles-nav');
    if (vistos) toast('Faltaba espacio: he borrado los mapas vistos al navegar para poder guardar tus cambios. Los descargados siguen.', 7000);
    return reserva || vistos;
  } catch (err) { return false; }
}
let avisoAlmacen = false;
function toastAlmacen() { if (!avisoAlmacen) { avisoAlmacen = true; toast('El móvil no tiene espacio para guardar más datos sin conexión', 6000); } }

/* ===================== Sesión y llamadas al servidor ===================== */
const API_URL = (window.GIS_CONFIG || {}).API_URL || '';
let TOKEN = lsGet('gis_token');
let ME = null, ACTIVA = '', LIBRO_URL = '';
let online = navigator.onLine !== false;
let ultSync = 0, ultSyncOk = 0, syncOtraVez = false;   // última sincronización intentada / correcta
function setOnline(v) { if (online !== v) { online = v; updateStatus(); if (v) { setTimeout(doSync, 500); setTimeout(repasarTeselas, 1500); } } }
window.addEventListener('online', () => doSync());
window.addEventListener('offline', () => setOnline(false));
// Las consultas se dan por perdidas antes (12 s) para pasar pronto a lo guardado en el móvil con cobertura débil;
// los envíos y las descargas pesadas esperan más (25 s) para no repetir algo que el servidor ya ha recibido.
const LLAMADAS_LARGAS = /^(cargarCapa|guardarOperacion|subirCapa|subirFoto|cargarFoto|enviarAportacion|borrarAportacion|eliminarOperacion|activarOperacion|exportarArchivo|login|logout)$/;
// A los envíos grandes (fotos, capas) se les suma tiempo según lo que pesan: con un límite fijo, una foto con mala
// cobertura se cortaba siempre a medias y volvía a empezar. (24 kbps como mínimo; 300 KB → unos 2 min como mucho.)
const ESPERA_CUERPO = 20000;   // sin recibir nada durante este tiempo, la respuesta se da por cortada
async function leerRespuesta(resp) {
  if (!resp.body || !resp.body.getReader) return resp.text();
  const rd = resp.body.getReader(), dec = new TextDecoder();
  let txt = '';
  for (;;) {
    let t;
    const corte = new Promise((_, no) => { t = setTimeout(() => no(new Error('cortada')), ESPERA_CUERPO); });
    let r;
    try { r = await Promise.race([rd.read(), corte]); }
    catch (e) { rd.cancel().catch(() => {}); throw e; }
    finally { clearTimeout(t); }
    if (r.done) return txt + dec.decode();
    txt += dec.decode(r.value, { stream: true });
  }
}
async function rpc(fn, args, timeout) {
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(API_URL)) throw new Error('Falta configurar API_URL en config.js');
  const cuerpo = JSON.stringify({ fn, token: TOKEN, args });
  if (!timeout) timeout = LLAMADAS_LARGAS.test(fn) ? 25000 + cuerpo.length / 3 : 12000;
  const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), timeout);
  let resp, txt;
  try {
    resp = await fetch(API_URL, { method: 'POST', body: cuerpo, signal: ctrl.signal });
    clearTimeout(tm);
    txt = await leerRespuesta(resp);
  } catch (e) {
    setOnline(false);
    const err = new Error('Sin conexión'); err.offline = true; throw err;
  } finally { clearTimeout(tm); }
  let j;
  try { j = JSON.parse(txt); } catch (e) {
    // Respuesta que no es del servidor (wifi con página de acceso, error pasajero de Google…): se trata como temporal
    const err = new Error('El servidor no responde bien (revisa la cobertura o la implementación de Apps Script)'); err.temporal = true; throw err;
  }
  setOnline(true);
  if (!j.ok) {
    if (/SESION/.test(j.error)) salirLocal('Tu sesión ha caducado. Vuelve a entrar.');
    throw new Error(j.error || 'Error del servidor');
  }
  return j.result;
}
function api(fn, ...args) { return rpc(fn, args); }

/* ===================== Cola de envíos pendientes (sin conexión) ===================== */
let outbox = [];
const outboxKey = () => 'outbox:' + (ME ? ME.usuario : '');
async function loadOutbox() { outbox = (await DB.get(outboxKey())) || []; updateStatus(); }
function saveOutbox() { const p = DB.set(outboxKey(), outbox); updateStatus(); return p; }
function enqueue(item) {
  if (item.tipo === 'guardar') outbox = outbox.filter(x => !(x.tipo === 'guardar' && x.opId === item.opId));
  outbox.push(Object.assign({ qid: Date.now() + '_' + Math.random().toString(36).slice(2, 7) }, item));
  return saveOutbox();   // promesa: false si el móvil no ha podido guardarlo
}
function guardadoPendiente(opId) { return outbox.find(x => x.tipo === 'guardar' && x.opId === opId); }
/* Un envío pendiente solo sale de la cola cuando ha llegado al servidor o cuando sus datos están a salvo en «Cambios recuperados».
   Los fallos temporales (sin red, respuesta rara, servidor ocupado, sesión caducada) se reintentan sin límite;
   los demás se reintentan MAX_INTENTOS veces y después pasan a «Cambios recuperados» (nunca al mapa libre) antes de quitarlos de la cola. */
const MAX_INTENTOS = 8;
function esTemporal(e) {
  return !!(e && (e.offline || e.temporal ||
    /SESION|too many times|demasiad|lock|bloque|timed? ?out|tiempo de espera|quota|cuota|ocupad|busy|try again|vuelve a intentar|internal error|error interno/i.test(e.message || '')));
}
let flushing = false;
async function flushOutbox() {
  if (flushing || !outbox.length || !ME) return;
  flushing = true;
  const usuario = ME.usuario;
  const sigueSesion = () => ME && ME.usuario === usuario;
  const saltados = new Set();   // con una foto o capa que no acaba de subir: se deja para la próxima vuelta y se sigue con el resto
  let enviados = 0;
  try {
    while (outbox.length && sigueSesion()) {
      if (guardandoP) await guardandoP.catch(() => {});   // una publicación en curso va antes: si no, chocaría con ella misma
      const it = outbox.find(x => !saltados.has(x.qid) && !(saltados.size && x.tipo === 'borrarApo'));   // una solicitud aceptada no se borra antes de publicarla
      if (!it || !sigueSesion()) break;
      let quitar = true;
      try {
        if (it.tipo === 'guardar') await enviarGuardado(it);
        else if (it.tipo === 'aportacion') {
          const af = JSON.parse(it.feat);
          if (af.properties && af.properties.fotos) { await subirFotosDe(af.properties, () => { it.feat = JSON.stringify(af); return saveOutbox(); }); const pj = jsonPropuesta(af); it.feat = pj ? pj.json : JSON.stringify(af); saveOutbox(); }
          await api('enviarAportacion', it.opId, it.feat); toast('Solicitud pendiente enviada ✓'); propSig = '';
        }
        else if (it.tipo === 'borrarApo') await api('borrarAportacion', it.id);
      } catch (e) {
        if (!sigueSesion()) break;                 // sesión caducada: la cola sigue guardada en el móvil para cuando vuelva a entrar
        if (it.tipo === 'guardar' && /CONFLICTO/.test(e.message)) { if (!(await yaPublicado(it))) quitar = await resolverConflicto(it); }
        else if (esTemporal(e)) {                  // se reintenta en el siguiente ciclo
          if (e.pesado) { saltados.add(it.qid); continue; }
          break;
        }
        else {
          it.intentos = (it.intentos || 0) + 1; it.ultimoError = e.message;
          if (it.intentos < MAX_INTENTOS) { saveOutbox(); break; }
          quitar = await rescatarPendiente(it, e.message);
        }
      }
      if (!quitar || !sigueSesion()) break;
      outbox = outbox.filter(x => x.qid !== it.qid);
      saveOutbox(); enviados++;
    }
  } finally {
    flushing = false; updateStatus();
    if (enviados) setTimeout(doSync, 300);   // para ver ya el resultado (la cola va aparte de la sincronización)
  }
}
/* Guarda en «Cambios recuperados» lo que no se ha podido enviar. Devuelve false si no se pudo guardar (entonces sigue en la cola). */
async function rescatarPendiente(it, motivo) {
  if (it.tipo === 'borrarApo') { toast('No se pudo borrar una solicitud pendiente: ' + motivo, 8000); return true; }
  let feats = [], capas = [];
  try {
    if (it.tipo === 'guardar') { feats = ((it.data || {}).features || {}).features || []; capas = (it.data || {}).capas || []; }
    else if (it.tipo === 'aportacion') feats = [JSON.parse(it.feat)];
  } catch (e) {}
  if ((feats.length || capas.length) && !(await guardarRescate(it.opId, (it.data || {}).nombre, feats, capas, motivo))) return false;
  const que = it.tipo === 'guardar' ? `los cambios de «${esc((it.data || {}).nombre || 'la operación')}»` : 'una solicitud';
  const msg = `No se ha podido publicar ${que}: ${esc(motivo)}.`;
  if ($('modal').hidden) {
    modal(`<h3>Cambio pendiente no enviado</h3><p>${msg}</p><p>No se ha perdido: lo tienes en <b>Menú → Abrir → Cambios recuperados</b>. Desde ahí puedes volver a añadirlo a su operación.</p>
      <button class="btn" id="rOk">Entendido</button>`);
    $('rOk').onclick = closeModal;
  } else toast(msg.replace(/<[^>]+>/g, '') + ' Lo tienes en Abrir → Cambios recuperados.', 10000);
  return true;
}
async function subirCapasDe(capas) {
  const cambios = {};
  for (const c of capas || []) {
    if (!c.local) continue;
    const fc = capaCache[c.id] || await DB.get('capa:' + c.id);
    if (!fc) continue;
    let id;
    try { id = await api('subirCapa', c.nombre, JSON.stringify(fc)); } catch (e) { e.pesado = true; throw e; }
    await DB.set('capa:' + id, fc);
    capaCache[id] = fc;
    if (capaLayers[c.id]) { capaLayers[id] = capaLayers[c.id]; delete capaLayers[c.id]; }
    if (c.id in capaVis) capaVis[id] = capaVis[c.id];
    cambios[c.id] = id; c.id = id; delete c.local;
  }
  return cambios;
}
async function enviarGuardado(it) {
  const data = it.data;
  const nuevos = await subirCapasDe(data.capas);
  if (Object.keys(nuevos).length) saveOutbox();
  const cambios = it.cambios = Object.assign(it.cambios || {}, nuevos);   // se conservan si hay que reintentar
  for (const f of ((data.features && data.features.features) || [])) if (f.properties && f.properties.fotos) await subirFotosDe(f.properties, saveOutbox);   // cada foto subida se anota: si se corta, no se repite
  const r = JSON.parse(await api('guardarOperacion', JSON.stringify(data), !!it.forzar));
  data.id = r.id; data.version = r.version; data.modificadoPor = ME.nombre;
  // Si mientras se enviaba se ha puesto en la cola algo más nuevo de la misma operación, va detrás (no es un conflicto)
  const q = guardadoPendiente(r.id), masNuevo = q && q !== it;
  if (masNuevo) { q.data.version = r.version; await saveOutbox(); }
  await DB.set('op:' + r.id, masNuevo ? q.data : data);
  if (op.id === r.id) {
    op.version = r.version; op.modificadoPor = ME.nombre;
    (op.capas || []).forEach(c => { if (cambios[c.id]) { c.id = cambios[c.id]; delete c.local; } });
    applyPermissions(true); renderCapList();
  }
  toast(`«${data.nombre}» publicada (cambios hechos sin conexión) ✓`, 4000);
}
// Con cobertura mala puede pasar que el guardado llegue al servidor pero la respuesta se pierda: al reintentarlo
// parece un conflicto, pero lo publicado es justo lo mismo. En ese caso se da por bueno sin preguntar.
async function yaPublicado(it) {
  try {
    const cur = JSON.parse(await api('cargarOperacion', it.opId));
    if (JSON.stringify(cur.features || null) !== JSON.stringify(it.data.features || null)) return false;
    cur.id = it.opId; await DB.set('op:' + it.opId, cur);
    if (op.id === it.opId) { op.version = cur.version; op.modificadoPor = cur.modificadoPor; applyPermissions(true); }
    toast(`«${it.data.nombre}» publicada ✓`, 3000);
    return true;
  } catch (e) { return false; }
}
/* Devuelve true si el envío ya puede salir de la cola y false si debe quedarse para reintentarlo. */
function resolverConflicto(it) {
  const recuperar = () => guardarRescate(it.opId, it.data.nombre, (it.data.features || {}).features || [], it.data.capas || [], 'otra persona publicó a la vez');
  const sinEspacio = () => { toast('No hay espacio en el móvil para guardar tus cambios aparte: siguen pendientes', 8000); return false; };
  if (!esAdmin()) {
    return recuperar().then(ok => {
      if (!ok) return sinEspacio();
      toast(`Tus cambios en «${it.data.nombre}» chocaban con otros más recientes. Los tienes en Abrir → Cambios recuperados.`, 8000);
      if (op.id === it.opId) abrir(op.id, true);
      return true;
    });
  }
  return new Promise(res => {
    modal(`<h3>Conflicto al sincronizar</h3><p>Otra persona publicó cambios en «${esc(it.data.nombre)}» a la vez que tú.</p>
      <button class="btn" id="kMia">Publicar mi versión</button><button class="btn sec" id="kSuya">Quedarme con la otra</button>
      <p class="muted">«Quedarme con la otra» descarta tus cambios en la operación, pero te los guarda en Abrir → Cambios recuperados.</p>`);
    $('kMia').onclick = () => {
      closeModal(); it.forzar = true; if (ME) saveOutbox();   // si falla por cobertura, se reintenta ya como «publicar mi versión»
      enviarGuardado(it).then(() => res(true)).catch(async e => {
        if (!ME || esTemporal(e)) { toast('Tu versión se publicará al recuperar cobertura', 5000); res(false); }
        else res(await rescatarPendiente(it, e.message));
      });
    };
    $('kSuya').onclick = () => {
      closeModal();
      recuperar().then(ok => {
        if (!ok) { res(sinEspacio()); return; }
        if (op.id === it.opId) abrir(op.id, true); toast('Tus cambios están en Abrir → Cambios recuperados', 5000); res(true);
      });
    };
  });
}
function updateStatus() {
  const el = $('net'); if (!el) return;
  const n = outbox.length;
  const min = ultSyncOk ? Math.floor((Date.now() - ultSyncOk) / 60000) : -1;
  const hace = min < 1 ? '' : ` · sinc. hace ${min < 60 ? min + ' min' : Math.floor(min / 60) + ' h'}`;
  el.innerHTML = (online ? '' : icono('aviso') + ' Sin conexión' + hace) + (n ? `${online ? '' : ' · '}${icono('reloj')} ${n} pendiente${n > 1 ? 's' : ''}` : '');
  el.hidden = online && !n;
}
