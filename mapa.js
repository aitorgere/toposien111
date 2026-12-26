/* GIS SIEN 111 — mapa.js: Mapa, estado de la operación, deshacer, permisos, estilo, edición de elementos, propuestas, lista, borradores y fotos.
   La app se reparte en varios archivos que se cargan en este orden (index.html): nucleo.js, mapa.js, capas.js,
   operaciones.js, posicion.js, app.js. Todos comparten las mismas variables globales. */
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

/* Con cobertura floja el service worker enseña primero un mapa menos detallado; cuando llega el bueno, avisa y se cambia aquí */
function teselasEnPantalla(fn) {
  map.eachLayer(l => {
    if (l instanceof L.TileLayer && l._tiles) Object.values(l._tiles).forEach(t => { if (t.el && t.el.src) fn(t, t.el._url || t.el.src); });
  });
}
async function cambiarTesela(u, intento = 0) {
  const ts = []; teselasEnPantalla((t, url) => { if (url === u) ts.push(t); });
  if (!ts.length) return;   // ya no está a la vista: queda guardada para la próxima vez
  if (ts.some(t => !t.loaded)) { if (intento < 10) setTimeout(() => cambiarTesela(u, intento + 1), 300); return; }
  try {
    const r = await fetch(u, { mode: 'cors' });
    if (!r.ok || r.headers.get('X-Gis-Vacia') || r.headers.get('X-Gis-Ampliada')) return;
    const b = await r.blob();
    ts.forEach(({ el }) => {
      const o = URL.createObjectURL(b);
      L.DomEvent.off(el, 'load'); L.DomEvent.off(el, 'error');   // sin el parpadeo de Leaflet: la tesela ya estaba a la vista
      el._url = u; el.onload = el.onerror = () => URL.revokeObjectURL(o);
      el.src = o;
    });
  } catch (e) {}
}
let ultRepaso = 0;
function repasarTeselas() {   // al volver la cobertura: lo que se veía borroso o en blanco se vuelve a pedir
  const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
  if (!sw || Date.now() - ultRepaso < 10000) return;
  ultRepaso = Date.now();
  const urls = new Set(); teselasEnPantalla((t, url) => { if (/^https:/.test(url)) urls.add(url); });
  if (urls.size) sw.postMessage({ tipo: 'repasar', urls: [...urls] });
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.tipo === 'tesela') cambiarTesela(e.data.u); });

/* Nombres de los elementos: Leaflet mide y recoloca cada uno por separado, y con cientos de nombres cada zoom se paraba.
   Aquí se centran con CSS (.lbl, «translate» en %), sin medir nada. Los navegadores antiguos siguen como antes. */
if (window.CSS && CSS.supports && CSS.supports('translate', '0 -50%')) {
  const colocar = L.Tooltip.prototype._setPosition;
  L.Tooltip.include({
    _setPosition: function (pos) {
      if (this.options.className !== 'lbl') return colocar.call(this, pos);
      const c = this._container, lado = 'leaflet-tooltip-' + this.options.direction;
      if (!c.classList.contains(lado)) c.classList.add(lado);
      L.DomUtil.setPosition(c, pos.add(L.point(this.options.offset)).add(this._getAnchor()));
    }
  });
}

