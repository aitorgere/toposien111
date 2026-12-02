/* GIS SIEN 111 — Herramientas de dibujo (círculo, elipse, mano alzada) y de medición (distancia, área).
   Se carga después de app.js y usa sus funciones globales. */
(function () {
  'use strict';
  if (typeof L === 'undefined' || typeof map === 'undefined' || !map.pm) return;

  /* ---------- Estilos e iconos ---------- */
  const svg = s => `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#333' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>${s}</svg>`)}")`;
  const css = document.createElement('style');
  css.textContent = `
    .gis-ic-elipse { background-image: ${svg("<ellipse cx='12' cy='12' rx='9' ry='5.5' transform='rotate(-25 12 12)'/>")} !important; }
    .gis-ic-mano { background-image: ${svg("<path d='M3 17c2-5 4-8 6-6s0 6 2 6 3-9 5-9 2 4 5 3'/>")} !important; }
    .gis-ic-mdist { background-image: ${svg("<path d='M4 18L20 6'/><circle cx='4' cy='18' r='1.8' fill='#e11d48' stroke='#e11d48'/><circle cx='20' cy='6' r='1.8' fill='#e11d48' stroke='#e11d48'/><path d='M8 18h3M15 7l1 3'/>")} !important; }
    .gis-ic-marea { background-image: ${svg("<path d='M4 7l7-3 9 6-4 10-11-2z' fill='rgba(225,29,72,.18)' stroke='#e11d48'/><text x='9' y='15' font-size='7' fill='#333' stroke='none' font-family='sans-serif'>m²</text>")} !important; }
    .leaflet-pm-toolbar .gis-ic-elipse, .leaflet-pm-toolbar .gis-ic-mano, .leaflet-pm-toolbar .gis-ic-mdist, .leaflet-pm-toolbar .gis-ic-marea { background-size: 22px 22px; background-repeat: no-repeat; background-position: center; }
    .leaflet-pm-toolbar.leaflet-pm-custom { margin-top: 14px; }
    #herrBar { position: absolute; top: calc(84px + env(safe-area-inset-top)); left: 50%; transform: translateX(-50%); z-index: 1050;
      background: rgba(17,24,39,.92); color: #fff; border-radius: 10px; padding: 8px 10px; font-size: 14px; max-width: min(94vw, 520px);
      box-shadow: 0 2px 10px rgba(0,0,0,.35); text-align: center; }
    #herrBar .res { font: 700 16px/1.3 -apple-system, system-ui, sans-serif; }
    #herrBar .sub { font-size: 12px; opacity: .85; }
    #herrBar button { margin: 6px 3px 0; padding: 7px 11px; border: 0; border-radius: 7px; font-size: 13px; font-weight: 600; cursor: pointer; background: #e5e7eb; color: #111; }
    #herrBar button.pri { background: #a3e635; }
    #herrBar button:disabled { opacity: .45; }
    .gis-herr .leaflet-interactive { pointer-events: none !important; }
    .gis-herr, .gis-herr .leaflet-grab, .gis-herr .leaflet-interactive { cursor: crosshair !important; }
    .gis-mano { touch-action: none; }
    .med-tip { background: #e11d48; color: #fff; border: 0; font-weight: 700; font-size: 12px; padding: 2px 6px; }
    .med-tip:before { display: none; }
  `;
  document.head.appendChild(css);
  const bar = document.createElement('div');
  bar.id = 'herrBar'; bar.hidden = true;
  document.body.appendChild(bar);
  L.DomEvent.disableClickPropagation(bar);

  const ROJO = '#e11d48';
  const tmp = L.featureGroup().addTo(map);       // vista previa mientras se dibuja
  const medidas = L.featureGroup().addTo(map);   // mediciones (no se guardan nunca)
  let modo = null;

  /* ---------- Utilidades ---------- */
  function destino(ll, dist, rumbo) {             // punto a una distancia (m) y rumbo (rad) sobre la esfera
    const R = 6378137, d = dist / R, f1 = ll.lat * Math.PI / 180, l1 = ll.lng * Math.PI / 180;
    const f2 = Math.asin(Math.sin(f1) * Math.cos(d) + Math.cos(f1) * Math.sin(d) * Math.cos(rumbo));
    const l2 = l1 + Math.atan2(Math.sin(rumbo) * Math.sin(d) * Math.cos(f1), Math.cos(d) - Math.sin(f1) * Math.sin(f2));
    return L.latLng(f2 * 180 / Math.PI, l2 * 180 / Math.PI);
  }
  function circuloAPoligono(c) {
    const centro = c.getLatLng(), r = c.getRadius(), pts = [];
    for (let i = 0; i < 72; i++) pts.push(destino(centro, r, i / 72 * 2 * Math.PI));
    return { poly: L.polygon(pts), nota: `Círculo de ${fmtLen(r)} de radio` };
  }
  function elipse(C, A, B, z) {
    const c = map.project(C, z), a = map.project(A, z), b = B ? map.project(B, z) : null;
    const ax = a.subtract(c), ra = Math.max(ax.distanceTo(L.point(0, 0)), 1), th = Math.atan2(ax.y, ax.x);
    let rb = ra * 0.5;
    if (b) { const v = b.subtract(c); rb = Math.max(Math.abs(v.x * Math.sin(th) - v.y * Math.cos(th)), 1); }
    const pts = [];
    for (let i = 0; i < 72; i++) {
      const t = i / 72 * 2 * Math.PI, x = ra * Math.cos(t), y = rb * Math.sin(t);
      pts.push(map.unproject(L.point(c.x + x * Math.cos(th) - y * Math.sin(th), c.y + x * Math.sin(th) + y * Math.cos(th)), z));
    }
    const ejeA = C.distanceTo(A), ejeB = ejeA * rb / ra;
    return { pts, nota: `Elipse de ${fmtLen(2 * ejeA)} × ${fmtLen(2 * ejeB)}` };
  }
  function barra(html) { bar.innerHTML = html; bar.hidden = false; }
  function activarModo(m) {
    cancelarModo();
    try { map.pm.disableDraw(); map.pm.disableGlobalEditMode(); map.pm.disableGlobalRemovalMode(); map.pm.disableGlobalDragMode(); } catch (e) {}
    modo = m;
    map.closePopup();
    map.doubleClickZoom.disable();
    map.getContainer().classList.add('gis-herr');
    if (window.innerWidth < 700) { const p = document.getElementById('panel'); if (p) p.hidden = true; }
  }
  function cancelarModo() {
    if (!modo) return;
    if (modo === 'mano') finMano(true);
    map.off('click', clickElipse).off('mousemove', moverElipse).off('click', clickMed).off('mousemove', moverMed);
    map.doubleClickZoom.enable();
    map.dragging.enable();
    map.getContainer().classList.remove('gis-herr', 'gis-mano');
    tmp.clearLayers();
    if (modo === 'mdist' || modo === 'marea') { if (medLinea && mPts.length < (modo === 'marea' ? 3 : 2)) medidas.removeLayer(medLinea); medVertices.forEach(v => medidas.removeLayer(v)); }
    modo = null; ePts = []; mPts = []; medLinea = null; medVertices = [];
    barraResto();
  }
  function barraResto() {
    if (medidas.getLayers().length) barra('<button onclick="gisHerr.cerrarMedidas()">Borrar mediciones</button>');
    else bar.hidden = true;
  }
  map.on('pm:drawstart', () => { if (modo) cancelarModo(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modo) cancelarModo(); });

  /* ---------- Alta de cualquier dibujo (sustituye al manejador de app.js) ---------- */
  function alCrear(l, shape) {
    let nota = '';
    if (shape === 'Circle' && l instanceof L.Circle) {
      [drawn, propGroup].forEach(g => g.hasLayer(l) && g.removeLayer(l));
      map.removeLayer(l);
      const r = circuloAPoligono(l); l = r.poly; nota = r.nota;
    }
    l.feature = { type: 'Feature', properties: { cat: DEF_CAT[kindOf(l)], unidad: '—', notas: nota } };
    if (puedeEditar()) {
      if (!drawn.hasLayer(l)) drawn.addLayer(l);
      prepareLayer(l, 'main'); pending = l; featureForm(l, true, false);
    } else if (puedeProponer()) {
      if (drawn.hasLayer(l)) drawn.removeLayer(l);
      if (!propGroup.hasLayer(l)) propGroup.addLayer(l);
      prepareLayer(l, 'prop'); pending = l; featureForm(l, true, true);
    } else {
      [drawn, propGroup].forEach(g => g.hasLayer(l) && g.removeLayer(l));
      map.removeLayer(l);
    }
  }
  map.off('pm:create');
  map.on('pm:create', e => alCrear(e.layer, e.shape));

  /* ---------- Elipse: centro → extremo del eje largo → anchura ---------- */
  let ePts = [], ePrev = null;
  function iniciarElipse() {
    activarModo('elipse');
    ePts = [];
    barra('<div class="res">Elipse</div><div class="sub" id="hTxt">1/3 · Toca el centro</div><button onclick="gisHerr.cancelar()">Cancelar</button>');
    map.on('click', clickElipse).on('mousemove', moverElipse);
  }
  function previaElipse(B) {
    tmp.clearLayers();
    if (ePts.length === 1 && B) L.polyline([ePts[0], B], { color: ROJO, dashArray: '5 5', weight: 2, interactive: false }).addTo(tmp);
    if (ePts.length === 2) L.polygon(elipse(ePts[0], ePts[1], B, map.getZoom()).pts, { color: ROJO, dashArray: '5 5', weight: 2, fillOpacity: .08, interactive: false }).addTo(tmp);
  }
  function moverElipse(e) { previaElipse(e.latlng); }
  function clickElipse(e) {
    ePts.push(e.latlng);
    const t = document.getElementById('hTxt');
    if (ePts.length === 1) { t.textContent = '2/3 · Toca el extremo del eje largo'; previaElipse(null); }
    else if (ePts.length === 2) { t.textContent = '3/3 · Toca para fijar la anchura'; previaElipse(null); }
    else {
      const r = elipse(ePts[0], ePts[1], ePts[2], map.getZoom());
      cancelarModo();
      const l = L.polygon(r.pts);
      l.addTo(map);
      alCrear(l, 'Elipse');
      if (l.feature) l.feature.properties.notas = r.nota;
      const f = document.getElementById('fNot'); if (f && !f.value) f.value = r.nota;
    }
  }

  /* ---------- Mano alzada ---------- */
  let trazo = null, trazoPrev = null;
  const cont = map.getContainer();
  function iniciarMano() {
    activarModo('mano');
    map.dragging.disable();
    cont.classList.add('gis-mano');
    barra('<div class="res">Mano alzada</div><div class="sub">Dibuja arrastrando el dedo. Si acabas cerca del punto de inicio, se cierra como área.</div><button onclick="gisHerr.cancelar()">Cancelar</button>');
  }
  function enControl(t) { return t && t.closest && t.closest('.leaflet-control, #herrBar, #panel, #topbar, #modal'); }
  cont.addEventListener('pointerdown', e => {
    if (modo !== 'mano' || enControl(e.target) || (e.button && e.button !== 0)) return;
    e.preventDefault(); e.stopPropagation();
    trazo = [map.mouseEventToLatLng(e)];
    tmp.clearLayers();
    trazoPrev = L.polyline(trazo, { color: ROJO, weight: 3, interactive: false }).addTo(tmp);
    try { cont.setPointerCapture(e.pointerId); } catch (err) {}
  }, true);
  cont.addEventListener('pointermove', e => {
    if (modo !== 'mano' || !trazo) return;
    e.preventDefault();
    const ll = map.mouseEventToLatLng(e), ult = trazo[trazo.length - 1];
    if (map.latLngToContainerPoint(ll).distanceTo(map.latLngToContainerPoint(ult)) >= 3) { trazo.push(ll); trazoPrev.setLatLngs(trazo); }
  }, true);
  const soltar = e => { if (modo === 'mano' && trazo) { e.preventDefault(); finMano(false); } };
  cont.addEventListener('pointerup', soltar, true);
  cont.addEventListener('pointercancel', soltar, true);
  function finMano(cancelado) {
    const pts = trazo; trazo = null; tmp.clearLayers();
    if (cancelado || !pts || pts.length < 2) return;
    const z = map.getZoom();
    const px = L.LineUtil.simplify(pts.map(p => map.project(p, z)), 1.5);
    const lls = px.map(p => map.unproject(p, z));
    if (lls.length < 2) return;
    const cerrado = lls.length >= 4 && map.latLngToContainerPoint(lls[0]).distanceTo(map.latLngToContainerPoint(lls[lls.length - 1])) < 30;
    cancelarModo();
    const l = cerrado ? L.polygon(lls.slice(0, -1)) : L.polyline(lls);
    l.addTo(map);
    alCrear(l, 'Mano');
  }

  /* ---------- Medir distancia y área (no se guardan) ---------- */
  let mPts = [], medLinea = null, medVertices = [];
  const estiloMed = { color: ROJO, weight: 3, dashArray: '7 6', fillColor: ROJO, fillOpacity: .12, interactive: false, pmIgnore: true };
  function iniciarMedida(tipo) {
    activarModo(tipo);
    mPts = []; medVertices = [];
    medLinea = (tipo === 'marea' ? L.polygon([], estiloMed) : L.polyline([], estiloMed)).addTo(medidas);
    map.on('click', clickMed).on('mousemove', moverMed);
    pintarMed();
  }
  function clickMed(e) {
    mPts.push(e.latlng);
    medVertices.push(L.circleMarker(e.latlng, { radius: 4, color: '#fff', weight: 1.5, fillColor: ROJO, fillOpacity: 1, interactive: false, pmIgnore: true }).addTo(medidas));
    pintarMed();
  }
  function moverMed(e) { pintarMed(e.latlng); }
  function textoMed(pts, tipo) {
    if (tipo === 'mdist') {
      if (pts.length < 2) return null;
      const tot = lineLen(pts, false);
      return { res: fmtLen(tot), sub: pts.length > 2 ? `${pts.length - 1} tramos · último ${fmtLen(pts[pts.length - 2].distanceTo(pts[pts.length - 1]))}` : '' };
    }
    if (pts.length < 3) return null;
    return { res: fmtArea(geoArea(pts)), sub: 'Perímetro ' + fmtLen(lineLen(pts, true)) };
  }
  function pintarMed(cursor) {
    if (!modo || (modo !== 'mdist' && modo !== 'marea')) return;
    const pts = cursor && mPts.length ? mPts.concat([cursor]) : mPts;
    medLinea.setLatLngs(pts);
    const t = textoMed(pts, modo), min = modo === 'mdist' ? 2 : 3;
    const titulo = modo === 'mdist' ? 'Medir distancia' : 'Medir área';
    const ayuda = !mPts.length ? 'Toca el primer punto' : mPts.length < min ? 'Toca el siguiente punto' : 'Sigue tocando o pulsa Terminar';
    barra(`<div class="sub">${titulo}</div><div class="res">${t ? t.res : '—'}</div><div class="sub">${t && t.sub ? t.sub + ' · ' : ''}${ayuda}</div>
      <button onclick="gisHerr.deshacer()" ${mPts.length ? '' : 'disabled'}>Deshacer</button>
      <button class="pri" onclick="gisHerr.terminar()" ${mPts.length >= min ? '' : 'disabled'}>Terminar</button>
      <button onclick="gisHerr.cerrarMedidas()">Cerrar</button>`);
  }
  function deshacer() {
    if (!mPts.length) return;
    mPts.pop(); const v = medVertices.pop(); if (v) medidas.removeLayer(v);
    pintarMed();
  }
  function terminarMed() {
    const tipo = modo, pts = mPts.slice(), linea = medLinea, t = textoMed(pts, tipo);
    if (!t) return;
    linea.setLatLngs(pts);
    const donde = tipo === 'marea' ? linea.getBounds().getCenter() : pts[pts.length - 1];
    L.tooltip({ permanent: true, direction: 'top', className: 'med-tip', offset: [0, -6] }).setLatLng(donde).setContent(t.res).addTo(medidas);
    map.off('click', clickMed).off('mousemove', moverMed);
    medLinea = null; medVertices = []; mPts = [];
    modo = null;
    map.doubleClickZoom.enable();
    map.getContainer().classList.remove('gis-herr');
    barra(`<div class="sub">${tipo === 'mdist' ? 'Distancia' : 'Área'}</div><div class="res">${t.res}</div>${t.sub && tipo === 'marea' ? `<div class="sub">${t.sub}</div>` : ''}
      <button class="pri" onclick="gisHerr.medir('${tipo}')">Otra medición</button>
      <button onclick="gisHerr.cerrarMedidas()">Borrar mediciones</button>`);
  }
  function cerrarMedidas() { cancelarModo(); medidas.clearLayers(); bar.hidden = true; }

  window.gisHerr = {
    cancelar: () => { cancelarModo(); barraResto(); },
    medir: iniciarMedida, deshacer, terminar: terminarMed, cerrarMedidas
  };

  /* ---------- Botones en la barra de herramientas ---------- */
  const T = map.pm.Toolbar;
  const crear = (name, block, title, className, onClick) => { try { T.createCustomControl({ name, block, title, className, toggle: false, onClick }); } catch (e) { console.warn('control', name, e); } };
  crear('gisElipse', 'draw', 'Dibujar elipse', 'gis-ic-elipse', iniciarElipse);
  crear('gisMano', 'draw', 'Dibujar a mano alzada', 'gis-ic-mano', iniciarMano);
  crear('gisMedirDist', 'custom', 'Medir distancia (no se guarda)', 'gis-ic-mdist', () => iniciarMedida('mdist'));
  crear('gisMedirArea', 'custom', 'Medir área (no se guarda)', 'gis-ic-marea', () => iniciarMedida('marea'));

  const _applyPermissions = applyPermissions;
  applyPermissions = function () {
    if (modo) cancelarModo();
    _applyPermissions.apply(this, arguments);
    const dibuja = puedeEditar() || puedeProponer(), edita = puedeEditar();
    try {
      map.pm.removeControls();
      map.pm.addControls({
        position: 'topleft',
        drawPolyline: dibuja, drawPolygon: dibuja, drawRectangle: dibuja, drawCircle: dibuja, drawMarker: dibuja,
        gisElipse: dibuja, gisMano: dibuja,
        drawCircleMarker: false, drawText: false, cutPolygon: false, rotateMode: false,
        editMode: edita, dragMode: edita, removalMode: edita,
        customControls: true, gisMedirDist: true, gisMedirArea: true
      });
      try { T.changeControlOrder(['drawPolyline', 'drawPolygon', 'drawRectangle', 'drawCircle', 'gisElipse', 'gisMano', 'drawMarker']); } catch (e) {}
      map.pm.setGlobalOptions({ layerGroup: edita ? drawn : propGroup, snappable: true });
    } catch (e) { console.warn('toolbar', e); }
  };
  if (typeof ME !== 'undefined' && ME) applyPermissions();
})();
