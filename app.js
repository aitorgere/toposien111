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
const COLOR_UNIDAD = u => /plana/i.test(u) ? '#0f766e' : /1/.test(u) ? '#2563eb' : /2/.test(u) ? '#b45309' : '#475569';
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
function modal(html) { $('modalBox').innerHTML = html; $('modal').hidden = false; }
function closeModal() { $('modal').hidden = true; }
window.closeModal = closeModal;
function confirmBox(msg, okTxt, onOk) {
  modal(`<h3>${esc(msg)}</h3><button class="btn del" id="mOk">${esc(okTxt)}</button><button class="btn sec" id="mNo">Cancelar</button>`);
  $('mOk').onclick = () => { closeModal(); onOk(); };
  $('mNo').onclick = closeModal;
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
  return {
    get: k => tx('readonly', st => st.get(k)).catch(() => undefined),
    set: (k, v) => tx('readwrite', st => st.put(v, k)).then(() => true).catch(e => { console.warn('DB', e); toastAlmacen(); return false; }),
    del: k => tx('readwrite', st => st.delete(k)).catch(() => {})
  };
})();
let avisoAlmacen = false;
function toastAlmacen() { if (!avisoAlmacen) { avisoAlmacen = true; toast('El móvil no tiene espacio para guardar más datos sin conexión', 6000); } }

/* ===================== Sesión y llamadas al servidor ===================== */
const API_URL = (window.GIS_CONFIG || {}).API_URL || '';
let TOKEN = lsGet('gis_token');
let ME = null, ACTIVA = '', LIBRO_URL = '';
let online = navigator.onLine !== false;
let ultSync = 0, ultSyncOk = 0, syncOtraVez = false;   // última sincronización intentada / correcta
function setOnline(v) { if (online !== v) { online = v; updateStatus(); if (v) setTimeout(doSync, 500); } }
window.addEventListener('online', () => doSync());
window.addEventListener('offline', () => setOnline(false));
// Las consultas se dan por perdidas antes (12 s) para pasar pronto a lo guardado en el móvil con cobertura débil;
// los envíos y las descargas pesadas esperan más (25 s) para no repetir algo que el servidor ya ha recibido.
const LLAMADAS_LARGAS = /^(guardarOperacion|subirCapa|subirFoto|cargarFoto|enviarAportacion|borrarAportacion|eliminarOperacion|activarOperacion|exportarArchivo|login|logout)$/;
async function rpc(fn, args, timeout = LLAMADAS_LARGAS.test(fn) ? 25000 : 12000) {
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(API_URL)) throw new Error('Falta configurar API_URL en config.js');
  const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), timeout);
  let resp;
  try {
    resp = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ fn, token: TOKEN, args }), signal: ctrl.signal });
  } catch (e) {
    setOnline(false);
    const err = new Error('Sin conexión'); err.offline = true; throw err;
  } finally { clearTimeout(tm); }
  let j;
  try { j = await resp.json(); } catch (e) {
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
function saveOutbox() { DB.set(outboxKey(), outbox); updateStatus(); }
function enqueue(item) {
  if (item.tipo === 'guardar') outbox = outbox.filter(x => !(x.tipo === 'guardar' && x.opId === item.opId));
  outbox.push(Object.assign({ qid: Date.now() + '_' + Math.random().toString(36).slice(2, 7) }, item));
  saveOutbox();
}
function guardadoPendiente(opId) { return outbox.find(x => x.tipo === 'guardar' && x.opId === opId); }
/* Un envío pendiente solo sale de la cola cuando ha llegado al servidor o cuando sus datos están a salvo en el mapa libre.
   Los fallos temporales (sin red, respuesta rara, servidor ocupado, sesión caducada) se reintentan sin límite;
   los demás se reintentan MAX_INTENTOS veces y después se copian al mapa libre antes de quitarlos de la cola. */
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
  try {
    while (outbox.length && sigueSesion()) {
      const it = outbox[0];
      let quitar = true;
      try {
        if (it.tipo === 'guardar') await enviarGuardado(it);
        else if (it.tipo === 'aportacion') {
          const af = JSON.parse(it.feat);
          if (af.properties && af.properties.fotos) { await subirFotosDe(af.properties); const pj = jsonPropuesta(af); it.feat = pj ? pj.json : JSON.stringify(af); saveOutbox(); }
          await api('enviarAportacion', it.opId, it.feat); toast('Solicitud pendiente enviada ✓'); propSig = '';
        }
        else if (it.tipo === 'borrarApo') await api('borrarAportacion', it.id);
      } catch (e) {
        if (!sigueSesion()) break;                 // sesión caducada: la cola sigue guardada en el móvil para cuando vuelva a entrar
        if (it.tipo === 'guardar' && /CONFLICTO/.test(e.message)) { if (!(await yaPublicado(it))) quitar = await resolverConflicto(it); }
        else if (esTemporal(e)) break;             // se reintenta en el siguiente ciclo
        else {
          it.intentos = (it.intentos || 0) + 1; it.ultimoError = e.message;
          if (it.intentos < MAX_INTENTOS) { saveOutbox(); break; }
          quitar = await rescatarPendiente(it, e.message);
        }
      }
      if (!quitar || !sigueSesion()) break;
      outbox = outbox.filter(x => x.qid !== it.qid);
      saveOutbox();
    }
  } finally { flushing = false; updateStatus(); }
}
/* Copia al mapa libre lo que no se ha podido enviar. Devuelve false si no se pudo guardar (entonces sigue en la cola). */
async function rescatarPendiente(it, motivo) {
  if (it.tipo === 'borrarApo') { toast('No se pudo borrar una solicitud pendiente: ' + motivo, 8000); return true; }
  let feats = [], capas = [];
  try {
    if (it.tipo === 'guardar') { feats = ((it.data || {}).features || {}).features || []; capas = (it.data || {}).capas || []; }
    else if (it.tipo === 'aportacion') feats = [JSON.parse(it.feat)];
  } catch (e) {}
  if ((feats.length || capas.length) && !(await anexarALibre(feats, capas))) return false;
  const que = it.tipo === 'guardar' ? `los cambios de «${esc((it.data || {}).nombre || 'la operación')}»` : 'una solicitud';
  const msg = `No se ha podido publicar ${que}: ${esc(motivo)}.`;
  if ($('modal').hidden) {
    modal(`<h3>Cambio pendiente no enviado</h3><p>${msg}</p><p>No se ha perdido: está copiado en tu <b>mapa libre</b>. Revísalo y vuelve a publicarlo.</p>
      <button class="btn" id="rOk">Entendido</button>`);
    $('rOk').onclick = closeModal;
  } else toast(msg.replace(/<[^>]+>/g, '') + ' Está copiado en tu mapa libre.', 10000);
  return true;
}
async function subirCapasDe(capas) {
  const cambios = {};
  for (const c of capas || []) {
    if (!c.local) continue;
    const fc = capaCache[c.id] || await DB.get('capa:' + c.id);
    if (!fc) continue;
    const id = await api('subirCapa', c.nombre, JSON.stringify(fc));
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
  for (const f of ((data.features && data.features.features) || [])) if (f.properties && f.properties.fotos) await subirFotosDe(f.properties);
  const r = JSON.parse(await api('guardarOperacion', JSON.stringify(data), !!it.forzar));
  data.id = r.id; data.version = r.version; data.modificadoPor = ME.nombre;
  await DB.set('op:' + r.id, data);
  if (op.id === r.id) {
    op.version = r.version; op.modificadoPor = ME.nombre;
    (op.capas || []).forEach(c => { if (cambios[c.id]) { c.id = cambios[c.id]; delete c.local; } });
    applyPermissions(); renderCapList();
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
    if (op.id === it.opId) { op.version = cur.version; op.modificadoPor = cur.modificadoPor; applyPermissions(); }
    toast(`«${it.data.nombre}» publicada ✓`, 3000);
    return true;
  } catch (e) { return false; }
}
/* Devuelve true si el envío ya puede salir de la cola y false si debe quedarse para reintentarlo. */
function resolverConflicto(it) {
  const copiarALibre = () => anexarALibre((it.data.features || {}).features || [], it.data.capas || []);
  const sinEspacio = () => { toast('No hay espacio en el móvil para copiar tus cambios al mapa libre: siguen pendientes', 8000); return false; };
  if (!esAdmin()) {
    return copiarALibre().then(ok => {
      if (!ok) return sinEspacio();
      toast('Tus cambios chocaban con otros más recientes. Los tienes copiados en tu mapa libre.', 8000);
      if (op.id === it.opId) abrir(op.id, true);
      return true;
    });
  }
  return new Promise(res => {
    modal(`<h3>Conflicto al sincronizar</h3><p>Otra persona publicó cambios en «${esc(it.data.nombre)}» a la vez que tú.</p>
      <button class="btn" id="kMia">Publicar mi versión</button><button class="btn sec" id="kSuya">Quedarme con la otra</button>
      <p class="muted">«Quedarme con la otra» descarta tus cambios en la operación, pero te los copia al mapa libre.</p>`);
    $('kMia').onclick = () => {
      closeModal(); it.forzar = true; if (ME) saveOutbox();   // si falla por cobertura, se reintenta ya como «publicar mi versión»
      enviarGuardado(it).then(() => res(true)).catch(async e => {
        if (!ME || esTemporal(e)) { toast('Tu versión se publicará al recuperar cobertura', 5000); res(false); }
        else res(await rescatarPendiente(it, e.message));
      });
    };
    $('kSuya').onclick = () => {
      closeModal();
      copiarALibre().then(ok => {
        if (!ok) { res(sinEspacio()); return; }
        if (op.id === it.opId) abrir(op.id, true); toast('Copiados a tu mapa libre'); res(true);
      });
    };
  });
}
function updateStatus() {
  const el = $('net'); if (!el) return;
  const n = outbox.length;
  const min = ultSyncOk ? Math.floor((Date.now() - ultSyncOk) / 60000) : -1;
  const hace = min < 1 ? '' : ` · sinc. hace ${min < 60 ? min + ' min' : Math.floor(min / 60) + ' h'}`;
  el.textContent = (online ? '' : '⚠ Sin conexión' + hace) + (n ? `${online ? '' : ' · '}⏳ ${n} pendiente${n > 1 ? 's' : ''}` : '');
  el.hidden = online && !n;
}

/* ===================== Mapa y capas de fondo ===================== */
const ign = (layer, fmt, svc) => L.tileLayer(
  `https://www.ign.es/wmts/${svc}?service=WMTS&request=GetTile&version=1.0.0&format=${fmt}&layer=${layer}` +
  `&tilematrixset=GoogleMapsCompatible&style=default&tilematrix={z}&tilerow={y}&tilecol={x}`,
  { maxZoom: 20, maxNativeZoom: 19, attribution: '© IGN / CNIG' });
// Teselas de elevación (Terrarium, AWS Open Data): altitudes, perfil de elevación y mapa de relieve (relieve.js)
const TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const bases = {
  'Mapa base IGN': ign('IGNBaseTodo', 'image/jpeg', 'ign-base'),
  'Ortofoto PNOA': ign('OI.OrthoimageCoverage', 'image/jpeg', 'pnoa-ma'),
  'Topográfico MTN (IGN)': ign('MTN', 'image/jpeg', 'mapa-raster'),
  'OpenTopoMap (curvas)': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, subdomains: 'abc', attribution: '© OpenTopoMap (CC-BY-SA)' })
};
const map = L.map('map', { zoomControl: true, layers: [bases['Mapa base IGN']] }).setView([40.42, -3.70], 9);
const TACTIL_APP = !!((window.matchMedia && matchMedia('(pointer: coarse)').matches) || L.Browser.mobile);
const TOQUE_PX = TACTIL_APP ? 22 : 8;   // margen para acertar líneas finas con el dedo
const canvasR = L.canvas({ padding: 0.3, tolerance: TACTIL_APP ? 10 : 3 });   // capas KML: también más fáciles de tocar
const drawn = L.featureGroup().addTo(map);       // dibujos de la operación
const propGroup = L.featureGroup().addTo(map);   // propuestas del personal
const borrGroup = L.featureGroup().addTo(map);   // mis dibujos sin publicar (privados, en este móvil)
const baseGroup = L.featureGroup().addTo(map);   // capa permanente
const posGroup = L.featureGroup();               // ubicaciones del personal clave
const gridGroup = L.layerGroup();
const layersCtl = L.control.layers(bases, {
  'Nombres y viales (sobre ortofoto)': ign('IGNBaseOrto', 'image/png', 'ign-base').setZIndex(4),
  'Cuadrícula UTM': gridGroup,
  'Capa permanente': baseGroup,
  'Propuestas': propGroup,
  'Mis dibujos sin publicar': borrGroup
}, { position: 'topright' }).addTo(map);
L.control.scale({ imperial: false }).addTo(map);
map.pm.setLang('es');

/* ===================== Estado de la operación ===================== */
let op = nuevaOp();
let isDirty = false, showLabels = true, pending = null;
function nuevaOp() { return { id: null, nombre: '', tipo: 'Incendio forestal', fecha: new Date().toISOString().slice(0, 10), notas: '', base: false, permiso: 'solo_admin', capas: [], version: 0 }; }
function setDirty(v) {
  if (v && !op.id && !op._nueva && ME) { clearTimeout(setDirty._t); setDirty._t = setTimeout(guardarLibre, 400); v = false; }
  if (v && op.id && ME) { clearTimeout(setDirty._c); setDirty._c = setTimeout(guardarCambiosLocales, 400); programarAutoPub(); }
  if (v) cambiosN++; else clearTimeout(autoPubT);
  isDirty = v; $('dirty').hidden = !v;
}
/* Copia automática en el móvil de los cambios aún sin publicar de una operación.
   Si la app se cierra (batería, llamada, el sistema la suspende), se recuperan al volver a abrir la operación. */
function cambiosKey(id) { return 'cambios:' + (ME ? ME.usuario : '') + ':' + (id || op.id || ''); }
function guardarCambiosLocales() {
  clearTimeout(setDirty._c);
  if (!isDirty || !op.id || !ME) return Promise.resolve(false);
  readForm();
  return DB.set(cambiosKey(), Object.assign({}, op, { features: toGeoJSON(), capas: (op.capas || []).map(c => Object.assign({}, c)), copiaHora: Date.now() }));
}
function borrarCambiosLocales(id) {
  clearTimeout(setDirty._c);
  return ME && (id || op.id) ? DB.del(cambiosKey(id)) : Promise.resolve();
}
function descartarCambios() { const p = borrarCambiosLocales(); setDirty(false); return p; }   // el usuario ha elegido descartarlos
/* Publicación automática: quien puede publicar en la operación no necesita pulsar «Guardar y publicar»;
   se publica sola cuando lleva 1 minuto sin cambios, o al pasar la app a segundo plano. */
const AUTO_PUB_MS = 60000;
let autoPubT = null, cambiosN = 0;
function programarAutoPub(ms = AUTO_PUB_MS) {
  clearTimeout(autoPubT);
  if (op.id && ME && puedeEditar()) autoPubT = setTimeout(autoPublicar, ms);
}
function ocupadoEditando() {   // no se publica a mitad de un dibujo, con un formulario abierto o con una herramienta activa
  if (pending || !$('modal').hidden || guardandoP || modoOcupado()) return true;
  let editando = false;
  drawn.eachLayer(l => { if (l.pm && typeof l.pm.enabled === 'function' && l.pm.enabled()) editando = true; });
  return editando;
}
function autoPublicar() {
  clearTimeout(autoPubT);
  if (!isDirty || !op.id || !ME || !puedeEditar()) return;
  if (ocupadoEditando()) { programarAutoPub(15000); return; }
  guardar(true).catch(() => programarAutoPub(120000));
}
function estadoPub(txt) { const el = $('pub'); if (el) { el.textContent = txt || ''; el.hidden = !txt; } }
function horaTxt(d) { d = d || new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { guardarCambiosLocales(); autoPublicar(); } });
window.addEventListener('pagehide', () => guardarCambiosLocales());
function esAdmin() { return ME && ME.rol === 'admin'; }
function esMando() { return ME && (ME.rol === 'admin' || ME.rol === 'mando'); }
function puedeEditar() { return !!ME && (!op.id || esAdmin() || op.permiso === 'libre'); }
function puedeProponer() { return !!ME && !!op.id && !puedeEditar(); }   // dibuja en su capa privada y solicita publicar
function kindOf(l) { return l instanceof L.Marker ? 'punto' : l instanceof L.Polygon ? 'area' : 'linea'; }
function catOf(l) { const p = l.feature.properties; return CATS[p.cat] || CATS[DEF_CAT[kindOf(l)]]; }
window.addEventListener('beforeunload', e => { if (isDirty) { e.preventDefault(); e.returnValue = ''; } });

function refreshTitle() {
  $('opName').firstChild.textContent = op.id ? (op.nombre || '(sin nombre)') : (op._nueva ? 'Operación nueva' : 'Mapa libre') + (op.nombre ? ' · ' + op.nombre : '');
  $('opMode').textContent = !ME ? '' : op._nueva ? 'Nueva · sin guardar' : !op.id ? 'Interno · solo en este dispositivo' : esAdmin() ? (op.id ? (op.id === ACTIVA ? 'Activa · ' : '') + 'v' + op.version : 'Sin guardar')
    : op.id ? (op.id === ACTIVA ? 'Activa · ' : '') + PERMISOS[op.permiso || 'solo_admin'] : '';
}