/* ===================== Estado de la operación ===================== */
let op = nuevaOp();
let isDirty = false, showLabels = true, pending = null, edicionesN = 0;
function nuevaOp() { return { id: null, nombre: '', tipo: 'Incendio forestal', fecha: new Date().toISOString().slice(0, 10), notas: '', base: false, permiso: 'solo_admin', capas: [], version: 0 }; }
function setDirty(v) {
  if (v) { edicionesN++; anotarCambio(); }
  if (v && op._nueva && ME) { clearTimeout(setDirty._t); setDirty._t = setTimeout(guardarNueva, 400); }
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
document.addEventListener('visibilitychange', () => { if (document.hidden) { guardarCambiosLocales(); guardarSuelto(); autoPublicar(); } });
window.addEventListener('pagehide', () => { guardarCambiosLocales(); guardarSuelto(); });
/* ===================== Deshacer ===================== */
/* Guarda cómo estaban los elementos del mapa antes de cada cambio (últimos 20 pasos).
   Con la publicación automática un borrado o un arrastre sin querer se sube solo: «↶» lo devuelve como estaba. */
const DESHACER_MAX = 20;
let deshacerPila = [], deshacerFoto = null, deshacerOp = null, deshaciendo = false;
function claveDeshacer() { return op.id || (op._nueva ? 'nueva' : 'libre'); }
function fotoMapa() { return JSON.stringify(toGeoJSON().features); }
function reiniciarDeshacer() { deshacerPila = []; deshacerFoto = fotoMapa(); deshacerOp = claveDeshacer(); botonDeshacer(); }
function anotarCambio() {
  if (deshaciendo) return;
  const ahora = fotoMapa();
  if (deshacerOp !== claveDeshacer()) { deshacerPila = []; deshacerOp = claveDeshacer(); }
  else if (deshacerFoto !== null && ahora !== deshacerFoto) {
    deshacerPila.push(deshacerFoto);
    if (deshacerPila.length > DESHACER_MAX) deshacerPila.shift();
  }
  deshacerFoto = ahora; botonDeshacer();
}
function botonDeshacer() {
  const b = $('btnUndo'); if (!b) return;
  b.hidden = !deshacerPila.length || !puedeEditar();
  b.title = `Deshacer el último cambio (${deshacerPila.length} ${deshacerPila.length === 1 ? 'paso' : 'pasos'})`;
}
window.deshacer = () => {
  if (!deshacerPila.length || !puedeEditar()) return;
  if (pending) { toast('Termina o cancela primero el elemento que estás dibujando'); return; }
  let editando = false;
  drawn.eachLayer(l => { if (l.pm && typeof l.pm.enabled === 'function' && l.pm.enabled()) editando = true; });
  if (editando || (map.pm.globalEditModeEnabled && map.pm.globalEditModeEnabled()) || (map.pm.globalDragModeEnabled && map.pm.globalDragModeEnabled()) || (map.pm.globalRemovalModeEnabled && map.pm.globalRemovalModeEnabled())) {
    toast('Termina primero la edición en curso (pulsa «Finish» en la barra de dibujo)'); return;
  }
  const prev = deshacerPila.pop();
  map.closePopup();
  deshaciendo = true;
  try {
    drawn.clearLayers();
    addFeatures(JSON.parse(prev), drawn, 'main');
    deshacerFoto = prev;
    setDirty(true);
  } finally { deshaciendo = false; }
  renderList(); botonDeshacer();
  toast(deshacerPila.length ? `Deshecho · puedes deshacer ${deshacerPila.length} ${deshacerPila.length === 1 ? 'paso' : 'pasos'} más` : 'Deshecho', 2000);
};
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA|SELECT/.test((e.target.tagName || ''))) { e.preventDefault(); window.deshacer(); }
});
function esAdmin() { return ME && ME.rol === 'admin'; }
function esMando() { return ME && (ME.rol === 'admin' || ME.rol === 'mando'); }
// En el mapa libre no se dibuja hasta que se ha cargado lo que ya tenía (si no, se guardaría encima)
function puedeEditar() { return !!ME && (op.id ? esAdmin() || op.permiso === 'libre' : !!op._nueva || libreListo); }
function puedeProponer() { return !!ME && !!op.id && !puedeEditar(); }   // dibuja en su capa privada y solicita publicar
function kindOf(l) { return l instanceof L.Marker ? 'punto' : l instanceof L.Polygon ? 'area' : 'linea'; }
function catOf(l) { const p = l.feature.properties; return CATS[p.cat] || CATS[DEF_CAT[kindOf(l)]]; }
window.addEventListener('beforeunload', e => { if (isDirty) { e.preventDefault(); e.returnValue = ''; } });

