/* GIS SIEN 111 — capas.js: Capas importadas (solo lectura) y lectura de archivos KML / KMZ / GPX / GeoJSON.
   La app se reparte en varios archivos que se cargan en este orden (index.html): nucleo.js, mapa.js, capas.js,
   operaciones.js, posicion.js, app.js. Todos comparten las mismas variables globales. */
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
  const cp = (l.getLatLng ? irAHtml(ll) : '') + (esLinea ? `<button class="btn" onclick="perfilDe(${L.stamp(l)}, '${capa.id}')">${icono('perfil')}Perfil</button>` : '') +
    `<button class="btn" onclick="exportarElemento(${L.stamp(l)}, '${capa.id}')">${icono('export')}Exportar</button>` + (puedeEditar() || puedeProponer() ? `<button class="btn sec" onclick="copiarDeCapa('${capa.id}', ${L.stamp(l)})">${icono('copy')}Copiar a mis dibujos</button>` : '');
  L.popup({ maxWidth: 320 }).setLatLng(ll).setContent(`<div class="pop"><b>${esc(p.nombre || '(sin nombre)')}</b>
    <table><tr><td>Capa</td><td>${esc(capa.nombre)}${p.carpeta ? ' › ' + esc(p.carpeta) : ''}</td></tr>${coordTable(ll)}</table>
    ${desc ? `<div class="desc">${esc(desc)}</div>` : ''}<div class="acc">${cp}</div></div>`).openOn(map);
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
  $('capList').innerHTML = '<div class="grupo">' + capas.map((c, i) => {
    const n = capaCache[c.id] ? capaCache[c.id].features.length + ' elementos' : 'cargando…';
    return `<div class="row"><input type="checkbox" ${capaVis[c.id] !== false ? 'checked' : ''} onchange="verCapa('${c.id}', this.checked)">
      <span class="sw" style="background:${c.color}"></span><div class="t" onclick="zoomCapa('${c.id}')"><div>${esc(c.nombre)}</div><small>${n}${c.forzar ? ' · color único' : ''}</small></div>
      ${esAdmin() || !op.id ? `<button class="btn sec sm" title="Cambiar la capa" onclick="editCapa(${i})">${icono('edit')}</button>` : ''}</div>`;
  }).join('') + '</div>';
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
    // La capa es de la operación en la que se añadió: si mientras se sube se cambia a otra, se añade a la suya en segundo plano
    const opId = op.id, opNombre = op.nombre;
    const aLaSuya = async capa => {
      const pend = guardadoPendiente(opId), d = pend ? pend.data : await DB.get('op:' + opId);
      if (!d) { toast(`No se pudo añadir la capa a «${opNombre}»: ábrela y vuelve a añadirla`, 7000); return; }
      const data = JSON.parse(JSON.stringify(d));
      data.id = opId; data.capas = (data.capas || []).concat([capa]);
      await DB.set('op:' + opId, data);
      await enqueue({ tipo: 'guardar', opId, data });
      toast(`Capa añadida a «${opNombre}»`, 4000); doSync();
    };
    const local = () => {
      const id = 'local_' + Date.now();
      capaCache[id] = fc; DB.set('capa:' + id, fc);
      const capa = { id, nombre, color, forzar: false, local: true };
      if (op.id !== opId) { aLaSuya(capa); return; }
      op.capas = op.capas || []; op.capas.push(capa); buildCapa(capa); renderCapList(); setDirty(true); zoomCapa(id);
      toast(op.id ? 'Sin conexión: capa guardada en el móvil. Se subirá al guardar con cobertura.' : 'Capa añadida al mapa libre', 4000);
    };
    if (!op.id) { local(); return; }
    toast('Subiendo capa…', 20000);
    api('subirCapa', nombre, JSON.stringify(fc)).then(id => {
      capaCache[id] = fc; DB.set('capa:' + id, fc);
      const capa = { id, nombre, color, forzar: false };
      if (op.id !== opId) { aLaSuya(capa); return; }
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
    await cargarJSZip();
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