/* ===================== Permisos en la interfaz ===================== */
function applyPermissions() {
  try { map.pm.disableDraw(); map.pm.disableGlobalEditMode(); map.pm.disableGlobalRemovalMode(); map.pm.disableGlobalDragMode(); } catch (e) {}
  map.pm.removeControls();
  const base = { position: 'topleft', drawCircle: false, drawCircleMarker: false, drawText: false, cutPolygon: false, rotateMode: false };
  if (puedeEditar()) {
    map.pm.addControls(base);
    map.pm.setGlobalOptions({ layerGroup: drawn, snappable: true });
  } else if (puedeProponer()) {
    map.pm.addControls(Object.assign({}, base, { editMode: false, dragMode: false, removalMode: false }));
    map.pm.setGlobalOptions({ layerGroup: borrGroup, snappable: true });
  }
  document.querySelectorAll('.adm').forEach(e => e.hidden = !esAdmin());
  document.querySelectorAll('.mando').forEach(e => e.hidden = !esMando());
  $('tabPer').hidden = !op.id;
  if (!op.id && !$('panel').hidden && !$('tPer').hidden) openPanel('tOp');
  actualizarShareBar();
  document.querySelectorAll('.editor').forEach(e => e.hidden = !puedeEditar());
  ['opNombre', 'opTipo', 'opFecha', 'opNotas'].forEach(id => $(id).disabled = !esAdmin());
  $('btnGuardar').hidden = op.id ? !puedeEditar() : !esAdmin();
  $('btnGuardar').textContent = op.id ? 'Guardar y publicar' : 'Guardar como operación';
  $('btnNueva').hidden = !op.id && !op._nueva;
  $('btnRecargar').hidden = !op.id;
  $('autoInfo').hidden = !(op.id && puedeEditar());
  $('btnPreparar').hidden = !op.id;
  $('btnZonaSugerida').hidden = !(op.id && esAdmin());
  $('btnSugerida').hidden = !(op.id && op.descargaSugerida);
  $('libreInfo').hidden = !!op.id || !!op._nueva;
  $('opCampos').hidden = !op.id && !esAdmin();
  $('capaAdd').hidden = !(esAdmin() || !op.id);
  $('capaHelp').textContent = !op.id ? 'En el mapa libre la capa se queda solo en este dispositivo.' : 'La capa se guarda en Drive y queda unida a esta operación. Pulsa «Guardar y publicar» para que la vea el resto.';
  $('opInfo').textContent = !op.id ? '' :
    (esAdmin() ? '' : 'Tu modo: ' + PERMISOS[op.permiso || 'solo_admin'] + '. ') +
    (op.modificadoPor ? `Última versión (v${op.version}) de ${op.modificadoPor}.` : '');
  refreshTitle();
}

/* ===================== Estilo de elementos ===================== */
function markerIcon(cat, p, kind) {
  let t = cat.t;
  if (p.cat === 'unidad' && ABREV[p.unidad]) t = ABREV[p.unidad];
  const w = Math.max(28, t.length * 9 + 10);
  const cls = kind === 'prop' ? ' prop' : kind === 'base' ? ' ghost' : kind === 'borr' ? ' borr' : '';
  return L.divIcon({ className: '', html: `<div class="mk${cls}" style="background:${cat.c};width:${w}px">${esc(t)}</div>`, iconSize: [w, 28], iconAnchor: [w / 2, 14] });
}
function styleLayer(l) {
  const p = l.feature.properties, cat = catOf(l), kind = l._kind;
  if (p.reja && window.gisReja && !(l instanceof L.Marker)) { l.unbindTooltip(); gisReja.estilo(l); return; }
  if (l instanceof L.Marker) l.setIcon(markerIcon(cat, p, kind));
  else l.setStyle({
    color: kind === 'prop' ? '#ea580c' : cat.c, fillColor: cat.c, weight: kindOf(l) === 'linea' ? 4 : 3,
    opacity: kind === 'base' ? .7 : 1, fillOpacity: kind === 'prop' || kind === 'borr' ? .08 : .15,
    dashArray: kind === 'prop' ? '4 7' : kind === 'borr' ? '2 6' : cat.d || (kind === 'base' ? '6 4' : null)
  });
  l.unbindTooltip();
  const txt = kind === 'prop' ? '✎ ' + (p.nombre || cat.n) + ' (' + (l._prop ? l._prop.nombre : '') + ')' : kind === 'borr' ? '✏ ' + (p.nombre || cat.n) : p.nombre;
  if (showLabels && txt) {
    l.bindTooltip(esc(txt), { permanent: true, direction: l instanceof L.Marker ? 'right' : 'center', className: 'lbl', offset: l instanceof L.Marker ? [14, 0] : [0, 0] });
  }
}
function prepareLayer(l, kind) {
  l._kind = kind || 'main';
  l.feature = l.feature || { type: 'Feature', properties: {} };
  const p = l.feature.properties;
  Object.keys(p).forEach(k => { if (k[0] === '_') delete p[k]; });
  if (!p.cat || !CATS[p.cat] || CATS[p.cat].g !== kindOf(l)) p.cat = DEF_CAT[kindOf(l)];
  if (p.reja && kindOf(l) === 'area') p.cat = 'reja'; else if (p.cat === 'reja') p.cat = DEF_CAT[kindOf(l)];
  if (!p.unidad) p.unidad = '—';
  styleLayer(l);
  if (l._gisClick) l.off('click', l._gisClick);
  l._gisClick = ev => {
    if (map.pm.globalRemovalModeEnabled() || map.pm.globalEditModeEnabled()) return;
    L.DomEvent.stopPropagation(ev); openPopup(l, ev.latlng);
  };
  l.on('click', l._gisClick);
  if (l._kind === 'main') l.off('pm:edit pm:dragend').on('pm:edit pm:dragend', () => { setDirty(true); renderList(); });
  if (l._kind === 'borr') l.off('pm:edit pm:dragend').on('pm:edit pm:dragend', () => { guardarBorrador(); renderList(); });
  if (p.reja && window.gisReja) gisReja.preparar(l);
}

/* ===================== Tocar líneas finas con el dedo ===================== */
// Una línea de 3-4 px es casi imposible de acertar con el dedo. Si el toque no da en ningún elemento, se busca
// la línea (o el borde de un área) más cercana a menos de ~22 px y se abre su ficha como si se hubiera tocado.
let ultimoPopupT = 0;
map.on('popupopen', () => { ultimoPopupT = Date.now(); });
function modoOcupado() {   // herramientas activas (medir, dibujar, editar, zona sugerida…): el toque es para ellas
  const pm = map.pm, c = map.getContainer();
  return c.classList.contains('gis-herr') || c.style.cursor === 'crosshair' ||
    pm.globalDrawModeEnabled() || pm.globalEditModeEnabled() || pm.globalRemovalModeEnabled() || pm.globalDragModeEnabled() ||
    (pm.globalCutModeEnabled && pm.globalCutModeEnabled()) || (pm.globalRotateModeEnabled && pm.globalRotateModeEnabled());
}
function lineaMasCercana(pt) {
  let mejor = null, dMin = TOQUE_PX;
  const caja = L.bounds(pt.subtract([TOQUE_PX, TOQUE_PX]), pt.add([TOQUE_PX, TOQUE_PX]));
  const revisar = l => {
    if (l.eachLayer && !l.getLatLngs) { l.eachLayer(revisar); return; }   // grupos (geometrías múltiples de KML)
    if (!l.getLatLngs || !l._map || (l.options && l.options.interactive === false)) return;
    const b = l.getBounds(); if (!b.isValid()) return;
    const pb = L.bounds(map.latLngToContainerPoint(b.getNorthWest()), map.latLngToContainerPoint(b.getSouthEast()));
    if (!pb.intersects(caja)) return;
    const cerrada = l instanceof L.Polygon;
    let anillos = l.getLatLngs();
    if (!Array.isArray(anillos[0])) anillos = [anillos];
    else if (Array.isArray(anillos[0][0])) anillos = anillos.flat();
    anillos.forEach(r => {
      const px = r.map(ll => map.latLngToContainerPoint(ll)), n = cerrada ? px.length : px.length - 1;
      for (let i = 0; i < n; i++) {
        const a = px[i], b2 = px[(i + 1) % px.length], d = L.LineUtil.pointToSegmentDistance(pt, a, b2);
        if (d < dMin) { dMin = d; mejor = { l, p: L.LineUtil.closestPointOnSegment(pt, a, b2) }; }
      }
    });
  };
  const grupos = [drawn, propGroup, borrGroup, baseGroup].concat(Object.values(capaLayers)).filter(g => map.hasLayer(g));
  grupos.forEach(g => g.eachLayer(revisar));
  return mejor;
}
function resaltar(l) {
  if (!l.setStyle || l._resaltado) return;
  const w = l.options.weight || 3; l._resaltado = true;
  l.setStyle({ weight: w + 5 });
  setTimeout(() => { l._resaltado = false; if (l._map) l.setStyle({ weight: w }); }, 900);
}
map.on('click', e => {
  if (!e.containerPoint || modoOcupado() || Date.now() - ultimoPopupT < 400) return;
  const t = e.originalEvent && e.originalEvent.target;
  if (t && t.closest && t.closest('.leaflet-marker-icon, .leaflet-popup, .leaflet-control')) return;
  const m = lineaMasCercana(e.containerPoint);
  if (!m) return;
  const ll = map.containerPointToLatLng(m.p);
  m.l.fire('click', { latlng: ll, layerPoint: map.latLngToLayerPoint(ll), containerPoint: m.p, originalEvent: e.originalEvent });
  resaltar(m.l);
});

