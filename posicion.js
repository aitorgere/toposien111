/* GIS SIEN 111 — posicion.js: Cuadrícula UTM, coordenadas en pantalla, GPS propio y personal en el mapa.
   La app se reparte en varios archivos que se cargan en este orden (index.html): nucleo.js, mapa.js, capas.js,
   operaciones.js, posicion.js, app.js. Todos comparten las mismas variables globales. */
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
  $('coords').innerHTML = `<b>${label}</b>${cas ? ' ' + icono('grid') + ' <b>' + esc(cas) + '</b> ·' : ''} MGRS ${c.mgrs}<span id="cAlt"></span><br><span class="c2">UTM ${c.utm} · ${c.gd}</span>`; altCoords(ll); }
// Altitud del centro/cursor: se pide al dejar de mover el mapa (con el detalle acorde al zoom para no gastar datos)
let altT = null, altSeq = 0;
function altCoords(ll) {
  clearTimeout(altT);
  altT = setTimeout(() => {
    if (!window.gisElev) return;
    const s = ++altSeq, z = Math.max(11, Math.min(15, Math.round(map.getZoom()) + 2));
    gisElev.altitud(ll, z).then(a => { const el = $('cAlt'); if (s === altSeq && el && a != null) el.innerHTML = ` · ${icono('perfil')} ${a} m`; });
  }, 400);
}
map.on('move', () => showCoords(map.getCenter(), 'Centro'));
map.on('mousemove', e => showCoords(e.latlng, 'Cursor'));
showCoords(map.getCenter(), 'Centro');
$('coords').onclick = () => {
  if (navigator.clipboard) navigator.clipboard.writeText(lastCoord).then(() => toast('Copiado: ' + lastCoord), () => toast(lastCoord, 4000));
  else toast(lastCoord, 4000);
};
// La cruz del centro y el cuadro de coordenadas se esconden mientras una ficha abierta queda justo encima
function cruzYFicha() {
  const f = map._popup && map._popup.isOpen() && map._popup.getElement();
  ['cross', 'coords'].forEach(id => {
    let tapa = false;
    if (f) { const a = f.getBoundingClientRect(), b = $(id).getBoundingClientRect(); tapa = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; }
    $(id).classList.toggle('tapada', tapa);
  });
}
map.on('popupopen move moveend', cruzYFicha);
map.on('popupclose', () => ['cross', 'coords'].forEach(id => $(id).classList.remove('tapada')));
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
    const add = '<div class="acc">' + irAHtml(ll) + (puedeEditar() || puedeProponer() ? `<button class="btn" onclick="ptoAqui()">${icono('pin')}Añadir punto aquí</button>` : '') + '</div>';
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
// Los botones del mapa bajan lo que ocupa la barra «Compartiendo ubicación», para que no la tapen; y al abrir una ficha
// el mapa se mueve lo justo para que no quede debajo de esos botones ni de las coordenadas
function margenesMapa() {
  const alto = $('shareBar').offsetHeight;
  document.documentElement.style.setProperty('--sb', alto + 'px');
  L.Popup.mergeOptions({ autoPanPaddingTopLeft: [54, map.getSize().y < 480 ? 5 : 62 + alto], autoPanPaddingBottomRight: map.getSize().y < 480 ? [62, 5] : [5, 72] });
}
margenesMapa(); map.on('resize', margenesMapa);
if (window.ResizeObserver) new ResizeObserver(margenesMapa).observe($('shareBar'));
let gpsError = false;
function actualizarShareBar() {
  const bar = $('shareBar');
  if (!ME || !ME.ubicacion) { bar.hidden = true; return; }
  bar.hidden = false;
  if (gpsError) return;
  bar.classList.toggle('err', false);
  bar.classList.toggle('pausa', !op.id);
  const gps = myFix ? ` · GPS ±${Math.round(myFix.acc)} m` : ' · buscando GPS…';
  bar.innerHTML = op.id ? `${icono('antena')}Compartiendo ubicación en «${esc(op.nombre || 'la operación')}»${gps}`
    : `${icono('pausa')}Ubicación en pausa (solo se comparte en una operación)${gps}`;
}
function onFixErr(e) {
  if (e && e.code === 3) return;   // tiempo agotado: el GPS sigue intentándolo solo
  if (ME && ME.ubicacion) {
    gpsError = true; $('shareBar').classList.add('err');
    $('shareBar').innerHTML = icono('aviso') + esc(e && e.code === 1 ? 'Sin permiso de ubicación: actívalo para esta app en los ajustes del móvil'
      : 'No se puede obtener tu ubicación (' + (e && e.message || 'GPS sin señal') + ')');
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
      <tr><td>Actualizado</td><td>${hace(p.t, posAhora)}</td></tr><tr><td>Precisión</td><td>±${p.acc} m</td></tr>${coordTable(m.getLatLng())}</table><div class="acc">${irAHtml(m.getLatLng())}</div></div>`).openOn(map));
    posGroup.addLayer(m);
  });
  if (!$('tPer').hidden) renderPersonal();
}
function renderPersonal() {
  document.querySelectorAll('#perFiltros button').forEach(b => b.classList.toggle('on', b.dataset.f === posFiltro.modo));
  if (!posData.length) { $('perList').innerHTML = '<p class="muted">No hay nadie marcado para compartir ubicación.</p>'; return; }
  const pers = posFiltro.modo === 'pers';
  const n = posData.filter(p => posVisible(p)).length;
  $('perList').innerHTML = `<p class="muted">En el mapa: ${n} de ${posData.length}${pers ? ' · activa o desactiva a cada persona' : ''}</p><div class="grupo">` + posData.map((p, i) => {
    const viejo = !p.t || posAhora - p.t > 10 * 60000, vis = posVisible(p);
    return `<div class="row"><span class="ava" style="background:${COLOR_EMPLEO[empleoDe(p.nombre).grupo]};${viejo ? 'opacity:.5' : ''}" aria-hidden="true">${esc(iniciales(p.nombre))}</span>
      <div class="t" onclick="verPersona(${i})"><div>${esc(p.nombre)}${p.rol === 'mando' || p.rol === 'admin' ? ' <span class="tag n">mando</span>' : ''}</div><small>${esc(p.unidad)} · ${hace(p.t, posAhora)}${p.acc ? ' · ±' + p.acc + ' m' : ''}</small></div>
      <label class="sw-on" title="Ver en el mapa"><input type="checkbox" ${vis ? 'checked' : ''} ${pers ? '' : 'disabled'} onchange="togglePersona('${esc(p.usuario)}', this.checked)"><span></span></label></div>`;
  }).join('') + '</div>';
}
window.verPersona = i => {
  const p = posData[i]; if (!p || p.lat == null) { toast('Sin ubicación todavía'); return; }
  if (!posVisible(p)) { if (posFiltro.modo !== 'pers') window.filtroPos('pers'); window.togglePersona(p.usuario, true); }
  if (!map.hasLayer(posGroup)) map.addLayer(posGroup);
  if (window.innerWidth < 700) $('panel').hidden = true;
  map.setView([p.lat, p.lon], Math.max(map.getZoom(), 15));
};
