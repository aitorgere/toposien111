/* GIS SIEN 111 — operaciones.js: Abrir, guardar, publicar y exportar operaciones.
   La app se reparte en varios archivos que se cargan en este orden (index.html): nucleo.js, mapa.js, capas.js,
   operaciones.js, posicion.js, app.js. Todos comparten las mismas variables globales. */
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
/* Al abrir la app, la última operación se enseña al momento con la copia del móvil; la sincronización que se lanza
   a la vez la recarga si en el servidor hay una versión más nueva. (Si hay cambios sin publicar se espera al servidor,
   para comparar con la versión buena.) */
let arranqueRapido = false;
async function cargarOpDatos(id) {
  const pend = guardadoPendiente(id);
  if (pend) return { d: JSON.parse(JSON.stringify(pend.data)), local: true };
  if (arranqueRapido) {
    arranqueRapido = false;
    const d = ME && !(await DB.get(cambiosKey(id))) ? await DB.get('op:' + id) : null;
    if (d) return { d: JSON.parse(JSON.stringify(d)), local: true, rapido: true };
  }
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
  const go = () => cargarOpDatos(id).then(async ({ d, local, rapido }) => {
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
    reiniciarDeshacer();
    setDirty(!!copia); applyPermissions(); renderList(); loadCapas(); cargarBase(); cargarBorrador();
    lsSet('gis_ultima', op.id);
    if (!silent) {
      if (drawn.getLayers().length) map.fitBounds(drawn.getBounds(), { padding: [40, 40], maxZoom: 16 });
      else if (vista) map.setView(vista.c, vista.z);
    }
    if (aviso) toast(aviso, 8000);
    else if (rapido) toast('Operación abierta: ' + (op.nombre || ''), 2000);
    else if (!silent) toast(local && !guardadoPendiente(op.id) ? `Sin conexión: versión guardada en el móvil (v${op.version})` : 'Operación abierta: ' + (op.nombre || ''), local ? 4000 : 2500);
    if (!latido() || rapido) doSync();   // con la copia del móvil se comprueba ya si hay versión nueva; además, al entrar en una operación tu posición se envía ya, en la misma sincronización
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
  reiniciarDeshacer();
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
    reiniciarDeshacer();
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
function buildKML(fc, nombreDoc) {
  fc = fc || toGeoJSON();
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
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xmlEsc(nombreDoc || op.nombre || 'Operación')}</name><description>${xmlEsc(nombreDoc ? '' : op.notas || '')}</description>${styles}\n${pms}\n</Document></kml>`;
}
/* ===================== Exportar un solo elemento (punto, línea o área) ===================== */
/* Desde la ficha del elemento: KML, KMZ, GPX o GeoJSON, y en los puntos también las coordenadas en texto.
   En el móvil se abre el menú de compartir (WhatsApp, correo, Drive…) si el móvil deja enviar ese tipo de archivo;
   si no (Android no deja compartir KML/GPX), se guarda en Descargas para adjuntarlo desde allí. */
function capaPorId(id, capaId) {
  if (capaId) { const g = capaLayers[capaId]; return g && g.getLayer(id); }
  return drawn.getLayer(id) || borrGroup.getLayer(id) || propGroup.getLayer(id) || baseGroup.getLayer(id);
}
function nombreArchivo(n) { return (String(n || 'elemento').replace(/[\\/:*?"<>|\n\r]+/g, '_').trim().slice(0, 60)) || 'elemento'; }
function featureDe(l) {
  const f = l.toGeoJSON();
  f.properties = Object.assign({}, (l.feature && l.feature.properties) || {});
  if (!f.properties.cat) f.properties.cat = l instanceof L.Marker ? 'punto' : l instanceof L.Polygon ? 'area' : 'linea';
  delete f.properties.fotos;
  return f;
}
function buildGPX(f) {
  const p = f.properties, g = f.geometry, nombre = xmlEsc(p.nombre || (CATS[p.cat] || {}).n || 'Elemento');
  const desc = xmlEsc([(CATS[p.cat] || {}).n, p.unidad && p.unidad !== '—' ? 'Unidad: ' + p.unidad : '', p.notas].filter(Boolean).join(' · '));
  const pt = (c, tag) => `<${tag} lat="${c[1].toFixed(6)}" lon="${c[0].toFixed(6)}"/>`;
  let cuerpo = '';
  if (g.type === 'Point') cuerpo = `<wpt lat="${g.coordinates[1].toFixed(6)}" lon="${g.coordinates[0].toFixed(6)}"><name>${nombre}</name><desc>${desc}</desc></wpt>`;
  else {
    const anillo = g.type === 'Polygon' ? g.coordinates[0].slice() : g.coordinates.slice();
    if (g.type === 'Polygon') { const a = anillo[0], b = anillo[anillo.length - 1]; if (a[0] !== b[0] || a[1] !== b[1]) anillo.push(a); }   // GPX no tiene áreas: se exporta el contorno cerrado
    cuerpo = `<trk><name>${nombre}</name><desc>${desc}</desc><trkseg>${anillo.map(c => pt(c, 'trkpt')).join('')}</trkseg></trk>`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="GIS SIEN 111" xmlns="http://www.topografix.com/GPX/1/1">${cuerpo}</gpx>`;
}
function textoCoordenadas(f) {
  const c = f.geometry.coordinates, ll = L.latLng(c[1], c[0]), r = coordRows(ll), p = f.properties;
  return `${p.nombre || (CATS[p.cat] || {}).n || 'Punto'}\nMGRS: ${r.mgrs}\nUTM: ${r.utm}\nLat, lon: ${r.gd}\nhttps://www.google.com/maps/search/?api=1&query=${ll.lat.toFixed(6)},${ll.lng.toFixed(6)}`;
}
let exportPrep = null;   // archivos ya preparados: así al pulsar se comparte al momento (el móvil lo exige)
window.exportarElemento = (id, capaId) => {
  const l = capaPorId(id, capaId); if (!l) return;
  const f = featureDe(l), nombre = nombreArchivo(f.properties.nombre || (CATS[f.properties.cat] || {}).n);
  const fc = { type: 'FeatureCollection', features: [f] };
  const kml = buildKML(fc, f.properties.nombre || nombre);
  const prep = exportPrep = {
    nombre, f,
    kml: new File([kml], nombre + '.kml', { type: 'application/vnd.google-earth.kml+xml' }),
    gpx: new File([buildGPX(f)], nombre + '.gpx', { type: 'application/gpx+xml' }),
    geojson: new File([JSON.stringify(fc, null, 1)], nombre + '.geojson', { type: 'application/geo+json' }),
    kmz: null
  };
  cargarJSZip().then(() => {
    if (!window.JSZip) return;
    const z = new JSZip(); z.file('doc.kml', kml);
    return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.google-earth.kmz' }).then(b => {
      prep.kmz = new File([b], nombre + '.kmz', { type: 'application/vnd.google-earth.kmz' });
      const bt = $('expKmz'); if (bt && exportPrep === prep) { bt.disabled = false; bt.textContent = 'KMZ'; }
    });
  }).catch(() => {});
  map.closePopup();
  const punto = f.geometry.type === 'Point';
  modal(`<h3>📤 Exportar «${esc(f.properties.nombre || nombre)}»</h3>
    <p class="muted">Elige el formato. Se abre el menú de compartir del móvil (WhatsApp, correo, Drive…) o, si el móvil no lo permite, se guarda en Descargas.</p>
    ${punto ? `<button class="btn" onclick="enviarExport('texto')">📍 Coordenadas en texto (MGRS, UTM, lat-lon)</button>` : ''}
    <div class="exp-fmt">
      <button class="btn" onclick="enviarExport('kml')">KML</button>
      <button class="btn" id="expKmz" onclick="enviarExport('kmz')" disabled>KMZ…</button>
      <button class="btn" onclick="enviarExport('gpx')">GPX</button>
      <button class="btn sec" onclick="enviarExport('geojson')">GeoJSON</button>
    </div>
    <p class="muted">KML/KMZ: Google Earth, OruxMaps, Locus, mapas de Google. GPX: Garmin, Wikiloc, OruxMaps${punto ? '' : ' (las áreas van como contorno cerrado)'}. GeoJSON: programas GIS (QGIS).</p>
    <button class="btn sec" onclick="closeModal()">Cerrar</button>`);
};
function descargarArchivo(file) {
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  toast(`Guardado «${file.name}» en Descargas. Desde allí puedes adjuntarlo en WhatsApp, correo…`, 6000);
}
window.enviarExport = tipo => {
  const prep = exportPrep; if (!prep) return;
  if (tipo === 'texto') {
    const txt = textoCoordenadas(prep.f);
    if (navigator.share) { navigator.share({ title: prep.nombre, text: txt }).catch(() => {}); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast('Coordenadas copiadas: pégalas donde quieras'), () => toast(txt, 10000));
    return;
  }
  const file = prep[tipo];
  if (!file) { toast('Preparando el KMZ, inténtalo en un segundo'); return; }
  if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: file.name }).catch(e => { if (e && e.name !== 'AbortError') descargarArchivo(file); });
  } else descargarArchivo(file);
};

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