/* ===================== Medidas ===================== */
function firstRing(l) { let r = l.getLatLngs(); while (Array.isArray(r[0])) r = r[0]; return r; }
function geoArea(ll) {
  const R = 6378137, d = Math.PI / 180; let a = 0;
  for (let i = 0; i < ll.length; i++) { const p1 = ll[i], p2 = ll[(i + 1) % ll.length]; a += (p2.lng - p1.lng) * d * (2 + Math.sin(p1.lat * d) + Math.sin(p2.lat * d)); }
  return Math.abs(a * R * R / 2);
}
function lineLen(ll, closed) { let s = 0; for (let i = 1; i < ll.length; i++) s += ll[i - 1].distanceTo(ll[i]); if (closed && ll.length > 2) s += ll[ll.length - 1].distanceTo(ll[0]); return s; }
function fmtLen(m) { return m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m'; }
function fmtArea(m2) { return m2 >= 1e6 ? (m2 / 1e4).toFixed(1) + ' ha (' + (m2 / 1e6).toFixed(2) + ' km²)' : (m2 / 1e4).toFixed(2) + ' ha'; }
function measureTxt(l) {
  const k = kindOf(l);
  if (k === 'area') { const r = firstRing(l); return fmtArea(geoArea(r)) + ' · perímetro ' + fmtLen(lineLen(r, true)); }
  if (k === 'linea') return fmtLen(lineLen(firstRing(l), false));
  return '';
}

/* ===================== Popups ===================== */
function coordTable(ll) {
  const c = coordRows(ll);
  return (window.gisReja ? gisReja.filaFicha(ll) : '') + `<tr><td>MGRS</td><td class="mono">${c.mgrs}</td></tr><tr><td>UTM</td><td class="mono">${c.utm}</td></tr><tr><td>Lat, lon</td><td class="mono">${c.gd}</td></tr>` +
    `<tr><td>Altitud</td><td class="altv" data-lat="${ll.lat}" data-lng="${ll.lng}">…</td></tr>`;
}
function openPopup(l, at) {
  const p = l.feature.properties, cat = catOf(l), k = kindOf(l), kind = l._kind;
  const ll = k === 'punto' ? l.getLatLng() : at;
  let rows = `<tr><td>Tipo</td><td>${esc(cat.n)}</td></tr>`;
  if (p.unidad && p.unidad !== '—') rows += `<tr><td>Unidad</td><td>${esc(p.unidad)}</td></tr>`;
  if (p.reja && window.gisReja) rows += gisReja.filasPopup(l, ll);
  if (k !== 'punto') rows += `<tr><td>${k === 'area' ? 'Superficie' : 'Longitud'}</td><td>${measureTxt(l)}</td></tr>`;
  if (p.notas) rows += `<tr><td>Notas</td><td>${esc(p.notas).replace(/\n/g, '<br>')}</td></tr>`;
  if (p.origen) rows += `<tr><td>Capa</td><td>${esc(p.origen)}</td></tr>`;
  if (kind === 'prop' && l._prop) rows += `<tr><td>Propuesta</td><td>${esc(l._prop.nombre)} · ${hace(l._prop.fecha)}</td></tr>`;
  rows += coordTable(ll);
  const id = L.stamp(l);
  let btns = '';
  if (kind === 'main' && puedeEditar()) btns = `<button class="btn" onclick="editFeature(${id})">Editar datos</button><button class="btn del" onclick="deleteFeature(${id})">Borrar</button>`;
  if (kind === 'base') btns = '<div class="muted">Elemento de la capa permanente.</div>';
  if (kind === 'borr') btns = `<div class="muted">Solo lo ves tú. Solicita publicarlo para que lo vea toda la operación.</div>
    <button class="btn" onclick="publicarBorr(${id})">📤 Solicitar publicar</button><button class="btn sec" onclick="editBorr(${id})">Editar datos</button>
    <button class="btn sec" onclick="formaBorr(${id})">${l.pm && l.pm.enabled() ? 'Terminar forma' : 'Editar forma'}</button><button class="btn del" onclick="delBorr(${id})">Borrar</button>`;
  if (kind === 'prop' && l._prop) {
    if (esAdmin()) btns = `<button class="btn" onclick="aceptarProp('${l._prop.id}')">Aceptar</button><button class="btn del" onclick="quitarProp('${l._prop.id}', 'Rechazar')">Rechazar</button>`;
    else if (ME && l._prop.autor === ME.usuario) btns = `<button class="btn del" onclick="quitarProp('${l._prop.id}', 'Retirar')">Retirar mi propuesta</button>`;
  }
  if (k === 'punto') btns = irAHtml(ll) + btns;
  if (p.reja && window.gisReja) btns = gisReja.botonesPopup(l) + btns;
  if (k === 'linea') btns = `<button class="btn" style="background:#7c2d12" onclick="perfilDe(${id})">⛰ Perfil</button>` + btns;
  const _pop = L.popup({ maxWidth: 320 }).setLatLng(ll).setContent(`<div class="pop"><b>${esc(p.nombre || '(sin nombre)')}</b><table>${rows}</table>${fotosHtml(p.fotos)}${btns}</div>`).openOn(map);
  cargarThumbs(_pop.getElement());
}
function irAHtml(ll) {
  return `<a class="btn" style="background:#1d4ed8" href="https://www.google.com/maps/dir/?api=1&destination=${ll.lat.toFixed(6)},${ll.lng.toFixed(6)}&travelmode=driving" target="_blank" rel="noopener">🧭 Ir a</a>`;
}

/* ===================== Alta / edición de elementos ===================== */
function featureForm(l, isNew, isProp) {
  const p = l.feature.properties, k = kindOf(l);
  const opts = Object.entries(CATS).filter(([key, c]) => c.g === k && (key === 'reja') === !!p.reja).map(([key, c]) => `<option value="${key}" ${key === p.cat ? 'selected' : ''}>${esc(c.n)}</option>`).join('');
  const uopts = UNIDADES.map(u => `<option ${u === p.unidad ? 'selected' : ''}>${esc(u)}</option>`).join('');
  const med = k === 'punto' ? coordRows(l.getLatLng()).mgrs : measureTxt(l);
  const esBorr = isProp === 'borr'; if (esBorr) isProp = false;
  modal(`<h3>${isProp ? 'Nueva propuesta' : esBorr ? (isNew ? 'Nuevo dibujo (solo tuyo)' : 'Editar dibujo') : isNew ? 'Nuevo elemento' : 'Editar elemento'}</h3><div class="muted">${esc(med)}</div>
    ${isProp ? '<p class="muted">Se enviará al jefe de sección. Si la acepta, pasará al mapa de todos.</p>' : ''}${esBorr && isNew ? '<p class="muted">Se queda en tu móvil. Para que lo vea toda la operación, tócalo y pulsa «Solicitar publicar».</p>' : ''}
    <label>Tipo</label><select id="fCat">${opts}</select>
    <label>Nombre</label><input type="text" id="fNom" value="${esc(p.nombre || '')}" placeholder="Ej.: Sector 2 · Balsa La Jarosa · LD pista norte">
    <label>Unidad asignada</label><select id="fUni">${uopts}</select>
    <label>Notas</label><textarea id="fNot" placeholder="Cometido, medios, horarios, accesos…">${esc(p.notas || '')}</textarea>
    <label>Fotos</label><div id="fFotos" class="fotos"></div>
    <button type="button" class="btn sec" id="fAddFoto">📷 Añadir foto</button>
    <div style="margin-top:12px"><button class="btn" id="fOk">${isProp ? 'Enviar propuesta' : isNew ? 'Añadir' : 'Guardar'}</button><button class="btn sec" id="fNo">Cancelar</button></div>`);
  const renderFotos = () => {
    const box = $('fFotos'); if (!box) return;
    if (p.fotos) p.fotos = p.fotos.filter(fotoIdOk);
    box.innerHTML = (p.fotos || []).length ? p.fotos.map((id, i) => `<span class="fwrap"><img class="fthumb" data-foto="${esc(id)}" onclick="verFoto('${esc(id)}')"><button type="button" class="fdel" data-i="${i}">✕</button></span>`).join('') : '<span class="muted">Sin fotos</span>';
    cargarThumbs(box);
    box.querySelectorAll('.fdel').forEach(b => b.onclick = () => { p.fotos.splice(+b.dataset.i, 1); renderFotos(); });
  };
  renderFotos();
  $('fAddFoto').onclick = () => elegirFoto(async d => { await anadirFotoA(p, d); renderFotos(); });
  $('fOk').onclick = () => {
    p.cat = $('fCat').value; p.nombre = $('fNom').value.trim(); p.unidad = $('fUni').value; p.notas = $('fNot').value.trim();
    closeModal(); pending = null;
    if (isProp) {
      const f = l.toGeoJSON(); f.properties = Object.assign({}, p);
      propGroup.removeLayer(l);
      toast('Enviando propuesta…', 10000);
      api('enviarAportacion', op.id, JSON.stringify(f)).then(() => { toast('Propuesta enviada ✓'); propSig = ''; doSync(); })
        .catch(err => {
          if (err.offline) { enqueue({ tipo: 'aportacion', opId: op.id, feat: JSON.stringify(f) }); toast('Sin conexión: la propuesta se enviará al recuperar cobertura', 5000); }
          else toast('No se pudo enviar: ' + err.message, 5000);
        });
      return;
    }
    styleLayer(l);
    if (esBorr) guardarBorrador(); else setDirty(true);
    renderList();
  };
  $('fNo').onclick = () => { closeModal(); if (isNew) (isProp ? propGroup : esBorr ? borrGroup : drawn).removeLayer(l); pending = null; renderList(); };
}
window.editFeature = id => { const l = drawn.getLayer(id); if (l) { map.closePopup(); featureForm(l, false); } };
window.deleteFeature = id => {
  const l = drawn.getLayer(id); if (!l) return;
  confirmBox(`¿Borrar «${l.feature.properties.nombre || catOf(l).n}»?`, 'Borrar', () => { map.closePopup(); drawn.removeLayer(l); setDirty(true); renderList(); });
};

map.on('pm:create', e => {
  const l = e.layer;
  l.feature = { type: 'Feature', properties: { cat: DEF_CAT[kindOf(l)], unidad: '—' } };
  if (puedeEditar()) {
    if (!drawn.hasLayer(l)) drawn.addLayer(l);
    prepareLayer(l, 'main'); pending = l; featureForm(l, true, false);
  } else if (puedeProponer()) {
    if (!borrGroup.hasLayer(l)) borrGroup.addLayer(l);
    prepareLayer(l, 'borr'); pending = l; featureForm(l, true, 'borr');
  } else {
    map.removeLayer(l);
  }
});
map.on('pm:remove', e => { if (drawn.hasLayer(e.layer)) { drawn.removeLayer(e.layer); setDirty(true); renderList(); } });

/* ===================== Propuestas ===================== */
let propSig = '', propIdsVistos = null;
function renderAportaciones(list) {
  const sig = list.map(a => a.id).join(',');
  if (sig === propSig) return;
  propSig = sig;
  if (esAdmin() && propIdsVistos) {
    const nuevas = list.filter(a => !propIdsVistos.has(a.id));
    if (nuevas.length) toast(`📤 Solicitud de publicación de ${nuevas[0].nombre}${nuevas.length > 1 ? ` y ${nuevas.length - 1} más` : ''}`, 5000);
  }
  propIdsVistos = new Set(list.map(a => a.id));
  propGroup.eachLayer(l => { if (l !== pending) propGroup.removeLayer(l); });
  list.forEach(a => addFeatures([a.feature], propGroup, 'prop', a));
  renderList();
}
function findProp(id) { let r = null; propGroup.eachLayer(l => { if (l._prop && l._prop.id === id) r = l; }); return r; }
window.aceptarProp = id => {
  const l = findProp(id); if (!l) return;
  map.closePopup();
  const f = l.toGeoJSON(); f.properties = Object.assign({}, l.feature.properties);
  if (f.properties.notas !== undefined) f.properties.notas = (f.properties.notas ? f.properties.notas + '\n' : '') + `(Propuesto por ${l._prop.nombre})`;
  addFeatures([f], drawn, 'main');
  setDirty(true); renderList();
  guardar().then(() => api('borrarAportacion', id).catch(err => { if (err.offline) enqueue({ tipo: 'borrarApo', id }); else throw err; }))
    .then(() => { propGroup.removeLayer(l); propSig = ''; toast(online ? 'Propuesta aceptada y publicada ✓' : 'Propuesta aceptada (se publicará al recuperar cobertura)', 4000); doSync(); }).catch(() => {});
};
window.quitarProp = (id, verbo) => {
  confirmBox(`¿${verbo} la propuesta?`, verbo, () => {
    map.closePopup();
    const quitar = () => { const l = findProp(id); if (l) propGroup.removeLayer(l); renderList(); };
    api('borrarAportacion', id).then(() => { quitar(); propSig = ''; toast('Hecho'); doSync(); })
      .catch(err => { if (err.offline) { enqueue({ tipo: 'borrarApo', id }); quitar(); toast('Se aplicará al recuperar cobertura'); } else toast('Error: ' + err.message, 5000); });
  });
};

/* ===================== Lista de elementos ===================== */
function rowHtml(l, fn) {
  const p = l.feature.properties, c = catOf(l), m = measureTxt(l);
  return `<div class="row"><span class="sw" style="background:${c.c}"></span><div class="t" onclick="${fn}(${L.stamp(l)})"><div>${esc(p.nombre || '(sin nombre)')}</div>
    <small>${esc(c.n)}${p.unidad && p.unidad !== '—' ? ' · ' + esc(p.unidad) : ''}${m ? ' · ' + m : ''}${l._prop ? ' · de ' + esc(l._prop.nombre) : ''}</small></div></div>`;
}
function renderList() {
  const items = [], props = [], borrs = [];
  drawn.eachLayer(l => { if (l.feature) items.push(l); });
  borrGroup.eachLayer(l => { if (l.feature) borrs.push(l); });
  propGroup.eachLayer(l => { if (l._prop) props.push(l); });
  const order = Object.keys(CATS);
  items.sort((a, b) => order.indexOf(a.feature.properties.cat) - order.indexOf(b.feature.properties.cat) || (a.feature.properties.nombre || '').localeCompare(b.feature.properties.nombre || ''));
  let html = '';
  if (!items.length) html = `<p class="muted">${puedeEditar() ? 'Aún no hay elementos. Usa la barra de dibujo de la izquierda del mapa.' : 'Esta operación no tiene elementos todavía.'}</p>`;
  else {
    const byU = {};
    items.forEach(l => { const u = l.feature.properties.unidad || '—'; byU[u] = (byU[u] || 0) + 1; });
    html = '<p class="muted">' + Object.entries(byU).map(([u, n]) => `${u === '—' ? 'Sin asignar' : esc(u)}: ${n}`).join(' · ') + '</p>' + items.map(l => rowHtml(l, 'zoomTo')).join('');
  }
  if (borrs.length) html += `<h4>Mis dibujos sin publicar (${borrs.length})</h4>` + borrs.map(l => rowHtml(l, 'zoomBorr')).join('');
  if (props.length) html += `<h4>${esAdmin() ? 'Solicitudes de publicación' : 'Mis solicitudes pendientes'} (${props.length})</h4>` + props.map(l => rowHtml(l, 'zoomProp')).join('');
  $('elList').innerHTML = html;
}
function zoomLayer(l) {
  if (window.innerWidth < 700) $('panel').hidden = true;
  if (l instanceof L.Marker) map.setView(l.getLatLng(), Math.max(map.getZoom(), 15)); else map.fitBounds(l.getBounds(), { padding: [40, 40] });
  setTimeout(() => openPopup(l, l instanceof L.Marker ? l.getLatLng() : l.getBounds().getCenter()), 350);
}
window.zoomTo = id => { const l = drawn.getLayer(id); if (l) zoomLayer(l); };
window.zoomProp = id => { const l = propGroup.getLayer(id); if (l) zoomLayer(l); };
window.zoomBorr = id => { const l = borrGroup.getLayer(id); if (l) zoomLayer(l); };

/* ===================== Mis dibujos sin publicar (capa privada por operación) ===================== */
function borrKey() { return 'borrador:' + (ME ? ME.usuario : '') + ':' + (op.id || ''); }
function guardarBorrador() {
  if (!op.id || !ME) return;
  const fc = { type: 'FeatureCollection', features: [] };
  borrGroup.eachLayer(l => { if (l.feature) { const g = l.toGeoJSON(); g.properties = Object.assign({}, l.feature.properties); fc.features.push(g); } });
  DB.set(borrKey(), fc);
}
async function cargarBorrador() {
  borrGroup.clearLayers();
  if (!op.id || !ME) return;
  const id = op.id, fc = await DB.get(borrKey());
  if (op.id !== id || !fc) return;
  addFeatures(fc.features || [], borrGroup, 'borr');
  renderList();
}
window.editBorr = id => { const l = borrGroup.getLayer(id); if (l) { map.closePopup(); featureForm(l, false, 'borr'); } };
window.formaBorr = id => {
  const l = borrGroup.getLayer(id); if (!l || !l.pm) return;
  map.closePopup();
  if (l.pm.enabled()) { l.pm.disable(); guardarBorrador(); renderList(); toast('Forma guardada'); }
  else { l.pm.enable({ draggable: true }); toast('Arrastra los vértices. Toca el dibujo y pulsa «Terminar forma» al acabar.', 4500); }
};
window.delBorr = id => {
  const l = borrGroup.getLayer(id); if (!l) return;
  confirmBox(`¿Borrar «${l.feature.properties.nombre || catOf(l).n}»?`, 'Borrar', () => { map.closePopup(); borrGroup.removeLayer(l); guardarBorrador(); renderList(); });
};
// El servidor guarda cada solicitud en una celda (máx. ~45.000 caracteres). Un track largo no cabe: se simplifica
// el trazado lo justo (1 m, 2 m, 4 m…) hasta que entre, sin cambiar su forma a la vista.
const MAX_PROPUESTA = 44000;
function simplificarGeom(g, tol) {
  const lat0 = (() => { let c = g.coordinates; while (Array.isArray(c[0])) c = c[0]; return c[1] || 40; })();
  const kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
  const linea = (cs, cerrada) => {
    const pts = cs.map(c => { const p = L.point(c[0] * kx, c[1] * ky); p.c = c; return p; });
    const r = L.LineUtil.simplify(pts, tol).map(p => [+p.c[0].toFixed(6), +p.c[1].toFixed(6)]);
    if (cerrada) { if (r.length < 4) return cs; const a = r[0], b = r[r.length - 1]; if (a[0] !== b[0] || a[1] !== b[1]) r.push(a); }
    return r.length >= 2 ? r : cs;
  };
  const t = g.type, c = g.coordinates;
  if (t === 'LineString') return { type: t, coordinates: linea(c, false) };
  if (t === 'MultiLineString') return { type: t, coordinates: c.map(x => linea(x, false)) };
  if (t === 'Polygon') return { type: t, coordinates: c.map(x => linea(x, true)) };
  if (t === 'MultiPolygon') return { type: t, coordinates: c.map(p => p.map(x => linea(x, true))) };
  return g;
}
function jsonPropuesta(f) {
  let json = JSON.stringify(f);
  if (json.length <= MAX_PROPUESTA) return { json, tol: 0 };
  for (const tol of [0.5, 1, 2, 4, 8, 15, 30, 60]) {
    json = JSON.stringify(Object.assign({}, f, { geometry: simplificarGeom(f.geometry, tol) }));
    if (json.length <= MAX_PROPUESTA) return { json, tol };
  }
  return null;
}
window.publicarBorr = async id => {
  const l = borrGroup.getLayer(id); if (!l || !op.id) return;
  if (l.pm && l.pm.enabled()) l.pm.disable();
  map.closePopup();
  const f = l.toGeoJSON(); f.properties = Object.assign({}, l.feature.properties);
  const quitar = () => { borrGroup.removeLayer(l); guardarBorrador(); renderList(); };
  toast('Enviando solicitud…', 10000);
  try {
    await subirFotosDe(f.properties);
    const pj = jsonPropuesta(f);
    if (!pj) { toast('Este dibujo es demasiado grande para enviarlo como solicitud. Divídelo en partes.', 6000); return; }
    const aviso = pj.tol ? ` (trazado simplificado a ±${pj.tol} m para poder enviarlo)` : '';
    await api('enviarAportacion', op.id, pj.json);
    quitar(); toast('Solicitud enviada al jefe de sección ✓' + aviso, aviso ? 5000 : 2500); propSig = ''; doSync();
  } catch (err) {
    if (err.offline) { enqueue({ tipo: 'aportacion', opId: op.id, feat: (jsonPropuesta(f) || { json: JSON.stringify(f) }).json }); quitar(); toast('Sin conexión: la solicitud se enviará al recuperar cobertura', 5000); }
    else toast('No se pudo enviar: ' + err.message, 5000);
  }
};

/* ===================== Fotos de los marcadores ===================== */
const fotoCache = {};
async function fotoDataURL(id) {
  if (!id) return null;
  if (fotoCache[id]) return fotoCache[id];
  let d = await DB.get('foto:' + id);
  if (!d && String(id).indexOf('local_') !== 0) {
    try { d = await api('cargarFoto', id); if (d) DB.set('foto:' + id, d); } catch (e) { return null; }
  }
  if (d) fotoCache[id] = d;
  return d || null;
}
const fotoIdOk = id => /^[\w-]{1,120}$/.test(String(id));   // ids de Drive o local_…: nada más entra en el HTML
function fotosHtml(fotos) {
  fotos = (fotos || []).filter(fotoIdOk);
  if (!fotos.length) return '';
  return '<div class="fotos">' + fotos.map(id => `<img class="fthumb" data-foto="${esc(id)}" onclick="verFoto('${esc(id)}')">`).join('') + '</div>';
}
function cargarThumbs(scope) {
  (scope || document).querySelectorAll('img.fthumb[data-foto]').forEach(img => {
    if (img.dataset.cargada) return;
    img.dataset.cargada = '1';
    fotoDataURL(img.dataset.foto).then(d => { if (d) img.src = d; else { img.alt = '✕'; img.style.opacity = .5; } });
  });
}
function elegirFoto(cb) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => { const f = inp.files[0]; if (f) redimFoto(f, cb); };
  inp.click();
}
function redimFoto(file, cb) {
  const img = new Image();
  img.onload = () => {
    const max = 1600; let w = img.naturalWidth, h = img.naturalHeight;
    if (Math.max(w, h) > max) { const s = max / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); }
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(img.src);
    try { cb(c.toDataURL('image/jpeg', 0.7)); } catch (e) { toast('No se pudo procesar la foto', 4000); }
  };
  img.onerror = () => { URL.revokeObjectURL(img.src); toast('No se pudo leer la imagen', 4000); };
  img.src = URL.createObjectURL(file);
}
async function anadirFotoA(props, dataUrl) {
  if ((props.fotos || []).length >= 8) { toast('Máximo 8 fotos por marcador', 4000); return; }
  const id = 'local_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  await DB.set('foto:' + id, dataUrl);
  fotoCache[id] = dataUrl;
  props.fotos = props.fotos || [];
  props.fotos.push(id);
}
async function subirFotosDe(props) {
  if (!props || !props.fotos || !props.fotos.length) return;
  for (let i = 0; i < props.fotos.length; i++) {
    const id = props.fotos[i];
    if (String(id).indexOf('local_') !== 0) continue;
    const d = fotoCache[id] || await DB.get('foto:' + id);
    if (!d) { props.fotos.splice(i, 1); i--; continue; }
    const nid = await api('subirFoto', d);
    DB.set('foto:' + nid, d); fotoCache[nid] = d;
    props.fotos[i] = nid;
  }
  if (!props.fotos.length) delete props.fotos;
}
window.verFoto = async id => {
  const ov = $('fotoOverlay');
  ov.hidden = false;
  ov.innerHTML = '<div class="muted" style="color:#fff">Cargando foto…</div>';
  const d = await fotoDataURL(id);
  if (!d) { ov.hidden = true; ov.innerHTML = ''; toast('No se pudo cargar la foto', 4000); return; }
  ov.innerHTML = `<img src="${d}"><div class="fbtns"><a class="btn" href="${d}" download="foto.jpg">Descargar</a><button class="btn sec" id="fcerrar">Cerrar</button></div>`;
  $('fcerrar').onclick = e => { e.stopPropagation(); ov.hidden = true; ov.innerHTML = ''; };
};
document.getElementById('fotoOverlay').onclick = e => { if (e.target.id === 'fotoOverlay') { e.currentTarget.hidden = true; e.currentTarget.innerHTML = ''; } };

/* ===================== GeoJSON ↔ mapa ===================== */
function explode(f) {
  const g = f.geometry; if (!g) return [];
  const p = f.properties || {};
  const mk = (type, coordinates) => ({ type: 'Feature', properties: Object.assign({}, p), geometry: { type, coordinates } });
  if (g.type === 'MultiPoint') return g.coordinates.map(c => mk('Point', c));
  if (g.type === 'MultiLineString') return g.coordinates.map(c => mk('LineString', c));
  if (g.type === 'MultiPolygon') return g.coordinates.map(c => mk('Polygon', c));
  if (g.type === 'GeometryCollection') return g.geometries.flatMap(gg => explode({ type: 'Feature', properties: p, geometry: gg }));
  return [f];
}
function addFeatures(feats, group, kind, meta) {
  const opt = kind === 'main' || kind === 'borr' ? {} : { pmIgnore: true };
  feats.flatMap(explode).forEach(f => {
    L.geoJSON(f, Object.assign({ pointToLayer: (ft, ll) => L.marker(ll, opt) }, opt)).eachLayer(l => {
      l.feature = { type: 'Feature', properties: Object.assign({}, f.properties || {}) };
      if (meta) l._prop = meta;
      group.addLayer(l);
      prepareLayer(l, kind);
    });
  });
}
function toGeoJSON() {
  const fc = { type: 'FeatureCollection', features: [] };
  drawn.eachLayer(l => { if (l.feature) { const g = l.toGeoJSON(); g.properties = Object.assign({}, l.feature.properties); fc.features.push(g); } });
  return fc;
}