function refreshTitle() {
  $('opName').firstChild.textContent = op.id ? (op.nombre || '(sin nombre)') : op._nueva ? (op.nombre || 'Operación nueva') : (ME && !libreListo ? 'Abriendo…' : 'Mapa libre') + (op.nombre ? ' · ' + op.nombre : '');
  $('opMode').textContent = !ME ? '' : op._nueva ? 'Nueva · sin publicar' : !op.id && !libreListo ? '' : !op.id ? 'Interno · solo en este dispositivo' : esAdmin() ? (op.id ? (op.id === ACTIVA ? 'Activa · ' : '') + 'v' + op.version : 'Sin guardar')
    : op.id ? (op.id === ACTIVA ? 'Activa · ' : '') + PERMISOS[op.permiso || 'solo_admin'] : '';
}

/* ===================== Permisos en la interfaz ===================== */
// ligero: solo textos y botones, sin rehacer la barra de dibujo. Rehacerla cancela lo que se esté dibujando, así que
// cuando los permisos no han cambiado (p. ej. acaba una publicación lenta) se usa siempre el modo ligero.
function applyPermissions(ligero) {
  if (!ligero) barraDibujo();
  permisosTextos();
}
function barraDibujo() {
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
}
function permisosTextos() {
  botonDeshacer();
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
  if (kind === 'main' && puedeEditar()) btns = `<button class="btn" onclick="editFeature(${id})">${icono('edit')}Editar datos</button><button class="btn del" onclick="deleteFeature(${id})">${icono('trash')}Borrar</button>`;
  if (kind === 'base') btns = '<div class="muted">Elemento de la capa permanente.</div>';
  if (kind === 'borr') btns = `<div class="muted">Solo lo ves tú. Solicita publicarlo para que lo vea toda la operación.</div>
    <button class="btn pri" onclick="publicarBorr(${id})">${icono('send')}Solicitar publicar</button><button class="btn sec" onclick="editBorr(${id})">${icono('edit')}Editar datos</button>
    <button class="btn sec" onclick="formaBorr(${id})">${icono('nodes')}${l.pm && l.pm.enabled() ? 'Terminar forma' : 'Editar forma'}</button><button class="btn del" onclick="delBorr(${id})">${icono('trash')}Borrar</button>`;
  if (kind === 'prop' && l._prop) {
    if (esAdmin()) btns = `<button class="btn pri" onclick="aceptarProp('${l._prop.id}')">${icono('check')}Aceptar</button><button class="btn del" onclick="quitarProp('${l._prop.id}', 'Rechazar')">${icono('x')}Rechazar</button>`;
    else if (ME && l._prop.autor === ME.usuario) btns = `<button class="btn del" onclick="quitarProp('${l._prop.id}', 'Retirar')">${icono('undo')}Retirar mi propuesta</button>`;
  }
  const exp = `<button class="btn" onclick="exportarElemento(${id})">${icono('export')}Exportar</button>`;   // KML, KMZ, GPX…
  if (k === 'punto') btns = irAHtml(ll) + exp + btns;
  if (k === 'area') btns = exp + btns;
  if (p.reja && window.gisReja) btns = gisReja.botonesPopup(l) + btns;
  if (k === 'linea') btns = `<button class="btn" onclick="perfilDe(${id})">${icono('perfil')}Perfil</button>` + exp + btns;
  const _pop = L.popup({ maxWidth: 320 }).setLatLng(ll).setContent(`<div class="pop"><b>${esc(p.nombre || '(sin nombre)')}</b><table>${rows}</table>${fotosHtml(p.fotos)}<div class="acc">${btns}</div></div>`).openOn(map);
  cargarThumbs(_pop.getElement());
}
function irAHtml(ll) {
  return `<a class="btn pri" href="https://www.google.com/maps/dir/?api=1&destination=${ll.lat.toFixed(6)},${ll.lng.toFixed(6)}&travelmode=driving" target="_blank" rel="noopener">${icono('nav')}Ir a</a>`;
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
    <div class="grupo"><div class="fila"><label>Tipo</label><select id="fCat">${opts}</select></div>
    <div class="fila alta"><label>Nombre</label><input type="text" id="fNom" value="${esc(p.nombre || '')}" placeholder="Ej.: Sector 2 · Balsa La Jarosa · LD pista norte"></div>
    <div class="fila"><label>Unidad asignada</label><select id="fUni">${uopts}</select></div>
    <div class="fila alta"><label>Notas</label><textarea id="fNot" placeholder="Cometido, medios, horarios, accesos…">${esc(p.notas || '')}</textarea></div></div>
    <label>Fotos</label><div id="fFotos" class="fotos"></div>
    <button type="button" class="btn sec" id="fAddFoto">${icono('camera')}Añadir foto</button>
    <div class="pie"><button class="btn" id="fOk">${isProp ? 'Enviar propuesta' : isNew ? 'Añadir' : 'Guardar'}</button><button class="btn sec" id="fNo">Cancelar</button></div>`);
  const renderFotos = () => {
    const box = $('fFotos'); if (!box) return;
    if (p.fotos) p.fotos = p.fotos.filter(fotoIdOk);
    box.innerHTML = (p.fotos || []).length ? p.fotos.map((id, i) => `<span class="fwrap"><img class="fthumb" data-foto="${esc(id)}" onclick="verFoto('${esc(id)}')"><button type="button" class="fdel" data-i="${i}" title="Quitar la foto">${icono('x')}</button></span>`).join('') : '<span class="muted">Sin fotos</span>';
    cargarThumbs(box);
    box.querySelectorAll('.fdel').forEach(b => b.onclick = () => { p.fotos.splice(+b.dataset.i, 1); renderFotos(); });
  };
  renderFotos();
  $('fAddFoto').onclick = () => elegirFoto(async d => { await anadirFotoA(p, d); renderFotos(); });
  $('fOk').onclick = () => {
    p.cat = $('fCat').value; p.nombre = $('fNom').value.trim(); p.unidad = $('fUni').value; p.notas = $('fNot').value.trim();
    closeModal(); pending = null;
    if (isProp) {
      const f = l.toGeoJSON(), opId = op.id; f.properties = Object.assign({}, p);
      propGroup.removeLayer(l);
      toast('Enviando propuesta…', 10000);
      api('enviarAportacion', opId, JSON.stringify(f)).then(() => { toast('Propuesta enviada ✓'); propSig = ''; doSync(); })
        .catch(err => {
          if (err.offline) { enqueue({ tipo: 'aportacion', opId, feat: JSON.stringify(f) }); toast('Sin conexión: la propuesta se enviará al recuperar cobertura', 5000); }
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
const grupoHtml = (ls, fn) => ls.length ? '<div class="grupo">' + ls.map(l => rowHtml(l, fn)).join('') + '</div>' : '';
/* Búsqueda en la lista: nombre, tipo, unidad, notas y cualquier otro dato del elemento; sin tildes ni mayúsculas. */
const normTxt = t => String(t == null ? '' : t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function coincide(l, q) {
  if (!q) return true;
  const p = l.feature.properties || {};
  const txt = normTxt([catOf(l).n, l._prop ? l._prop.nombre : ''].concat(Object.keys(p).filter(k => k !== 'fotos' && typeof p[k] !== 'object').map(k => p[k])).join(' '));
  return q.split(/\s+/).every(w => txt.includes(w));
}
let elPrimero = null;   // primer resultado: Intro lo abre
function renderList() {
  if ($('panel').hidden || $('tEl').hidden) return;   // la lista no se ve: se hace al abrir su pestaña
  const items = [], props = [], borrs = [];
  const q = normTxt(($('elBuscar') || {}).value || '').trim();
  let total = 0;
  drawn.eachLayer(l => { if (l.feature) { total++; if (coincide(l, q)) items.push(l); } });
  borrGroup.eachLayer(l => { if (l.feature && coincide(l, q)) borrs.push(l); });
  propGroup.eachLayer(l => { if (l._prop && coincide(l, q)) props.push(l); });
  const order = Object.keys(CATS);
  items.sort((a, b) => order.indexOf(a.feature.properties.cat) - order.indexOf(b.feature.properties.cat) || (a.feature.properties.nombre || '').localeCompare(b.feature.properties.nombre || ''));
  elPrimero = items[0] ? ['zoomTo', L.stamp(items[0])] : borrs[0] ? ['zoomBorr', L.stamp(borrs[0])] : props[0] ? ['zoomProp', L.stamp(props[0])] : null;
  let html = '';
  if (q) html = `<p class="muted">${items.length + borrs.length + props.length ? `Encontrados: ${items.length + borrs.length + props.length}` : 'Nada coincide con la búsqueda'}</p>` + grupoHtml(items, 'zoomTo');
  else if (!items.length) html = `<p class="muted">${puedeEditar() ? 'Aún no hay elementos. Usa la barra de dibujo de la izquierda del mapa.' : 'Esta operación no tiene elementos todavía.'}</p>`;
  else {
    const byU = {};
    items.forEach(l => { const u = l.feature.properties.unidad || '—'; byU[u] = (byU[u] || 0) + 1; });
    html = '<p class="muted">' + Object.entries(byU).map(([u, n]) => `${u === '—' ? 'Sin asignar' : esc(u)}: ${n}`).join(' · ') + '</p>' + grupoHtml(items, 'zoomTo');
  }
  if (borrs.length) html += `<h4>Mis dibujos sin publicar (${borrs.length})</h4>` + grupoHtml(borrs, 'zoomBorr');
  if (props.length) html += `<h4>${esAdmin() ? 'Solicitudes de publicación' : 'Mis solicitudes pendientes'} (${props.length})</h4>` + grupoHtml(props, 'zoomProp');
  $('elList').innerHTML = html;
  const b = $('elBuscar'); if (b) b.hidden = !total && !borrs.length && !props.length && !q;
}
$('elBuscar').addEventListener('input', () => renderList());
$('elBuscar').addEventListener('keydown', e => { if (e.key === 'Enter' && elPrimero) { e.preventDefault(); $('elBuscar').blur(); window[elPrimero[0]](elPrimero[1]); } });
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
  // Todo va a la operación en la que estaba el dibujo, aunque mientras se envía se cambie a otra
  const opId = op.id, clave = borrKey(), original = JSON.stringify(f);
  const quitar = async () => {
    if (op.id === opId && borrGroup.hasLayer(l)) { borrGroup.removeLayer(l); guardarBorrador(); renderList(); return; }
    const fc = await DB.get(clave); if (!fc) return;
    const i = (fc.features || []).findIndex(x => JSON.stringify(x) === original);
    if (i >= 0) { fc.features.splice(i, 1); await DB.set(clave, fc); }
    if (op.id === opId) cargarBorrador();
  };
  toast('Enviando solicitud…', 10000);
  try {
    await subirFotosDe(f.properties);
    const pj = jsonPropuesta(f);
    if (!pj) { toast('Este dibujo es demasiado grande para enviarlo como solicitud. Divídelo en partes.', 6000); return; }
    const aviso = pj.tol ? ` (trazado simplificado a ±${pj.tol} m para poder enviarlo)` : '';
    await api('enviarAportacion', opId, pj.json);
    quitar(); toast('Solicitud enviada al jefe de sección ✓' + aviso, aviso ? 5000 : 2500); propSig = ''; doSync();
  } catch (err) {
    if (err.offline) { enqueue({ tipo: 'aportacion', opId, feat: (jsonPropuesta(f) || { json: JSON.stringify(f) }).json }); quitar(); toast('Sin conexión: la solicitud se enviará al recuperar cobertura', 5000); }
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
    const max = 1280; let w = img.naturalWidth, h = img.naturalHeight;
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
async function subirFotosDe(props, alSubir) {
  if (!props || !props.fotos || !props.fotos.length) return;
  for (let i = 0; i < props.fotos.length; i++) {
    const id = props.fotos[i];
    if (String(id).indexOf('local_') !== 0) continue;
    const d = fotoCache[id] || await DB.get('foto:' + id);
    if (!d) { props.fotos.splice(i, 1); i--; continue; }
    let nid;
    try { nid = await api('subirFoto', d); } catch (e) { e.pesado = true; throw e; }
    DB.set('foto:' + nid, d); fotoCache[nid] = d;
    props.fotos[i] = nid;
    if (alSubir) await alSubir();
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