/* ===================== Capas importadas (solo lectura) ===================== */
const capaCache = {}, capaLayers = {}, capaVis = {};
function capaStyle(capa) {
  return {
    style: f => { const p = f.properties || {}; const c = capa.forzar ? capa.color : (p._stroke || capa.color);
      return { color: c, weight: 2.5, fillColor: capa.forzar ? capa.color : (p._fill || c), fillOpacity: p._fillOp != null && !capa.forzar ? p._fillOp : .12, renderer: canvasR }; },
    pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 6, color: '#fff', weight: 1.5, fillColor: capa.forzar ? capa.color : ((f.properties || {})._icon || capa.color), fillOpacity: 1, renderer: canvasR, pmIgnore: true })
  };
}
function buildCapa(capa) {
  if (capaLayers[capa.id]) map.removeLayer(capaLayers[capa.id]);
  const fc = capaCache[capa.id];
  const s = capaStyle(capa);
  const g = L.geoJSON(fc, {
    pmIgnore: true, renderer: canvasR, style: s.style, pointToLayer: s.pointToLayer,
    onEachFeature: (f, l) => l.on('click', ev => { L.DomEvent.stopPropagation(ev); popupCapa(f, capa, ev.latlng, l); })
  });
  capaLayers[capa.id] = g;
  if (capaVis[capa.id] !== false) g.addTo(map);
}
function popupCapa(f, capa, at, l) {
  const p = f.properties || {};
  const ll = l.getLatLng ? l.getLatLng() : at;
  const desc = (p.descripcion || '').slice(0, 600);
  const esLinea = l.getLatLngs && !(l instanceof L.Polygon);
  const cp = (l.getLatLng ? irAHtml(ll) : '') + (esLinea ? `<button class="btn" style="background:#7c2d12" onclick="perfilDe(${L.stamp(l)}, '${capa.id}')">⛰ Perfil</button>` : '') + (puedeEditar() || puedeProponer() ? `<button class="btn sec" onclick="copiarDeCapa('${capa.id}', ${L.stamp(l)})">Copiar a mis dibujos</button>` : '');
  L.popup({ maxWidth: 320 }).setLatLng(ll).setContent(`<div class="pop"><b>${esc(p.nombre || '(sin nombre)')}</b>
    <table><tr><td>Capa</td><td>${esc(capa.nombre)}${p.carpeta ? ' › ' + esc(p.carpeta) : ''}</td></tr>${coordTable(ll)}</table>
    ${desc ? `<div class="desc">${esc(desc)}</div>` : ''}${cp}</div>`).openOn(map);
}
window.copiarDeCapa = (capaId, stamp) => {
  const g = capaLayers[capaId]; const l = g && g.getLayer(stamp); if (!l) return;
  const f = l.toGeoJSON(); f.properties = { nombre: (l.feature.properties || {}).nombre || '', notas: '', unidad: '—' };
  if (puedeEditar()) { addFeatures([f], drawn, 'main'); setDirty(true); }
  else { addFeatures([f], borrGroup, 'borr'); guardarBorrador(); }
  renderList(); map.closePopup(); toast('Copiado a tus dibujos');
};
// Perfil de elevación de una línea (dibujo, track o línea de una capa KML)
function puntosDeLinea(l) {
  let ll = l.getLatLngs ? l.getLatLngs() : [];
  if (ll.length && Array.isArray(ll[0])) ll = ll.reduce((a, b) => (b.length > a.length ? b : a), []);   // multilínea: la parte más larga
  return ll;
}
window.perfilDe = (id, capaId) => {
  const grupos = capaId ? [capaLayers[capaId]] : [drawn, propGroup, borrGroup, baseGroup];
  let l = null;
  grupos.forEach(g => { if (!l && g) l = g.getLayer(id); });
  if (!l || !window.gisElev) return;
  gisElev.perfil(puntosDeLinea(l), ((l.feature || {}).properties || {}).nombre || 'Perfil de elevación');
};
function loadCapas() {
  Object.values(capaLayers).forEach(g => map.removeLayer(g));
  Object.keys(capaLayers).forEach(k => delete capaLayers[k]);
  renderCapList();
  const opId = op.id;
  (op.capas || []).forEach(async capa => {
    if (!capaCache[capa.id]) {
      // Una capa no cambia nunca: primero se busca en el móvil y luego en el servidor
      let fc = await DB.get('capa:' + capa.id);
      if (!fc && !capa.local) {
        try { fc = JSON.parse(await api('cargarCapa', capa.id)); DB.set('capa:' + capa.id, fc); }
        catch (err) { toast(err.offline ? `La capa «${capa.nombre}» no está descargada en el móvil` : `No se pudo cargar la capa «${capa.nombre}»: ${err.message}`, 5000); }
      }
      if (!fc) return;
      capaCache[capa.id] = fc;
    }
    if (op.id === opId && (op.capas || []).includes(capa)) { buildCapa(capa); renderCapList(); }
  });
}
function renderCapList() {
  const capas = op.capas || [];
  if (!capas.length) { $('capList').innerHTML = '<p class="muted">Esta operación no tiene capas importadas.</p>'; return; }
  $('capList').innerHTML = capas.map((c, i) => {
    const n = capaCache[c.id] ? capaCache[c.id].features.length + ' elementos' : 'cargando…';
    return `<div class="row"><input type="checkbox" ${capaVis[c.id] !== false ? 'checked' : ''} onchange="verCapa('${c.id}', this.checked)">
      <span class="sw" style="background:${c.color}"></span><div class="t" onclick="zoomCapa('${c.id}')"><div>${esc(c.nombre)}</div><small>${n}${c.forzar ? ' · color único' : ''}</small></div>
      ${esAdmin() || !op.id ? `<button class="btn sec sm" onclick="editCapa(${i})">✎</button>` : ''}</div>`;
  }).join('');
}
window.verCapa = (id, v) => { capaVis[id] = v; const g = capaLayers[id]; if (g) v ? g.addTo(map) : map.removeLayer(g); };
window.zoomCapa = id => { const g = capaLayers[id]; if (g && g.getLayers().length) { if (window.innerWidth < 700) $('panel').hidden = true; map.fitBounds(g.getBounds(), { padding: [30, 30] }); } };
window.editCapa = i => {
  const c = op.capas[i];
  const cols = CAPA_COLORES.map(x => `<option value="${x}" ${x === c.color ? 'selected' : ''} style="background:${x};color:#fff">${x}</option>`).join('');
  modal(`<h3>Capa</h3><label>Nombre</label><input type="text" id="cNom" value="${esc(c.nombre)}">
    <label>Color</label><select id="cCol">${cols}</select>
    <div class="chk"><input type="checkbox" id="cForz" ${c.forzar ? 'checked' : ''}><label for="cForz">Usar este color para todo (ignorar los colores del KML)</label></div>
    <button class="btn" id="cOk">Aplicar</button><button class="btn del" id="cDel">Quitar de la operación</button><button class="btn sec" onclick="closeModal()">Cancelar</button>`);
  $('cOk').onclick = () => { c.nombre = $('cNom').value.trim() || c.nombre; c.color = $('cCol').value; c.forzar = $('cForz').checked; closeModal(); if (capaCache[c.id]) buildCapa(c); renderCapList(); setDirty(true); };
  $('cDel').onclick = () => { closeModal(); if (capaLayers[c.id]) map.removeLayer(capaLayers[c.id]); op.capas.splice(i, 1); renderCapList(); setDirty(true); };
};
function nuevaCapa(feats, nombreArchivo) {
  const color = CAPA_COLORES[(op.capas || []).length % CAPA_COLORES.length];
  modal(`<h3>Nueva capa</h3><p class="muted">${feats.length} elementos leídos.</p><label>Nombre de la capa</label><input type="text" id="cNom" value="${esc(nombreArchivo.replace(/\.(kml|kmz|gpx|geojson|json)$/i, ''))}">
    <button class="btn" id="cOk">Subir capa</button><button class="btn sec" onclick="closeModal()">Cancelar</button>`);
  $('cOk').onclick = () => {
    const nombre = $('cNom').value.trim() || 'Capa';
    closeModal();
    const fc = { type: 'FeatureCollection', features: feats };
    op.capas = op.capas || [];
    const local = () => {
      const id = 'local_' + Date.now();
      capaCache[id] = fc; DB.set('capa:' + id, fc);
      const capa = { id, nombre, color, forzar: false, local: true };
      op.capas.push(capa); buildCapa(capa); renderCapList(); setDirty(true); zoomCapa(id);
      toast(op.id ? 'Sin conexión: capa guardada en el móvil. Se subirá al guardar con cobertura.' : 'Capa añadida al mapa libre', 4000);
    };
    if (!op.id) { local(); return; }
    toast('Subiendo capa…', 20000);
    api('subirCapa', nombre, JSON.stringify(fc)).then(id => {
      capaCache[id] = fc; DB.set('capa:' + id, fc);
      const capa = { id, nombre, color, forzar: false };
      op.capas = op.capas || []; op.capas.push(capa);
      buildCapa(capa); renderCapList(); setDirty(true);
      zoomCapa(id);
      toast('Capa añadida. Guarda y publica para que la vean los demás.', 4000);
    }).catch(err => { if (err.offline) local(); else toast('Error al subir la capa: ' + err.message, 6000); });
  };
}

/* ===================== Lectura de archivos KML / KMZ / GPX / GeoJSON ===================== */
function txtOf(el, tag) { const n = el.getElementsByTagName(tag)[0]; return n ? n.textContent.trim() : ''; }
function childTxt(el, tag) { for (const c of el.children) if (c.localName === tag) return c.textContent.trim(); return ''; }
function parseCs(t) { return t.trim().split(/\s+/).map(s => s.split(',').map(Number)).filter(c => c.length >= 2 && !isNaN(c[0]) && !isNaN(c[1])).map(c => [c[0], c[1]]); }
function feat(type, coordinates, props) { return { type: 'Feature', properties: Object.assign({}, props), geometry: { type, coordinates } }; }
function kmlCol(c) { c = (c || '').trim(); if (!/^[0-9a-fA-F]{8}$/.test(c)) return null; return { hex: '#' + c.slice(6, 8) + c.slice(4, 6) + c.slice(2, 4), op: parseInt(c.slice(0, 2), 16) / 255 }; }
function readStyle(s) {
  const r = {};
  const ls = s.getElementsByTagName('LineStyle')[0], ps = s.getElementsByTagName('PolyStyle')[0], is = s.getElementsByTagName('IconStyle')[0];
  if (ls) { const c = kmlCol(txtOf(ls, 'color')); if (c) r._stroke = c.hex; }
  if (ps) { const c = kmlCol(txtOf(ps, 'color')); if (c) { r._fill = c.hex; r._fillOp = Math.min(c.op, .5); } if (txtOf(ps, 'fill') === '0') r._fillOp = 0; }
  if (is) { const c = kmlCol(txtOf(is, 'color')); if (c) r._icon = c.hex; }
  return r;
}
function stripHtml(s) {
  if (!s) return '';
  const d = new DOMParser().parseFromString(s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li)>/gi, '\n'), 'text/html');
  return (d.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}
function parseKML(txt) {
  const xml = new DOMParser().parseFromString(txt, 'text/xml'), out = [], styles = {};
  if (xml.getElementsByTagName('parsererror').length) throw new Error('KML no válido');
  for (const s of xml.getElementsByTagName('Style')) { const id = s.getAttribute('id'); if (id) styles['#' + id] = readStyle(s); }
  for (const sm of xml.getElementsByTagName('StyleMap')) {
    const id = sm.getAttribute('id'); if (!id) continue;
    for (const p of sm.getElementsByTagName('Pair')) {
      if (txtOf(p, 'key') !== 'normal') continue;
      const inner = p.getElementsByTagName('Style')[0], su = txtOf(p, 'styleUrl');
      styles['#' + id] = inner ? readStyle(inner) : (su.includes('#') ? styles[su.slice(su.indexOf('#'))] : {}) || {};
    }
  }
  for (const pm of xml.getElementsByTagName('Placemark')) {
    const su = childTxt(pm, 'styleUrl');
    let st = {};
    for (const c of pm.children) if (c.localName === 'Style') st = readStyle(c);
    if (!Object.keys(st).length && su.includes('#')) st = styles[su.slice(su.indexOf('#'))] || {};
    const parent = pm.parentNode && pm.parentNode.localName === 'Folder' ? childTxt(pm.parentNode, 'name') : '';
    const props = Object.assign({ nombre: childTxt(pm, 'name'), descripcion: stripHtml(childTxt(pm, 'description')), carpeta: parent, unidad: '—' }, st);
    for (const d of pm.getElementsByTagName('Data')) {
      const k = d.getAttribute('name'), v = txtOf(d, 'value');
      if (k === 'cat' && CATS[v]) props.cat = v; if (k === 'unidad' && v) props.unidad = v; if (k === 'notas') props.notas = v;
    }
    if (props.notas === undefined) props.notas = props.descripcion;
    for (const p of pm.getElementsByTagName('Point')) { const c = parseCs(txtOf(p, 'coordinates')); if (c.length) out.push(feat('Point', c[0], props)); }
    for (const l of pm.getElementsByTagName('LineString')) { const c = parseCs(txtOf(l, 'coordinates')); if (c.length > 1) out.push(feat('LineString', c, props)); }
    for (const g of pm.getElementsByTagName('Polygon')) {
      const rings = [], ob = g.getElementsByTagName('outerBoundaryIs')[0];
      if (ob) rings.push(parseCs(txtOf(ob, 'coordinates')));
      for (const ib of g.getElementsByTagName('innerBoundaryIs')) rings.push(parseCs(txtOf(ib, 'coordinates')));
      if (rings.length && rings[0].length > 2) out.push(feat('Polygon', rings, props));
    }
  }
  return out;
}
function parseGPX(txt) {
  const xml = new DOMParser().parseFromString(txt, 'text/xml'), out = [];
  const pt = n => [parseFloat(n.getAttribute('lon')), parseFloat(n.getAttribute('lat'))];
  for (const w of xml.getElementsByTagName('wpt')) out.push(feat('Point', pt(w), { nombre: txtOf(w, 'name'), descripcion: txtOf(w, 'desc'), notas: txtOf(w, 'desc'), unidad: '—' }));
  for (const t of xml.getElementsByTagName('trk')) for (const s of t.getElementsByTagName('trkseg')) {
    const c = [...s.getElementsByTagName('trkpt')].map(pt); if (c.length > 1) out.push(feat('LineString', c, { nombre: txtOf(t, 'name') || 'Track', cat: 'itinerario', unidad: '—' }));
  }
  for (const r of xml.getElementsByTagName('rte')) {
    const c = [...r.getElementsByTagName('rtept')].map(pt); if (c.length > 1) out.push(feat('LineString', c, { nombre: txtOf(r, 'name') || 'Ruta', cat: 'itinerario', unidad: '—' }));
  }
  return out;
}
async function leerArchivo(file) {
  const name = file.name.toLowerCase();
  let feats;
  if (name.endsWith('.kmz')) {
    if (!window.JSZip) throw new Error('no se pudo cargar el lector de KMZ');
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const k = Object.keys(zip.files).find(n => n.toLowerCase().endsWith('.kml'));
    if (!k) throw new Error('el KMZ no contiene ningún KML');
    feats = parseKML(await zip.files[k].async('string'));
  } else {
    const txt = await file.text();
    if (name.endsWith('.kml')) feats = parseKML(txt);
    else if (name.endsWith('.gpx')) feats = parseGPX(txt);
    else {
      const j = JSON.parse(txt);
      feats = j.type === 'FeatureCollection' ? j.features : j.type === 'Feature' ? [j] : [{ type: 'Feature', properties: {}, geometry: j }];
      feats.forEach(f => { f.properties = f.properties || {}; if (!f.properties.nombre) f.properties.nombre = f.properties.name || f.properties.NOMBRE || ''; });
    }
  }
  return feats.flatMap(explode).filter(f => f.geometry);
}
let modoImport = 'capa';
$('fileIn').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const feats = await leerArchivo(file);
    if (!feats.length) { toast('No se encontraron elementos en el archivo', 4000); return; }
    if (modoImport === 'capa') { nuevaCapa(feats, file.name); return; }
    const before = drawn.getLayers().length;
    addFeatures(feats, drawn, 'main');
    setDirty(true); renderList();
    map.fitBounds(drawn.getBounds(), { padding: [40, 40], maxZoom: 16 });
    toast(`${drawn.getLayers().length - before} elementos importados`);
  } catch (err) { toast('No se pudo leer el archivo: ' + err.message, 5000); }
};

/* ===================== Operaciones ===================== */
function readForm() {
  if (!esAdmin()) return;
  op.nombre = $('opNombre').value.trim(); op.tipo = $('opTipo').value; op.fecha = $('opFecha').value; op.notas = $('opNotas').value;
  op.base = $('opBase').checked; op.permiso = $('opPermiso').value;
}
function writeForm() {
  $('opNombre').value = op.nombre || ''; $('opTipo').value = op.tipo || 'Otro'; $('opFecha').value = op.fecha || ''; $('opNotas').value = op.notas || '';
  $('opBase').checked = !!op.base; $('opPermiso').value = op.permiso === 'libre' ? 'libre' : 'solo_admin'; $('opActiva').checked = !!op.id && op.id === ACTIVA; $('opActiva').disabled = !op.id;
  refreshTitle();
}
['opNombre', 'opTipo', 'opFecha', 'opNotas', 'opBase', 'opPermiso'].forEach(id => $(id).addEventListener('change', () => { readForm(); refreshTitle(); setDirty(true); }));
$('opNombre').addEventListener('input', () => { readForm(); refreshTitle(); setDirty(true); });
$('opActiva').onchange = e => {
  if (!op.id) { e.target.checked = false; toast('Guarda la operación antes de activarla'); return; }
  const id = e.target.checked ? op.id : '';
  api('activarOperacion', id).then(() => { ACTIVA = id; refreshTitle(); toast(id ? 'Operación activa: se abrirá a todos al entrar' : 'Ya no hay operación activa'); })
    .catch(err => { e.target.checked = !e.target.checked; toast('Error: ' + err.message, 5000); });
};

let guardandoP = null;
// auto = true cuando lo lanza la publicación automática: sin avisos emergentes, el estado se ve en la barra superior
async function guardar(auto) {
  if (guardandoP) {
    if (auto) return;
    await guardandoP.catch(() => {});   // si ya se está publicando, se espera y se vuelve a publicar con lo último
  }
  const p = guardarYa(auto);
  guardandoP = p;
  try { return await p; } finally { if (guardandoP === p) guardandoP = null; }
}
async function guardarYa(auto) {
  readForm();
  if (!op.nombre) { toast('Ponle un nombre a la operación'); if (!auto) { openPanel('tOp'); $('opNombre').focus(); } throw new Error('sin nombre'); }
  const nueva = !op.id;
  const eraNuevaDraft = !!op._nueva;
  let n = cambiosN;   // si se sigue editando mientras se publica, esos cambios quedan pendientes para la siguiente vez
  const snapshot = () => { n = cambiosN; const d = Object.assign({}, op, { features: toGeoJSON(), capas: (op.capas || []).map(c => Object.assign({}, c)), vista: { c: map.getCenter(), z: map.getZoom() } }); delete d._nueva; return d; };
  const quedaPendiente = () => cambiosN !== n;
  if (auto) estadoPub('Publicando…'); else toast('Guardando…', 15000);
  try {
    if (!nueva && guardadoPendiente(op.id)) { const e = new Error('cola'); e.offline = true; throw e; }   // respeta el orden de la cola
    for (const l of drawn.getLayers()) if (l.feature && l.feature.properties && l.feature.properties.fotos) await subirFotosDe(l.feature.properties);
    await subirCapasDe(op.capas);
    const data = snapshot();
    const r = JSON.parse(await api('guardarOperacion', JSON.stringify(data), false));
    op.id = r.id; op.version = r.version; op.modificadoPor = ME.nombre; delete op._nueva;
    data.id = r.id; data.version = r.version; data.modificadoPor = ME.nombre;
    DB.set('op:' + r.id, data);
    if (nueva) { if (!eraNuevaDraft) DB.del(libreKey()); lsSet('gis_ultima', op.id); writeForm(); }
    if (quedaPendiente()) { setDirty(true); guardarCambiosLocales(); }
    else { if (!nueva) borrarCambiosLocales(op.id); setDirty(false); }
    applyPermissions(); renderCapList(); cargarBase();
    estadoPub('Publicado ' + horaTxt());
    if (!auto) toast('Guardado y publicado ✓');
  } catch (err) {
    const conflicto = /CONFLICTO/.test(err.message || '');
    if ((err.offline || conflicto) && !nueva) {
      // Sin cobertura: a la cola. Conflicto (otro publicó antes): también a la cola, que comprueba si ya estaba publicado,
      // pregunta qué hacer o lo copia al mapa libre
      const data = snapshot();
      await DB.set('op:' + op.id, data);
      enqueue({ tipo: 'guardar', opId: op.id, data });
      if (quedaPendiente()) { setDirty(true); guardarCambiosLocales(); }
      else { borrarCambiosLocales(op.id); setDirty(false); }
      applyPermissions(); estadoPub('');
      if (conflicto) { toast('Otra persona ha publicado cambios en esta operación a la vez que tú', 5000); flushOutbox(); }
      else {
        if (!auto) toast('Sin conexión: guardado en el móvil. Se publicará solo al recuperar cobertura.', 5000);
        if (online) setTimeout(doSync, 300);
      }
      return;
    }
    estadoPub('');
    if (err.offline) toast(eraNuevaDraft ? 'Para crear una operación nueva hace falta conexión. No cierres la app y vuelve a guardar con cobertura.'
      : 'Para crear una operación nueva hace falta conexión. Tu trabajo sigue guardado en el mapa libre.', 6000);
    else toast((auto ? 'No se pudo publicar automáticamente: ' : 'Error al guardar: ') + err.message, 7000);
    throw err;
  }
}
async function cargarOpDatos(id) {
  const pend = guardadoPendiente(id);
  if (pend) return { d: JSON.parse(JSON.stringify(pend.data)), local: true };
  try {
    const d = JSON.parse(await api('cargarOperacion', id));
    d.id = d.id || id;
    DB.set('op:' + id, d);
    return { d, local: false };
  } catch (e) {
    if (!e.offline) throw e;
    const d = await DB.get('op:' + id);
    if (!d) throw new Error('sin conexión y esta operación no está guardada en el móvil');
    return { d: JSON.parse(JSON.stringify(d)), local: true };
  }
}
function abrir(id, silent) {
  const go = () => cargarOpDatos(id).then(async ({ d, local }) => {
    const opId = d.id || id;
    // ¿Quedaron cambios sin publicar de esta operación (la app se cerró antes de publicarlos)?
    let copia = ME ? await DB.get(cambiosKey(opId)) : null, aviso = '';
    if (copia && (copia.version || 0) !== (d.version || 0)) {
      // Mientras tanto se publicó otra versión: no se mezclan; se copian al mapa libre
      if (await anexarALibre((copia.features || {}).features || [], copia.capas || [])) {
        await DB.del(cambiosKey(opId));
        aviso = 'Tenías cambios sin publicar, pero se ha publicado una versión más nueva. Tus cambios están copiados en tu mapa libre.';
      }
      copia = null;
    }
    const feats = copia ? ((copia.features || {}).features || []) : ((d.features && d.features.features) || []);
    delete d.features; delete d.vista_;
    const vista = d.vista; delete d.vista;
    if (pending) pending = null;
    drawn.clearLayers(); propGroup.clearLayers(); borrGroup.clearLayers(); propSig = ''; propIdsVistos = null;
    if (d.id !== op.id && opId !== op.id) { renderPosiciones([]); estadoPub(''); }
    if (!silent) map.closePopup();
    op = Object.assign(nuevaOp(), d, { id: opId });
    if (copia) {
      ['nombre', 'tipo', 'fecha', 'notas', 'base', 'permiso'].forEach(k => { if (copia[k] !== undefined) op[k] = copia[k]; });
      op.capas = (copia.capas || []).map(c => Object.assign({}, c));
      aviso = `Recuperados tus cambios sin publicar (de las ${horaTxt(new Date(copia.copiaHora || Date.now()))}).` +
        (puedeEditar() ? ' Se publicarán solos en un minuto.' : '');
    }
    writeForm();
    addFeatures(feats, drawn, 'main');
    setDirty(!!copia); applyPermissions(); renderList(); loadCapas(); cargarBase(); cargarBorrador();
    lsSet('gis_ultima', op.id);
    if (!silent) {
      if (drawn.getLayers().length) map.fitBounds(drawn.getBounds(), { padding: [40, 40], maxZoom: 16 });
      else if (vista) map.setView(vista.c, vista.z);
    }
    if (aviso) toast(aviso, 8000);
    else if (!silent) toast(local && !guardadoPendiente(op.id) ? `Sin conexión: versión guardada en el móvil (v${op.version})` : 'Operación abierta: ' + (op.nombre || ''), local ? 4000 : 2500);
    if (!latido()) doSync();   // al entrar en una operación tu posición se envía ya, en la misma sincronización
  }).catch(err => toast('No se pudo abrir: ' + err.message, 5000));
  if (isDirty && !silent) { confirmBox('Hay cambios sin guardar. ¿Abrir igualmente?', 'Abrir', () => descartarCambios().then(go)); return Promise.resolve(); }
  return go();
}
window.abrirOp = id => { abrir(id); if (window.innerWidth < 700) $('panel').hidden = true; };
function libreKey() { return 'libre:' + (ME ? ME.usuario : ''); }
function guardarLibre() {
  if (op.id || op._nueva || !ME) return;
  DB.set(libreKey(), { nombre: op.nombre, tipo: op.tipo, fecha: op.fecha, notas: op.notas, permiso: op.permiso, base: op.base,
    features: toGeoJSON(), capas: (op.capas || []).map(c => Object.assign({}, c)) });
}
async function anexarALibre(features, capas) {
  const d = (await DB.get(libreKey())) || {};
  d.features = d.features || { type: 'FeatureCollection', features: [] };
  d.features.features = (d.features.features || []).concat(features || []);
  d.capas = d.capas || [];
  for (const c of capas || []) if (!d.capas.some(x => x.id === c.id)) d.capas.push(Object.assign({}, c));
  const ok = await DB.set(libreKey(), d);
  if (ok && !op.id && !op._nueva) irALibre();
  return ok;
}
async function irALibre() {
  clearTimeout(autoPubT); estadoPub('');
  drawn.clearLayers(); propGroup.clearLayers(); borrGroup.clearLayers(); baseGroup.clearLayers(); map.closePopup(); propSig = ''; propIdsVistos = null; pending = null;
  Object.values(capaLayers).forEach(g => map.removeLayer(g));
  op = nuevaOp();
  renderPosiciones([]);
  let d = await DB.get(libreKey());
  const viejo = ME && lsGet('gis_libre_' + ME.usuario);   // migración desde la v2
  if (!d && viejo) {
    try {
      d = JSON.parse(viejo);
      for (const c of d.capas || []) { if (c.fc) await DB.set('capa:' + c.id, c.fc); delete c.fc; }
      await DB.set(libreKey(), d); lsDel('gis_libre_' + ME.usuario);
    } catch (e) { d = null; }
  }
  if (op.id) return;   // se abrió una operación mientras se cargaba
  if (d) {
    ['nombre', 'tipo', 'fecha', 'notas', 'permiso', 'base'].forEach(k => { if (d[k] !== undefined && d[k] !== null) op[k] = d[k]; });
    op.capas = (d.capas || []).map(c => Object.assign({}, c));
    addFeatures((d.features && d.features.features) || [], drawn, 'main');
  }
  lsSet('gis_ultima', '');
  writeForm(); isDirty = false; $('dirty').hidden = true;
  applyPermissions(); renderList(); loadCapas(); cargarBase();
}
function nueva() {
  const go = () => { irALibre(); toast('Mapa libre'); };
  isDirty ? confirmBox('Hay cambios sin guardar en la operación. ¿Ir al mapa libre igualmente?', 'Descartar cambios', () => descartarCambios().then(go)) : go();
}
window.irLibre = () => { nueva(); if (window.innerWidth < 700) $('panel').hidden = true; };
function crearNuevaOperacion() {
  if (!esAdmin()) { toast('Solo un administrador puede crear operaciones'); return; }
  const go = () => {
    drawn.clearLayers(); propGroup.clearLayers(); borrGroup.clearLayers(); baseGroup.clearLayers();
    map.closePopup(); propSig = ''; propIdsVistos = null; pending = null;
    op = nuevaOp(); op._nueva = true;   // borrador de operación nueva: NO toca el mapa libre
    renderPosiciones([]);
    isDirty = false; $('dirty').hidden = true;
    writeForm(); applyPermissions(); renderList(); loadCapas();
    openPanel('tOp'); setTimeout(() => $('opNombre').focus(), 60);
    toast('Operación nueva: ponle nombre, dibuja o importa, y pulsa «Guardar como operación»', 6000);
  };
  isDirty ? confirmBox('Hay cambios sin guardar. ¿Crear una operación nueva igualmente?', 'Crear nueva', () => descartarCambios().then(go)) : go();
}
window.nuevaOperacion = () => { crearNuevaOperacion(); if (window.innerWidth < 700) $('panel').hidden = false; };
function vaciarLibre() {
  confirmBox('¿Borrar todo lo dibujado y las capas del mapa libre?', 'Vaciar', () => {
    DB.del(libreKey()).then(() => { irALibre(); toast('Mapa libre vacío'); });
  });
}
window.borrarOp = (id, nombre) => {
  confirmBox(`¿Mandar «${nombre}» a la papelera de Drive?`, 'Mandar a la papelera', () => {
    api('eliminarOperacion', id).then(() => { toast('Enviada a la papelera'); if (op.id === id) { op.id = null; setDirty(true); } if (ACTIVA === id) ACTIVA = ''; listarOps(); cargarBase(); refreshTitle(); })
      .catch(err => toast('Error: ' + err.message, 5000));
  });
};
function listarOps() {
  let libre = (esAdmin() ? `<button class="btn" style="width:100%;margin:0 0 10px" onclick="nuevaOperacion()">➕ Nueva operación</button>` : '')
    + `<div class="row"><div class="t" onclick="irLibre()"><div>🗺 Mapa libre${!op.id && !op._nueva ? '<span class="tag g">abierto</span>' : ''}</div><small>Trabajo interno, sin operación · solo en este dispositivo</small></div></div><h4>Operaciones</h4>`;
  api('listarOperaciones').then(list => { DB.set('oplist', list); return list; }).catch(async err => {
    if (!err.offline) throw err;
    const list = ((await DB.get('oplist')) || []);
    const res = [];
    for (const o of list) if (await DB.get('op:' + o.id)) res.push(o);
    res._offline = true;
    return res;
  }).then(list => {
    if (list._offline) libre += '<p class="muted">Sin conexión: solo se muestran las operaciones guardadas en este móvil.</p>';
    if (!list.length) { $('opList').innerHTML = libre + '<p class="muted">No hay operaciones guardadas todavía.</p>'; return; }
    $('opList').innerHTML = libre + list.map(o => `<div class="row"><div class="t" onclick="abrirOp('${o.id}')"><div>${esc(o.nombre)}${o.id === ACTIVA ? '<span class="tag g">activa</span>' : ''}${o.base ? '<span class="tag">permanente</span>' : ''}</div>
      <small>${esc(o.tipo)}${o.fecha ? ' · ' + esc(o.fecha) : ''} · ${o.n} elementos</small></div>
      ${esAdmin() ? `<button class="btn sec sm" onclick="borrarOp('${o.id}', ${esc(JSON.stringify(o.nombre))})">🗑</button>` : ''}</div>`).join('');
  }).catch(err => { $('opList').textContent = 'Error: ' + err.message; });
}
function cargarBase() {
  // En modo libre (sin operación) no se muestran los dibujos de ninguna operación: el mapa queda limpio.
  if (!op.id) { baseGroup.clearLayers(); return; }
  const pintar = feats => { baseGroup.clearLayers(); addFeatures((feats || []).filter(f => (f.properties || {}).origen !== op.nombre), baseGroup, 'base'); };
  // Copia por operación para verla sin conexión (la del servidor depende de la operación abierta)
  const clave = 'base:' + op.id;
  api('cargarCapaBase', op.id).then(txt => { const f = JSON.parse(txt); pintar(f); DB.set(clave, f); DB.set('base', f); })
    .catch(async err => { if (err.offline) pintar((await DB.get(clave)) || (await DB.get('base'))); });
}

/* ===================== Exportar ===================== */
function kmlColor(hex, alpha) { const h = hex.replace('#', ''); return alpha + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2); }
function xmlEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c])); }
function buildKML() {
  const fc = toGeoJSON();
  const styles = Object.entries(CATS).map(([k, c]) => `<Style id="${k}"><IconStyle><color>${kmlColor(c.c, 'ff')}</color></IconStyle><LineStyle><color>${kmlColor(c.c, 'ff')}</color><width>3</width></LineStyle><PolyStyle><color>${kmlColor(c.c, '40')}</color></PolyStyle></Style>`).join('');
  const cs = arr => arr.map(c => c[0].toFixed(6) + ',' + c[1].toFixed(6)).join(' ');
  const ring = r => { const rr = r.slice(); const a = rr[0], b = rr[rr.length - 1]; if (a[0] !== b[0] || a[1] !== b[1]) rr.push(a); return `<LinearRing><coordinates>${cs(rr)}</coordinates></LinearRing>`; };
  const pms = fc.features.map(f => {
    const p = f.properties, g = f.geometry; let geom = '';
    if (g.type === 'Point') geom = `<Point><coordinates>${cs([g.coordinates])}</coordinates></Point>`;
    else if (g.type === 'LineString') geom = `<LineString><tessellate>1</tessellate><coordinates>${cs(g.coordinates)}</coordinates></LineString>`;
    else if (g.type === 'Polygon') geom = `<Polygon><outerBoundaryIs>${ring(g.coordinates[0])}</outerBoundaryIs>${g.coordinates.slice(1).map(r => `<innerBoundaryIs>${ring(r)}</innerBoundaryIs>`).join('')}</Polygon>`;
    const cat = CATS[p.cat] || {};
    const desc = [cat.n, p.unidad && p.unidad !== '—' ? 'Unidad: ' + p.unidad : '', p.notas].filter(Boolean).join('\n');
    const casillas = p.reja && window.gisReja ? gisReja.kmlCasillas(f) : '';
    return casillas + `<Placemark><name>${xmlEsc(p.nombre || cat.n || '')}</name><description>${xmlEsc(desc)}</description><styleUrl>#${p.cat}</styleUrl>
<ExtendedData><Data name="cat"><value>${xmlEsc(p.cat)}</value></Data><Data name="unidad"><value>${xmlEsc(p.unidad)}</value></Data><Data name="notas"><value>${xmlEsc(p.notas)}</value></Data></ExtendedData>${geom}</Placemark>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xmlEsc(op.nombre || 'Operación')}</name><description>${xmlEsc(op.notas || '')}</description>${styles}\n${pms}\n</Document></kml>`;
}
function exportar(ext) {
  readForm();
  if (!drawn.getLayers().length) { toast('No hay elementos que exportar'); return; }
  const nombre = (op.nombre || 'operacion').replace(/[\\/:*?"<>|]+/g, '_') + ' ' + new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', 'h');
  const content = ext === 'kml' ? buildKML() : JSON.stringify(toGeoJSON(), null, 1);
  const mime = ext === 'kml' ? 'application/vnd.google-earth.kml+xml' : 'application/geo+json';
  toast('Exportando…', 10000);
  api('exportarArchivo', nombre + '.' + ext, content, mime).then(url => {
    toast('Exportado ✓');
    modal(`<h3>Archivo creado en Drive</h3><p class="muted">${esc(nombre)}.${ext}<br>Carpeta «GIS SIEN 111/Exportaciones».</p><a class="btn" href="${esc(url)}" target="_blank">Abrir en Drive</a><button class="btn sec" onclick="closeModal()">Cerrar</button>`);
  }).catch(err => toast(err.offline ? 'Para exportar a Drive hace falta conexión' : 'Error: ' + err.message, 5000));
}

/* ===================== Cuadrícula UTM ===================== */
function drawGrid() {
  gridGroup.clearLayers();
  if (!map.hasLayer(gridGroup)) return;
  const z = map.getZoom(); if (z < 9) return;
  const step = z >= 12 ? 1000 : 10000;
  const b = map.getBounds(), c = map.getCenter(), zone = zoneFor(c.lat, c.lng), north = c.lat >= 0;
  const corners = [b.getSouthWest(), b.getNorthWest(), b.getNorthEast(), b.getSouthEast()].map(p => ll2utm(p.lat, p.lng, zone));
  const e0 = Math.floor(Math.min(...corners.map(u => u.e)) / step) * step, e1 = Math.ceil(Math.max(...corners.map(u => u.e)) / step) * step;
  const n0 = Math.floor(Math.min(...corners.map(u => u.n)) / step) * step, n1 = Math.ceil(Math.max(...corners.map(u => u.n)) / step) * step;
  if ((e1 - e0) / step > 120 || (n1 - n0) / step > 120) return;
  const st = v => ({ color: '#111', weight: v % (step * 10) === 0 ? 1.4 : .6, opacity: .55, interactive: false, pmIgnore: true });
  const seg = 8;
  for (let e = e0; e <= e1; e += step) {
    const pts = []; for (let i = 0; i <= seg; i++) { const q = utm2ll(zone, e, n0 + (n1 - n0) * i / seg, north); pts.push([q.lat, q.lon]); }
    gridGroup.addLayer(L.polyline(pts, st(e)));
  }
  for (let n = n0; n <= n1; n += step) {
    const pts = []; for (let i = 0; i <= seg; i++) { const q = utm2ll(zone, e0 + (e1 - e0) * i / seg, n, north); pts.push([q.lat, q.lon]); }
    gridGroup.addLayer(L.polyline(pts, st(n)));
  }
}
map.on('moveend overlayadd', drawGrid);

/* ===================== Coordenadas en pantalla e ir a coordenada ===================== */
let lastCoord = '';
function showCoords(ll, label) { const c = coordRows(ll); lastCoord = c.mgrs; const cas = window.gisReja ? gisReja.texto(ll) : '';
  $('coords').innerHTML = `<b>${label}</b>${cas ? ' ▦ <b>' + esc(cas) + '</b> ·' : ''} MGRS ${c.mgrs}<br>UTM ${c.utm} · ${c.gd}<span id="cAlt"></span>`; altCoords(ll); }
// Altitud del centro/cursor: se pide al dejar de mover el mapa (con el detalle acorde al zoom para no gastar datos)
let altT = null, altSeq = 0;
function altCoords(ll) {
  clearTimeout(altT);
  altT = setTimeout(() => {
    if (!window.gisElev) return;
    const s = ++altSeq, z = Math.max(11, Math.min(15, Math.round(map.getZoom()) + 2));
    gisElev.altitud(ll, z).then(a => { const el = $('cAlt'); if (s === altSeq && el && a != null) el.textContent = ` · ⛰ ${a} m`; });
  }, 400);
}
map.on('move', () => showCoords(map.getCenter(), 'Centro'));
map.on('mousemove', e => showCoords(e.latlng, 'Cursor'));
showCoords(map.getCenter(), 'Centro');
$('coords').onclick = () => {
  if (navigator.clipboard) navigator.clipboard.writeText(lastCoord).then(() => toast('Copiado: ' + lastCoord), () => toast(lastCoord, 4000));
  else toast(lastCoord, 4000);
};
let gotoMarker = null;
$('btnGoto').onclick = () => {
  const hayRejas = window.gisReja && (() => { let n = 0; [drawn, borrGroup, propGroup, baseGroup].forEach(g => g.eachLayer(l => { if (gisReja.esReja(l)) n++; })); return n; })();
  modal(`<h3>Ir a coordenada${hayRejas ? ' o casilla' : ''}</h3><p class="muted">${hayRejas ? 'Casilla del enrejillado (C4), ' : ''}MGRS (30T VK 40300 74257), UTM (30T 440300 4474257) o lat, lon (40.4168, -3.7038)</p>
    <input type="text" id="gIn" autocomplete="off"><button class="btn" id="gOk">Ir</button><button class="btn sec" onclick="closeModal()">Cancelar</button>`);
  const go = () => {
    const v = $('gIn').value;
    if (window.gisReja && gisReja.parse(v) && gisReja.ir(v)) { closeModal(); return; }
    const r = parseCoord($('gIn').value);
    if (!r || isNaN(r.lat) || isNaN(r.lon) || Math.abs(r.lat) > 90 || Math.abs(r.lon) > 180) { toast('Coordenada no reconocida'); return; }
    closeModal();
    const ll = L.latLng(r.lat, r.lon);
    if (gotoMarker) map.removeLayer(gotoMarker);
    const add = '<br>' + irAHtml(ll) + (puedeEditar() || puedeProponer() ? '<button class="btn" onclick="ptoAqui()">Añadir punto aquí</button>' : '');
    gotoMarker = L.circleMarker(ll, { radius: 9, color: '#e11d48', weight: 3, fillOpacity: .2, pmIgnore: true }).addTo(map)
      .bindPopup(`<div class="pop"><b>Coordenada buscada</b><span class="mono">${coordRows(ll).mgrs}</span>${add}</div>`);
    map.setView(ll, Math.max(map.getZoom(), 15));
    gotoMarker.openPopup();
  };
  $('gOk').onclick = go;
  $('gIn').onkeydown = e => { if (e.key === 'Enter') go(); };
  setTimeout(() => $('gIn').focus(), 50);
};
window.ptoAqui = () => {
  if (!gotoMarker) return;
  const l = L.marker(gotoMarker.getLatLng()); map.removeLayer(gotoMarker); gotoMarker = null;
  l.feature = { type: 'Feature', properties: { cat: 'punto', unidad: '—' } };
  if (puedeEditar()) { drawn.addLayer(l); prepareLayer(l, 'main'); pending = l; featureForm(l, true, false); }
  else { borrGroup.addLayer(l); prepareLayer(l, 'borr'); pending = l; featureForm(l, true, 'borr'); }
};

/* ===================== GPS propio y compartir ubicación ===================== */
// Con la app a la vista el GPS va en continuo y sin posiciones viejas (maximumAge 0): tu punto se mueve al instante.
// Al ocultar la app (bloquear el móvil, cambiar de app) se apaga para no gastar batería y se reanuda al volver.
let watchId = null, myPos = null, myFix = null, me = null, meAcc = null, centrarAlFix = false, pendingPos = null, lastSent = null, seguir = false;
const GPS_OPC = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 };
function startWatch() {
  if (watchId !== null || document.hidden) return;
  if (!navigator.geolocation) { toast('Este navegador no da ubicación'); return; }
  watchId = navigator.geolocation.watchPosition(onFix, onFixErr, GPS_OPC);
}
function stopWatch() { if (watchId !== null) navigator.geolocation.clearWatch(watchId); watchId = null; }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopWatch();
  else if (ME) { startWatch(); setTimeout(latido, 1500); }
});
function colorPrecision(acc) { return acc <= 15 ? '#2563eb' : acc <= 50 ? '#f59e0b' : '#dc2626'; }
function popupYo() {
  const f = myFix; if (!f) return;
  const c = f.c || {};
  const filas = `<tr><td>Precisión</td><td>±${Math.round(f.acc)} m</td></tr>` +
    (c.speed != null && c.speed > 0.5 ? `<tr><td>Velocidad</td><td>${(c.speed * 3.6).toFixed(1)} km/h</td></tr>` : '') +
    (c.altitude != null ? `<tr><td>Altitud GPS</td><td>${Math.round(c.altitude)} m${c.altitudeAccuracy ? ' (±' + Math.round(c.altitudeAccuracy) + ' m)' : ''}</td></tr>` : '');
  const r = rumboActual();
  const ori = r ? `<tr><td>${r.tipo === 'brujula' ? 'Orientación' : 'Rumbo (marcha)'}</td><td><b>${Math.round(r.h)}°</b> · ${Math.round(r.h * 6400 / 360)} mils${r.tipo === 'brujula' ? ' (magnético)' : ''}</td></tr>` : '';
  L.popup().setLatLng(f.ll).setContent(`<div class="pop"><b>Mi posición</b><table>${ori}${filas}${coordTable(f.ll)}</table></div>`).openOn(map);
}
function onFix(p, forzar) {
  const c = p.coords, ll = L.latLng(c.latitude, c.longitude), acc = c.accuracy || 999, t = p.timestamp || Date.now();
  if (myFix) {
    if (t < myFix.t) return;   // llega tarde: ya hay una posición más reciente
    // Filtro de saltos: un fix mucho peor que el anterior, poco después y dentro de su propio error, no mueve el punto
    if (forzar !== true && acc > Math.max(35, myFix.acc * 2.5) && t - myFix.t < 25000 && ll.distanceTo(myFix.ll) < acc) return;
  }
  const rumbo = c.heading != null && !isNaN(c.heading) && (c.speed || 0) > 0.8 ? c.heading : null;
  myFix = { ll, acc, t, c: { speed: c.speed, altitude: c.altitude, altitudeAccuracy: c.altitudeAccuracy }, rumbo };
  myPos = ll;
  const col = colorPrecision(acc);
  if (!me) {
    meAcc = L.circle(ll, { radius: acc, color: col, weight: 1, fillOpacity: .1, interactive: false, pmIgnore: true }).addTo(map);
    me = L.marker(ll, { icon: L.divIcon({ className: 'yo', html: '<div class="yo-c"></div><div class="yo-r"></div><div class="yo-d"></div>', iconSize: [30, 30], iconAnchor: [15, 15] }),
      zIndexOffset: 900, pmIgnore: true, keyboard: false }).addTo(map).on('click', popupYo);
  } else { me.setLatLng(ll); meAcc.setLatLng(ll).setRadius(acc).setStyle({ color: col }); }
  const el = me.getElement();
  if (el) { const d = el.querySelector('.yo-d'); if (d) d.style.background = col; }
  pintarRumbo();
  if (centrarAlFix) { map.setView(ll, Math.max(map.getZoom(), 16)); centrarAlFix = false; }
  else if (seguir) map.panTo(ll, { animate: true, duration: 0.5 });
  gpsError = false;
  actualizarShareBar();
  enviarSiToca(ll, acc, t, forzar === true);
}
// Envío al servidor: al moverte (más de ~10 m), si mejora mucho la precisión, o como mínimo cada minuto
function enviarSiToca(ll, acc, t, forzar) {
  if (!ME || !ME.ubicacion || !op.id) return;
  const now = Date.now(), dt = lastSent && lastSent.op === op.id ? now - lastSent.t : Infinity;
  const mov = lastSent ? ll.distanceTo(lastSent.ll) : Infinity;
  const mejora = lastSent && lastSent.acc > 30 && acc < lastSent.acc / 2;
  if (forzar || dt > 60000 || (mov > Math.max(10, acc * 0.8) && dt > 12000) || (mejora && dt > 6000)) {
    pendingPos = { lat: ll.lat, lon: ll.lng, acc: Math.round(acc), t, opId: op.id };
    lastSent = { ll, t: now, op: op.id, acc };
    doSync();
  }
}
let gpsError = false;
function actualizarShareBar() {
  const bar = $('shareBar');
  if (!ME || !ME.ubicacion) { bar.hidden = true; return; }
  bar.hidden = false;
  if (gpsError) return;
  bar.classList.toggle('err', false);
  bar.classList.toggle('pausa', !op.id);
  const gps = myFix ? ` · GPS ±${Math.round(myFix.acc)} m` : ' · buscando GPS…';
  bar.textContent = op.id ? `📡 Compartiendo ubicación en «${op.nombre || 'la operación'}»${gps}`
    : `⏸ Ubicación en pausa (solo se comparte en una operación)${gps}`;
}
function onFixErr(e) {
  if (e && e.code === 3) return;   // tiempo agotado: el GPS sigue intentándolo solo
  if (ME && ME.ubicacion) {
    gpsError = true; $('shareBar').classList.add('err');
    $('shareBar').textContent = e && e.code === 1 ? '⚠ Sin permiso de ubicación: actívalo para esta app en los ajustes del móvil'
      : '⚠ No se puede obtener tu ubicación (' + (e && e.message || 'GPS sin señal') + ')';
  }
  if (centrarAlFix) { toast('Ubicación no disponible: ' + (e && e.message || ''), 5000); centrarAlFix = false; }
}
/* ---- Brújula: hacia dónde apunta el móvil (cono azul sobre tu posición) ---- */
// Parado o andando se usa la brújula; en vehículo (más de ~11 km/h) el rumbo del GPS, porque el metal del coche
// desvía la brújula. En iPhone hay que dar permiso una vez (se pide al tocar ◎).
let brujula = null, brujulaT = 0, brujulaAcc = null, brujulaOn = false, brujulaRaf = 0, avisoCalibrar = false;
function anguloPantalla() {
  if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
  return typeof window.orientation === 'number' ? window.orientation : 0;
}
function onOrient(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) { h = e.webkitCompassHeading; brujulaAcc = e.webkitCompassAccuracy; }
  else if (e.absolute && e.alpha != null) h = 360 - e.alpha;
  if (h == null || isNaN(h)) return;
  h = (h + anguloPantalla() + 360) % 360;
  if (brujula == null || Date.now() - brujulaT > 2000) brujula = h;
  else { const d = ((h - brujula + 540) % 360) - 180; brujula = (brujula + d * 0.3 + 360) % 360; }   // suavizado (sin temblores)
  brujulaT = Date.now();
  if (!avisoCalibrar && brujulaAcc != null && (brujulaAcc < 0 || brujulaAcc > 30)) { avisoCalibrar = true; toast('La brújula está poco precisa: mueve el móvil dibujando un 8 en el aire para calibrarla', 6000); }
  if (!brujulaRaf) brujulaRaf = setTimeout(() => requestAnimationFrame(() => { brujulaRaf = 0; pintarRumbo(); }), 80);   // ~12 veces/s: suave y sin gastar batería de más
}
function iniciarBrujula(desdeGesto) {
  const DOE = window.DeviceOrientationEvent;
  if (brujulaOn || !DOE) return;
  const escuchar = () => {
    if (brujulaOn) return; brujulaOn = true;
    if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', onOrient);
    else window.addEventListener('deviceorientation', onOrient);
  };
  if (typeof DOE.requestPermission === 'function') {   // iPhone: el permiso solo se puede pedir al tocar algo
    if (!desdeGesto) return;
    DOE.requestPermission().then(r => { if (r === 'granted') { escuchar(); lsSet('gis_brujula', '1'); } }).catch(() => {});
  } else escuchar();
}
// Donde el navegador exige un toque para dar la brújula: arranca sola con el primer toque en la app.
// En iPhone eso mostraría la pregunta de permiso en cualquier toque, así que la primera vez se pide al tocar ◎.
const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function' && (!esIOS || lsGet('gis_brujula') === '1')) {
  const primerToque = () => { document.removeEventListener('touchend', primerToque, true); document.removeEventListener('click', primerToque, true); iniciarBrujula(true); };
  document.addEventListener('touchend', primerToque, true); document.addEventListener('click', primerToque, true);
}
function rumboActual() {
  const f = myFix, vel = f && f.c ? f.c.speed || 0 : 0;
  if (f && f.rumbo != null && vel > 3) return { h: f.rumbo, tipo: 'gps' };
  if (brujula != null && Date.now() - brujulaT < 3000) return { h: brujula, tipo: 'brujula' };
  if (f && f.rumbo != null && Date.now() - f.t < 10000) return { h: f.rumbo, tipo: 'gps' };
  return null;
}
function pintarRumbo() {
  const el = me && me.getElement(); if (!el) return;
  const r = rumboActual(), cono = el.querySelector('.yo-c'), fl = el.querySelector('.yo-r');
  if (cono) { cono.style.display = r && r.tipo === 'brujula' ? '' : 'none'; if (r && r.tipo === 'brujula') cono.style.transform = `rotate(${r.h}deg)`; }
  if (fl) { fl.style.display = r && r.tipo === 'gps' ? '' : 'none'; if (r && r.tipo === 'gps') fl.style.transform = `rotate(${r.h}deg)`; }
}
setInterval(pintarRumbo, 3000);   // si la brújula deja de dar datos, el cono desaparece
// Latido: quieto, el GPS apenas manda posiciones; cada minuto se envía la última (o se pide una nueva)
function latido() {   // devuelve true si ha lanzado ya una sincronización con tu posición
  if (!ME || !ME.ubicacion || !op.id || document.hidden || !navigator.geolocation) return false;
  if (lastSent && lastSent.op === op.id && Date.now() - lastSent.t < 55000) return false;
  if (myFix && Date.now() - myFix.t < 30000) { enviarSiToca(myFix.ll, myFix.acc, Date.now(), true); return true; }
  navigator.geolocation.getCurrentPosition(p => onFix(p, true), () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 25000 });
  return false;
}
setInterval(latido, 15000);
function marcarSeguir() { const b = $('btnLocate'); b.classList.toggle('seguir', seguir); b.title = seguir ? 'Siguiendo tu posición · toca para dejar de seguir' : 'Mi posición'; }
$('btnLocate').onclick = () => {
  startWatch(); iniciarBrujula(true);
  if (!myPos) { centrarAlFix = true; seguir = true; marcarSeguir(); toast('Buscando posición…'); return; }
  seguir = !seguir; marcarSeguir();
  if (seguir) { map.setView(myPos, Math.max(map.getZoom(), 16)); toast('Siguiendo tu posición · mueve el mapa para dejar de seguir', 2500); }
};
map.on('dragstart', () => { if (seguir) { seguir = false; marcarSeguir(); } });

/* ===================== Personal clave en el mapa ===================== */
let posData = [], posAhora = Date.now(), posSkew = 0;   // posSkew: hora servidor − hora móvil
/* Empleo a partir del nombre («Tte. Guereñu», «Sgto. 1º Pérez», «Cb1 López»…): color del icono en el mapa.
   Rojo: oficiales y suboficiales (teniente, brigada, sargento primero…). Gris: tropa (cabo primero, cabo, soldado). */
const COLOR_EMPLEO = { mando: '#dc2626', tropa: '#6b7280', otro: '#2563eb' };
const EMPLEOS = [   // el orden importa: «cabo primero» antes que «cabo», «sargento primero» antes que «sargento»
  [/^(teniente coronel|tte coronel|tcol|coronel|col|comandante|cte|capitan|cap|teniente|tte|alferez|alf)\b/, 'mando'],
  [/^(brigada|brig|bg)\b/, 'mando'],
  [/^(sargento primero|sargento 1|sgto ?1|sgt ?1|sg ?1)\b/, 'mando'],
  [/^(sargento|sgto|sgt)\b/, 'mando'],
  [/^(cabo primero|cabo ?1|cbo ?1|cb ?1)\b/, 'tropa'],
  [/^(cabo|cbo|cb)\b/, 'tropa'],
  [/^(soldado|sdo|sold)\b/, 'tropa']
];
function empleoDe(nombre) {
  const tokens = String(nombre || '').split(/[\s.]+/).filter(Boolean);
  const norm = tokens.map(t => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[ºª°]/g, '')).join(' ');
  for (const [re, grupo] of EMPLEOS) {
    const m = norm.match(re);
    if (m) return { grupo, resto: tokens.slice(m[0].trim().split(' ').length).join(' ') };
  }
  return { grupo: 'otro', resto: tokens.join(' ') };
}
function iniciales(n) { return empleoDe(n).resto.split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase(); }
let posFiltro = (() => { try { return JSON.parse(lsGet('gis_posfiltro')) || { modo: 'todos', sel: {} }; } catch (e) { return { modo: 'todos', sel: {} }; } })();
function posVisible(p) {
  if (posFiltro.modo === 'mandos') return p.rol === 'mando' || p.rol === 'admin';
  if (posFiltro.modo === 'pers') return !!posFiltro.sel[p.usuario];
  return true;
}
function guardarFiltro() { lsSet('gis_posfiltro', JSON.stringify(posFiltro)); }
window.filtroPos = modo => {
  if (modo === 'pers' && posFiltro.modo !== 'pers') {   // al pasar a personalizado se parte de lo que se veía
    const sel = {}; posData.forEach(p => { if (posVisible(p)) sel[p.usuario] = true; });
    posFiltro.sel = Object.keys(posFiltro.sel).length ? posFiltro.sel : sel;
  }
  posFiltro.modo = modo; guardarFiltro(); renderPosiciones(posData);
};
window.togglePersona = (usuario, on) => { posFiltro.sel[usuario] = on; guardarFiltro(); renderPosiciones(posData); };
function renderPosiciones(list, ahora) {
  if (!op.id) list = [];   // fuera de una operación no se muestra a nadie
  if (ahora) posSkew = ahora - Date.now();
  posData = list; posAhora = Date.now() + posSkew;
  posGroup.clearLayers();
  list.filter(p => p.lat != null && posVisible(p)).forEach(p => {
    const viejo = posAhora - p.t > 10 * 60000;
    // Color por empleo; sin nombre al lado para no llenar la pantalla (tocando el icono se ve todo).
    // Más de 10 min sin actualizar: el icono se ve apagado y con borde discontinuo.
    const col = COLOR_EMPLEO[empleoDe(p.nombre).grupo];
    const m = L.marker([p.lat, p.lon], { pmIgnore: true, icon: L.divIcon({ className: '', html: `<div class="per${viejo ? ' viejo' : ''}" style="background:${col}"><span>${esc(iniciales(p.nombre))}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 30] }) });
    m.on('click', () => L.popup().setLatLng(m.getLatLng()).setContent(`<div class="pop"><b>${esc(p.nombre)}</b><table><tr><td>Unidad</td><td>${esc(p.unidad)}</td></tr>
      <tr><td>Actualizado</td><td>${hace(p.t, posAhora)}</td></tr><tr><td>Precisión</td><td>±${p.acc} m</td></tr>${coordTable(m.getLatLng())}</table>${irAHtml(m.getLatLng())}</div>`).openOn(map));
    posGroup.addLayer(m);
  });
  if (!$('tPer').hidden) renderPersonal();
}
function renderPersonal() {
  document.querySelectorAll('#perFiltros button').forEach(b => b.classList.toggle('on', b.dataset.f === posFiltro.modo));
  if (!posData.length) { $('perList').innerHTML = '<p class="muted">No hay nadie marcado para compartir ubicación.</p>'; return; }
  const pers = posFiltro.modo === 'pers';
  const n = posData.filter(p => posVisible(p)).length;
  $('perList').innerHTML = `<p class="muted">En el mapa: ${n} de ${posData.length}${pers ? ' · activa o desactiva a cada persona' : ''}</p>` + posData.map((p, i) => {
    const viejo = !p.t || posAhora - p.t > 10 * 60000, vis = posVisible(p);
    return `<div class="row"><span class="sw" style="background:${COLOR_EMPLEO[empleoDe(p.nombre).grupo]};border-radius:50%;${viejo ? 'opacity:.4' : ''}"></span>
      <div class="t" onclick="verPersona(${i})"><div>${esc(p.nombre)}${p.rol === 'mando' || p.rol === 'admin' ? ' <span class="tag">mando</span>' : ''}</div><small>${esc(p.unidad)} · ${hace(p.t, posAhora)}${p.acc ? ' · ±' + p.acc + ' m' : ''}</small></div>
      <label class="sw-on" title="Ver en el mapa"><input type="checkbox" ${vis ? 'checked' : ''} ${pers ? '' : 'disabled'} onchange="togglePersona('${esc(p.usuario)}', this.checked)"><span></span></label></div>`;
  }).join('');
}
window.verPersona = i => {
  const p = posData[i]; if (!p || p.lat == null) { toast('Sin ubicación todavía'); return; }
  if (!posVisible(p)) { if (posFiltro.modo !== 'pers') window.filtroPos('pers'); window.togglePersona(p.usuario, true); }
  if (!map.hasLayer(posGroup)) map.addLayer(posGroup);
  if (window.innerWidth < 700) $('panel').hidden = true;
  map.setView([p.lat, p.lon], Math.max(map.getZoom(), 15));
};

/* ===================== Sincronización periódica ===================== */
let syncBusy = false, syncTimer = null, avisoVersion = '';
function borrEditando() { let e = false; borrGroup.eachLayer(l => { if (l.pm && l.pm.enabled && l.pm.enabled()) e = true; }); return e; }
async function doSync() {
  if (!TOKEN || !ME) return;
  if (syncBusy) { syncOtraVez = true; return; }   // al acabar la actual se lanza otra (p. ej. con una posición nueva)
  syncBusy = true; ultSync = Date.now();
  try {
    await flushOutbox();
    const pos = pendingPos;
    const r = JSON.parse(await rpc('sync', [op.id || '', pos], 15000));
    ultSyncOk = Date.now();
    if (pendingPos === pos) pendingPos = null;
    if (op.id && r.borrada) toast('Esta operación ya no existe en el servidor', 4000);
    if (op.id && r.version && r.version > (op.version || 0) && !guardadoPendiente(op.id)) {
      // Con algo a medias (formulario abierto, dibujando, editando, midiendo…) se espera: se recarga en la siguiente
      const ocupado = pending || !$('modal').hidden || modoOcupado() || borrEditando();
      if (!isDirty && !ocupado) { await abrir(op.id, true); toast('Mapa actualizado por ' + r.modificadoPor); }
      else if (isDirty && avisoVersion !== op.id + ':' + r.version) { avisoVersion = op.id + ':' + r.version; toast(`${r.modificadoPor} ha publicado cambios. Guarda o recarga.`, 5000); }
    }
    if (r.aportaciones) renderAportaciones(r.aportaciones);
    if (r.posiciones) renderPosiciones(r.posiciones, r.ahora);
    else if (posData.length) renderPosiciones([], r.ahora);
    if (r.activa !== ACTIVA) {
      ACTIVA = r.activa; refreshTitle();
      if (ACTIVA && ACTIVA !== op.id && !isDirty && !pending && $('modal').hidden && !modoOcupado() && !esAdmin()) { await abrir(ACTIVA); toast('Se ha activado una operación nueva'); }
    }
  } catch (e) {
    /* sin conexión: se reintenta en el siguiente ciclo */
  } finally {
    syncBusy = false; updateStatus();
    if (!online && posData.length) renderPosiciones(posData);
    if (syncOtraVez) { syncOtraVez = false; setTimeout(doSync, 300); }
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) doSync(); });

/* ===================== Entrada / salida ===================== */
function mostrarLogin(msg) {
  $('login').hidden = false; $('lMsg').textContent = msg || ''; $('lConfWrap').hidden = true;
  $('lUser').value = lsGet('gis_user') || ''; $('lPin').value = ''; $('lConf').value = '';
  setTimeout(() => ($('lUser').value ? $('lPin') : $('lUser')).focus(), 50);
}
async function entrar(r) {
  ME = r.usuario; ACTIVA = r.activa || ''; LIBRO_URL = r.libroUrl || '';
  lsSet('gis_me', JSON.stringify({ usuario: r.usuario, activa: r.activa, libroUrl: r.libroUrl }));
  await loadOutbox();
  $('login').hidden = true;
  $('meTxt').textContent = `${ME.nombre} (${ME.rol})`;
  if (LIBRO_URL) $('lnkUsuarios').href = LIBRO_URL;
  layersCtl.addOverlay(posGroup, 'Personal (ubicación)'); posGroup.addTo(map);
  startWatch(); iniciarBrujula(false); pedirPantalla();   // tu posición en el mapa para todos (compartirla depende de tu usuario y de estar en una operación)
  actualizarShareBar();
  const inicial = ACTIVA || lsGet('gis_ultima');
  applyPermissions(); renderList(); writeForm();
  if (inicial) abrir(inicial).then(() => { if (!op.id) irALibre(); });
  else irALibre();
  pedirAlmacenPersistente().then(infoAlmacen);   // que el móvil no borre los datos sin conexión
  comprobarSinConexion();
  setTimeout(() => { if (window.gisHerr && gisHerr.revisarTrack) gisHerr.revisarTrack(); }, 2500);   // ¿track a medias?
  clearInterval(syncTimer);
  syncTimer = setInterval(() => { if (!document.hidden && Date.now() - ultSync >= (op.id ? 15000 : 40000)) doSync(); }, 5000);   // cada 15 s en operación, 40 s fuera
  doSync();
}
// Respuesta del servidor que llega cuando ya se trabajaba con lo guardado (arranque con cobertura lenta)
function actualizarYo(r) {
  if (!ME || !r || !r.usuario || r.usuario.usuario !== ME.usuario) return;
  ME = r.usuario; LIBRO_URL = r.libroUrl || LIBRO_URL;
  lsSet('gis_me', JSON.stringify({ usuario: r.usuario, activa: r.activa, libroUrl: r.libroUrl }));
  $('meTxt').textContent = `${ME.nombre} (${ME.rol})`;
  if (LIBRO_URL) $('lnkUsuarios').href = LIBRO_URL;
  actualizarShareBar(); applyPermissions(); refreshTitle();
}
function salirLocal(msg) {
  guardarCambiosLocales();   // si la sesión caduca con cambios sin publicar, se recuperan al volver a entrar
  TOKEN = null; ME = null; lsDel('gis_token');
  clearInterval(syncTimer); stopWatch();
  $('shareBar').hidden = true; posGroup.clearLayers(); layersCtl.removeLayer(posGroup); map.removeLayer(posGroup);
  drawn.clearLayers(); propGroup.clearLayers(); borrGroup.clearLayers(); baseGroup.clearLayers(); op = nuevaOp(); setDirty(false);
  Object.values(capaLayers).forEach(g => map.removeLayer(g));
  $('panel').hidden = true;
  mostrarLogin(msg);
}
$('btnSalir').onclick = e => {
  e.preventDefault();
  const go = () => { descartarCambios(); rpc('logout', []).catch(() => {}); setTimeout(() => salirLocal('Has salido.'), 50); };
  isDirty ? confirmBox('Hay cambios sin guardar. ¿Salir igualmente?', 'Salir', go) : go();
};
$('lOk').onclick = () => {
  const u = $('lUser').value.trim(), p = $('lPin').value.trim(), c = $('lConfWrap').hidden ? '' : $('lConf').value.trim();
  if (!u || !p) { $('lMsg').textContent = 'Escribe usuario y PIN'; return; }
  $('lMsg').textContent = 'Entrando…';
  rpc('login', [u, p, c]).then(r => {
    if (r.crearPin) { $('lConfWrap').hidden = false; $('lMsg').textContent = 'Primer acceso: tu PIN será el que acabas de escribir. Repítelo para confirmarlo.'; $('lConf').focus(); return; }
    TOKEN = r.token; lsSet('gis_token', TOKEN); lsSet('gis_user', u.toLowerCase());
    entrar(r);
  }).catch(err => { $('lMsg').textContent = err.offline ? 'Sin conexión. El primer acceso necesita cobertura; después la app funciona sin ella.' : err.message; });
};
['lUser', 'lPin', 'lConf'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') $('lOk').click(); }));

/* ===================== Panel ===================== */
function openPanel(tab) {
  $('panel').hidden = false; $('btnMenu').textContent = '✕';
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  document.querySelectorAll('.tab').forEach(t => t.hidden = t.id !== tab);
  if (tab === 'tAbrir') listarOps();
  if (tab === 'tEl') renderList();
  if (tab === 'tCapas') renderCapList();
  if (tab === 'tPer') renderPersonal();
}
function cerrarPanel() { $('panel').hidden = true; $('btnMenu').textContent = '☰'; }
$('btnMenu').onclick = () => { $('panel').hidden ? openPanel('tOp') : cerrarPanel(); };
$('btnCerrarPanel').onclick = cerrarPanel;
new MutationObserver(() => { if ($('panel').hidden) $('btnMenu').textContent = '☰'; }).observe($('panel'), { attributes: true, attributeFilter: ['hidden'] });
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => openPanel(b.dataset.tab));
$('btnGuardar').onclick = () => guardar().catch(() => {});
$('btnNueva').onclick = nueva;
$('btnVaciar').onclick = vaciarLibre;
$('btnRecargar').onclick = () => { if (op.id) abrir(op.id); else listarOps(); };
$('btnKML').onclick = () => exportar('kml');
$('btnGeo').onclick = () => exportar('geojson');
$('btnImport').onclick = () => { modoImport = 'dibujos'; $('fileIn').click(); };
$('btnCapa').onclick = () => { modoImport = 'capa'; $('fileIn').click(); };
/* ---- Pantalla siempre encendida (opcional): con la pantalla apagada el móvil para el GPS de la app ---- */
let pantallaFija = null;
async function pedirPantalla() {
  if (lsGet('gis_pantalla') !== '1' || !navigator.wakeLock || document.hidden || pantallaFija) return;
  try { pantallaFija = await navigator.wakeLock.request('screen'); pantallaFija.addEventListener('release', () => { pantallaFija = null; }); } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(pedirPantalla, 300); });
document.addEventListener('pointerdown', () => { if (!pantallaFija) pedirPantalla(); }, true);   // algunos navegadores solo la dan tras un toque
if (!navigator.wakeLock) $('pantallaWrap').hidden = true;
$('chkPantalla').checked = lsGet('gis_pantalla') === '1';
$('chkPantalla').onchange = e => {
  lsSet('gis_pantalla', e.target.checked ? '1' : '');
  if (e.target.checked) { pedirPantalla(); toast('La pantalla no se apagará mientras la app esté abierta', 3500); }
  else if (pantallaFija) { try { pantallaFija.release(); } catch (err) {} pantallaFija = null; }
};
$('chkLabels').onchange = e => {
  showLabels = e.target.checked;
  [drawn, propGroup, baseGroup].forEach(g => g.eachLayer(l => l.feature && styleLayer(l)));
  renderPosiciones(posData, posAhora);
};
$('modal').addEventListener('click', e => { if (e.target.id === 'modal' && !pending && !$('pBar')) closeModal(); });
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's' && puedeEditar()) { e.preventDefault(); guardar().catch(() => {}); } });

/* ===================== Mapas sin conexión ===================== */
const TILE_CACHE = 'gis-tiles', NAV_CACHE = 'gis-tiles-nav';   // descargados / vistos al navegar (ver sw.js)
const REL = 'Relieve y elevación (perfiles y altitud)';
const DESCARGABLES = { 'Mapa base IGN': 18, 'Ortofoto PNOA': 22, 'Topográfico MTN (IGN)': 25, [REL]: 85 };  // KB medios por tesela (estimación)
const ZMAX_CAPA = { [REL]: 14 };   // la elevación se guarda hasta el nivel 14 (~9 m en montaña): ocupa 4 veces menos que el 15
const zCapa = (k, zmax) => Math.min(zmax, ZMAX_CAPA[k] || 99);
const marcadaPorDefecto = (k, i) => i < 2 || k === REL;
function estimar(b, zmax, sel) {
  let tot = 0, kb = 0;
  sel.forEach(k => { const n = contarTeselas(b, 6, zCapa(k, zmax)); tot += n; kb += n * DESCARGABLES[k]; });
  return { tot, mb: kb / 1024 };
}
function lon2x(lon, z) { return Math.floor((lon + 180) / 360 * 2 ** z); }
function lat2y(lat, z) { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); }
function contarTeselas(b, zmin, zmax) {
  let n = 0;
  for (let z = zmin; z <= zmax; z++) n += (lon2x(b.getEast(), z) - lon2x(b.getWest(), z) + 1) * (lat2y(b.getSouth(), z) - lat2y(b.getNorth(), z) + 1);
  return n;
}
function* urlsTeselas(nombreCapa, b, zmin, zmax) {
  const rel = nombreCapa === REL, tpl = rel ? TERRARIUM : bases[nombreCapa]._url, opc = rel ? {} : bases[nombreCapa].options;
  zmax = zCapa(nombreCapa, zmax);
  for (let z = zmin; z <= zmax; z++)
    for (let x = lon2x(b.getWest(), z); x <= lon2x(b.getEast(), z); x++)
      for (let y = lat2y(b.getNorth(), z); y <= lat2y(b.getSouth(), z); y++)
        yield L.Util.template(tpl, L.extend({}, opc, { x, y, z, s: 'a', r: '' }));
}
/* El móvil puede borrar los datos de una web si se queda sin espacio; se le pide que no lo haga
   (cola de envíos, copias de operaciones, capas y mapas). */
let almacenProtegido = null, libsFaltan = null;
async function pedirAlmacenPersistente() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return;
    almacenProtegido = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch (e) {}
}
async function infoAlmacen() {
  let txt = '';
  try {
    const e = await navigator.storage.estimate();
    txt = `Datos guardados en el móvil: ${Math.round(e.usage / 1048576)} MB`;
  } catch (err) {}
  if (almacenProtegido === true) txt += ' · protegidos ✓';
  else if (almacenProtegido === false) txt += ' · ⚠ el móvil podría borrarlos si se queda sin espacio (instala la app en la pantalla de inicio y ábrela desde ahí)';
  if (libsFaltan === 0) txt += (txt ? ' · ' : '') + 'App lista para usar sin conexión ✓';
  else if (libsFaltan > 0) txt += (txt ? ' · ' : '') + '⚠ Falta guardar parte de la app: ábrela con buena cobertura antes de salir';
  $('almacenInfo').textContent = txt;
}
/* Comprueba con el service worker que las librerías del mapa están guardadas (y reintenta descargar las que falten) */
function comprobarSinConexion() {
  const sw = navigator.serviceWorker;
  if (sw && sw.controller) sw.controller.postMessage('comprobarLibs');
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', e => {
    if (!e.data || e.data.tipo !== 'libs') return;
    const antes = libsFaltan; libsFaltan = e.data.faltan;
    if (libsFaltan > 0 && antes !== libsFaltan) toast('⚠ La app aún no está lista para usarse sin conexión. Ábrela con buena cobertura antes de salir.', 7000);
    infoAlmacen();
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (ME) comprobarSinConexion(); });
}
window.addEventListener('online', () => { if (ME && libsFaltan) comprobarSinConexion(); });
let descargaCancelada = false, descargando = false;
function dialogoDescarga() {
  const hayDibujos = drawn.getLayers().length > 0;
  const haySug = !!op.descargaSugerida;
  const capas = Object.keys(DESCARGABLES).map((k, i) => `<div class="chk"><input type="checkbox" class="dCapa" value="${esc(k)}" id="dc${i}" ${marcadaPorDefecto(k, i) ? 'checked' : ''}><label for="dc${i}">${esc(k)}</label></div>`).join('');
  modal(`<h3>Descargar mapas para usar sin conexión</h3>
    <label>Zona</label><select id="dZona">${haySug ? '<option value="sugerida" selected>Zona sugerida por el jefe</option>' : ''}<option value="vista"${haySug ? '' : ' selected'}>Lo que se ve ahora en pantalla</option>${hayDibujos ? '<option value="op">Zona de los dibujos (+2 km alrededor)</option>' : ''}</select>
    ${capas}
    <label>Detalle máximo</label><select id="dZoom"><option value="14">Medio (zoom 14)</option><option value="15">Alto (zoom 15)</option><option value="16" selected>Muy alto (zoom 16 · pistas y edificios)</option><option value="17">Máximo (zoom 17 · solo zonas pequeñas)</option></select>
    <p class="muted" id="dEst"></p>
    <button class="btn" id="dOk">Descargar</button><button class="btn sec" onclick="closeModal()">Cancelar</button>`);
  const zona = () => {
    if ($('dZona').value === 'sugerida' && op.descargaSugerida) return boundsSugerida();
    if ($('dZona').value === 'op' && drawn.getLayers().length) {
      const b = drawn.getBounds();
      return L.latLngBounds([b.getSouth() - .018, b.getWest() - .024], [b.getNorth() + .018, b.getEast() + .024]);
    }
    return map.getBounds();
  };
  const calc = () => {
    const b = zona(), zmax = +$('dZoom').value, sel = [...document.querySelectorAll('.dCapa:checked')].map(x => x.value);
    const { tot, mb } = estimar(b, zmax, sel);
    $('dEst').textContent = `${tot.toLocaleString('es')} teselas · unos ${Math.round(mb)} MB` + (tot > 40000 ? ' · Demasiado: reduce la zona o el detalle' : '');
    $('dOk').disabled = !sel.length || tot > 40000;
    return { b, zmax, sel };
  };
  document.querySelectorAll('#modalBox select, .dCapa').forEach(el => el.onchange = calc);
  calc();
  $('dOk').onclick = () => { const { b, zmax, sel } = calc(); descargar(b, zmax, sel); };
}
async function descargar(b, zmax, sel) {
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
  let pantalla = null;   // mantiene la pantalla encendida: si se apaga, el móvil corta la descarga
  try { if (navigator.wakeLock) pantalla = await navigator.wakeLock.request('screen'); } catch (e) {}
  const total = estimar(b, zmax, sel).tot;
  descargaCancelada = false;
  modal(`<h3>Descargando mapas…</h3><progress id="pBar" max="${total}" value="0" style="width:100%"></progress><p class="muted" id="pTxt">0 / ${total}</p>
    <p class="muted">Deja la app abierta hasta que termine (la pantalla se mantiene encendida). Si se corta, repítela: solo baja lo que falte.</p><button class="btn sec" id="pCancel">Cancelar</button>`);
  $('pCancel').onclick = () => { descargaCancelada = true; };
  descargando = true;
  const cache = await caches.open(TILE_CACHE), vistas = await caches.open(NAV_CACHE);
  const cola = (function* () { for (const k of sel) yield* urlsTeselas(k, b, 6, zmax); })();
  let hechas = 0, fallos = 0, sinEspacio = false;
  const conSW = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  // ni la tesela vacía ni una «ampliada» de otro zoom (la que da el service worker sin red) se guardan como buenas
  const valida = async r => { if (!r || r.headers.get('X-Gis-Vacia') || r.headers.get('X-Gis-Ampliada')) return false; const n = +r.headers.get('Content-Length'); return n > 150 || (await r.clone().blob()).size > 150; };
  const bajar = async url => {
    for (let intento = 0; intento < 3 && !descargaCancelada; intento++) {
      const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), 20000);
      try {
        // con el service worker activo se marca como descarga: así no la guarda además en «vistas» (no ocupa doble)
        const resp = await fetch(url, Object.assign({ mode: 'cors', signal: ctrl.signal }, conSW ? { headers: { 'X-Gis-Descarga': '1' } } : {}));
        if (resp.ok && await valida(resp)) { await cache.put(url, resp); return true; }
        if (resp.status === 404) return false;   // no existe esa tesela: no se reintenta
      } catch (e) { if (e && e.name === 'QuotaExceededError') throw e; }
      finally { clearTimeout(tm); }
      await new Promise(r => setTimeout(r, 700 * (intento + 1)));
    }
    return false;
  };
  const worker = async () => {
    for (let r = cola.next(); !r.done; r = cola.next()) {
      if (descargaCancelada || sinEspacio) return;
      const url = r.value;
      try {
        if (!(await valida(await cache.match(url)))) {
          const vista = await vistas.match(url);   // ya vista al navegar: se pasa a «descargadas» (así no se borra sola)
          if (await valida(vista)) await cache.put(url, vista);
          else if (!(await bajar(url))) fallos++;
        }
      } catch (e) {
        if (e && e.name === 'QuotaExceededError') sinEspacio = true; else fallos++;
      }
      hechas++;
      if (hechas % 20 === 0 || hechas === total) {
        const pb = $('pBar'), pt = $('pTxt');
        if (pb) { pb.value = hechas; pt.textContent = `${hechas} / ${total}${fallos ? ` · ${fallos} fallidas` : ''}`; }
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  descargando = false;
  try { if (pantalla) await pantalla.release(); } catch (e) {}
  if ($('pBar')) closeModal();   // solo cierra su propio diálogo
  infoAlmacen();
  if (sinEspacio) toast('El móvil se ha quedado sin espacio: descarga parcial', 6000);
  else if (descargaCancelada) toast(`Descarga cancelada (${hechas} teselas revisadas)`, 4000);
  else toast(fallos ? `Descarga terminada con ${fallos} teselas fallidas: repítela con buena cobertura (solo bajará las que falten)` : 'Mapas descargados ✓ Ya puedes usarlos sin conexión', 6000);
}
function borrarMapas() {
  confirmBox('¿Borrar todos los mapas descargados del móvil?', 'Borrar mapas', async () => {
    await caches.delete(TILE_CACHE); await caches.delete(NAV_CACHE); infoAlmacen(); toast('Mapas borrados');
  });
}
/* ---- Zona de descarga sugerida por el jefe (se guarda dentro de la operación) ---- */
let zonaPts = [], zonaRect = null;
function pintarZonaRect() {
  if (zonaRect) { map.removeLayer(zonaRect); zonaRect = null; }
  if (zonaPts.length === 2) zonaRect = L.rectangle(L.latLngBounds(zonaPts[0], zonaPts[1]),
    { color: '#ea580c', weight: 2, dashArray: '6 4', fillOpacity: .08, interactive: false, pmIgnore: true }).addTo(map);
}
function finZonaSel() { map.off('click', zonaClick); map.getContainer().style.cursor = ''; }
function zonaClick(e) {
  zonaPts.push(e.latlng);
  if (zonaPts.length === 1) { toast('Ahora toca la esquina opuesta', 60000); }
  else { pintarZonaRect(); finZonaSel(); dialogoZonaSugerida(L.latLngBounds(zonaPts[0], zonaPts[1])); }
}
function definirZonaSugerida() {
  if (!op.id || !esAdmin()) return;
  if (window.innerWidth < 700) $('panel').hidden = true;
  try { map.pm.disableDraw(); if (window.gisHerr) gisHerr.cancelar(); } catch (e) {}
  if (zonaRect) { map.removeLayer(zonaRect); zonaRect = null; }
  zonaPts = []; map.getContainer().style.cursor = 'crosshair';
  map.on('click', zonaClick);
  toast('Toca en el mapa la primera esquina de la zona sugerida', 60000);
}
function dialogoZonaSugerida(b) {
  const capas = Object.keys(DESCARGABLES).map((k, i) => `<div class="chk"><input type="checkbox" class="zCapa" value="${esc(k)}" id="zc${i}" ${marcadaPorDefecto(k, i) ? 'checked' : ''}><label for="zc${i}">${esc(k)}</label></div>`).join('');
  modal(`<h3>Zona de descarga sugerida</h3>
    <p class="muted">Al abrir esta operación, la tropa podrá descargar justo esta zona con un toque. Podrán seguir descargando otras zonas si lo necesitan.</p>
    ${capas}
    <label>Detalle máximo</label><select id="zZoom"><option value="14">Medio (zoom 14)</option><option value="15">Alto (zoom 15)</option><option value="16" selected>Muy alto (zoom 16)</option><option value="17">Máximo (zoom 17)</option></select>
    <p class="muted" id="zEst"></p>
    <button class="btn" id="zOk">Guardar zona sugerida</button>
    <button class="btn sec" id="zCancel">Cancelar</button>`);
  const calc = () => {
    const zmax = +$('zZoom').value, sel = [...document.querySelectorAll('.zCapa:checked')].map(x => x.value);
    const { tot, mb } = estimar(b, zmax, sel);
    $('zEst').textContent = `${tot.toLocaleString('es')} teselas · unos ${Math.round(mb)} MB`;
    $('zOk').disabled = !sel.length || tot > 40000;
    return { zmax, sel };
  };
  document.querySelectorAll('#modalBox select, .zCapa').forEach(el => el.onchange = calc); calc();
  const limpiar = () => { if (zonaRect) { map.removeLayer(zonaRect); zonaRect = null; } };
  $('zCancel').onclick = () => { limpiar(); closeModal(); };
  $('zOk').onclick = () => {
    const { zmax, sel } = calc();
    op.descargaSugerida = { s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast(), zmax, capas: sel };
    limpiar(); closeModal(); setDirty(true); applyPermissions();
    toast('Zona sugerida definida. Pulsa «Guardar y publicar» para que la reciba la tropa.', 6000);
  };
}
function boundsSugerida() { const z = op.descargaSugerida; return z ? L.latLngBounds([z.s, z.w], [z.n, z.e]) : null; }
function descargarSugerida() {
  const z = op.descargaSugerida, b = boundsSugerida();
  if (!b) { toast('Esta operación no tiene zona de descarga sugerida'); return; }
  const sel = (z.capas && z.capas.length ? z.capas : Object.keys(DESCARGABLES).slice(0, 2)).filter(k => DESCARGABLES[k]);
  if (!sel.includes(REL)) sel.push(REL);   // la elevación siempre: perfiles y altitudes sin conexión
  descargar(b, z.zmax || 16, sel);
}

async function prepararOp() {
  if (!op.id) { toast('Abre una operación primero'); return; }
  toast('Guardando la operación en el móvil…', 10000);
  try {
    const { d } = await cargarOpDatos(op.id);
    let faltan = 0;
    for (const c of d.capas || []) {
      if (await DB.get('capa:' + c.id)) continue;
      try { await DB.set('capa:' + c.id, JSON.parse(await api('cargarCapa', c.id))); } catch (e) { faltan++; }
    }
    try { await DB.set('base:' + op.id, JSON.parse(await api('cargarCapaBase', op.id))); } catch (e) {}
    await pedirAlmacenPersistente(); comprobarSinConexion(); infoAlmacen();
    const ids = new Set();
    ((d.features && d.features.features) || []).forEach(f => (f.properties && f.properties.fotos || []).forEach(x => ids.add(x)));
    for (const fid of ids) { if (await DB.get('foto:' + fid)) continue; try { await DB.set('foto:' + fid, await api('cargarFoto', fid)); } catch (e) {} }
    toast(faltan ? `Operación guardada, pero ${faltan} capas no se pudieron descargar` : 'Operación, capas y fotos guardadas en el móvil ✓ Ahora descarga los mapas de la zona.', 5000);
    if (!faltan) setTimeout(op.descargaSugerida ? descargarSugerida : dialogoDescarga, 800);
  } catch (e) { toast('No se pudo preparar: ' + e.message, 5000); }
}
$('btnDescargar').onclick = dialogoDescarga;
$('btnBorrarMapas').onclick = borrarMapas;
$('btnPreparar').onclick = prepararOp;
$('btnSugerida').onclick = descargarSugerida;
$('btnZonaSugerida').onclick = definirZonaSugerida;

/* ===================== Arranque ===================== */
if ('serviceWorker' in navigator) {
  let avisado = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!avisado && ME) toast('App actualizada. Ciérrala y ábrela para usar la versión nueva.', 6000); avisado = true; });
}
updateStatus();
if (TOKEN) {
  let meCache = null;
  try { meCache = JSON.parse(lsGet('gis_me') || 'null'); } catch (e) {}
  $('lMsg').textContent = 'Conectando…';
  // Con cobertura débil no se espera al servidor: a los 4 s se entra con lo guardado y la respuesta se aplica al llegar
  let dentro = false;
  const rapido = meCache ? setTimeout(() => { dentro = true; entrar(meCache); toast('Cobertura lenta: trabajando con lo guardado en el móvil', 4000); }, 4000) : null;
  rpc('yo', []).then(r => { clearTimeout(rapido); if (dentro) actualizarYo(r); else entrar(r); }).catch(e => {
    clearTimeout(rapido);
    if (dentro) return;   // ya se trabaja con lo guardado; si la sesión ha caducado, rpc ya ha pedido volver a entrar
    if (e.offline && meCache) { entrar(meCache); toast('Sin conexión: trabajando con lo guardado en el móvil', 4000); }
    else if (e.offline) mostrarLogin('Sin conexión. Vuelve a intentarlo con cobertura.');
    else if (!/SESION/.test(e.message)) mostrarLogin(e.message);
  });
} else {
  mostrarLogin(/script\.google/.test(API_URL) ? '' : 'Falta configurar API_URL en config.js');
}
