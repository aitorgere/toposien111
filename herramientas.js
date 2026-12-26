/* GIS SIEN 111 — Herramientas de dibujo (círculo, elipse, mano alzada) y de medición (distancia, área).
   Se carga después de app.js y usa sus funciones globales. */
(function () {
  'use strict';
  if (typeof L === 'undefined' || typeof map === 'undefined' || !map.pm) return;

  /* ---------- Estilos e iconos ---------- */
  const svg = s => `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#2C2C2E' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>${s}</svg>`)}")`;
  const css = document.createElement('style');
  css.textContent = `
    .leaflet-pm-toolbar .leaflet-pm-icon-polyline { background-image: ${svg("<path d='M7 17L17 7'/><circle cx='5.5' cy='18.5' r='2'/><circle cx='18.5' cy='5.5' r='2'/>")} !important; }
    .leaflet-pm-toolbar .leaflet-pm-icon-polygon { background-image: ${svg("<path d='M6 18L16 5l3 13z'/><circle cx='6' cy='18' r='1.8'/><circle cx='16' cy='5' r='1.8'/><circle cx='19' cy='18' r='1.8'/>")} !important; }
    .leaflet-pm-toolbar .leaflet-pm-icon-rectangle { background-image: ${svg("<rect x='5' y='6' width='14' height='12'/>")} !important; }
    .leaflet-pm-toolbar .leaflet-pm-icon-circle { background-image: ${svg("<circle cx='12' cy='12' r='7.5'/><circle cx='12' cy='12' r='1'/>")} !important; }
    .leaflet-pm-toolbar .leaflet-pm-icon-marker { background-image: ${svg("<path d='M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z'/><circle cx='12' cy='10' r='2.4'/>")} !important; }
    .leaflet-pm-toolbar .leaflet-pm-icon-edit { background-image: ${svg("<path d='M5 6l9 3 5 9'/><rect x='3' y='4' width='4' height='4'/><rect x='12' y='7' width='4' height='4'/><rect x='17' y='16' width='4' height='4'/>")} !important; }
    .leaflet-pm-toolbar .leaflet-pm-icon-drag { background-image: ${svg("<path d='M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3'/>")} !important; }
    .leaflet-pm-toolbar .leaflet-pm-icon-delete { background-image: ${svg("<path d='M9 20h11M5 15l9-10 6 5.5L12 20H9z'/><path d='M10 9.5l6 5.5'/>")} !important; }
    .leaflet-pm-toolbar .gis-ic-elipse { background-image: ${svg("<ellipse cx='12' cy='12' rx='9' ry='5.5'/>")} !important; }
    .leaflet-pm-toolbar .gis-ic-mano { background-image: ${svg("<path d='M3 15c3-7 5-7 6-3s3 5 5 0 3-6 7-5'/>")} !important; }
    .leaflet-pm-toolbar .gis-ic-reja { background-image: ${svg("<rect x='4' y='4' width='16' height='16'/><path d='M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16'/>")} !important; }
    .leaflet-pm-toolbar .gis-ic-track { background-image: ${svg("<circle cx='5' cy='18' r='2'/><circle cx='19' cy='6' r='2'/><path d='M7 18c5 0 2-6 6-6s2-6 4-6'/>")} !important; }
    .leaflet-pm-toolbar .gis-ic-mdist { background-image: ${svg("<path d='M3 16L16 3l5 5L8 21z'/><path d='M7 12l2.5 2.5M10.5 8.5L12 10M14 5l2.5 2.5'/>")} !important; }
    .leaflet-pm-toolbar .gis-ic-marea { background-image: ${svg("<path d='M4 7l7-3 9 6-4 10-11-2z'/><path d='M8.5 15.5l6-7'/>")} !important; }
    .leaflet-pm-toolbar .gis-ic-perfil { background-image: ${svg("<path d='M3 4v16h18'/><path d='M5 16l4-6 4 4 3-5 4 6'/>")} !important; }
    .gis-ic-track.grabando { animation: gisBlink 1s steps(2) infinite; }
    @keyframes gisBlink { 50% { opacity: .35; } }
    .leaflet-pm-toolbar .control-icon { background-repeat: no-repeat; background-position: center; }
    #herrBar { position: absolute; top: calc(58px + env(safe-area-inset-top) + var(--sb)); left: 56px; right: 62px; margin: 0 auto; z-index: 1050; width: fit-content;
      background: rgba(255,255,255,.98); color: var(--tinta); border-radius: 18px; padding: 12px 10px; font-size: 14px; max-width: 440px;
      box-shadow: 0 6px 24px rgba(0,0,0,.24); text-align: center; }
    #herrBar .res { font-size: 18px; line-height: 23px; font-weight: 700; letter-spacing: -.2px; font-variant-numeric: tabular-nums; }
    #herrBar .res .rec { color: var(--rojo); } #herrBar .res .rec .ic { width: 16px; height: 16px; vertical-align: -2px; }
    #herrBar .sub { font-size: 13px; line-height: 17px; color: var(--gris2); }
    #herrBar button, #rejaBar button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; margin: 8px 3px 0; padding: 8px 14px; border: 0; border-radius: 11px; font-size: 15px; font-weight: 600; cursor: pointer; background: var(--relleno); color: var(--azul); }
    #herrBar button.pri, #rejaBar button.v { background: var(--azul); color: #fff; }
    #herrBar button .ic { width: 18px; height: 18px; }
    #herrBar button.cruz { min-height: 46px; font-size: 16px; padding: 10px 20px; }
    #herrBar button:not(.cruz) { margin: 8px 1px 0; padding: 8px 9px; font-size: 14.5px; }
    #herrBar button:disabled { opacity: .45; }
    .gis-herr .leaflet-interactive { pointer-events: none !important; }
    .gis-herr, .gis-herr .leaflet-grab, .gis-herr .leaflet-interactive { cursor: crosshair !important; }
    .gis-mano { touch-action: none; }
    .med-tip { background: #e11d48; color: #fff; border: 0; border-radius: 8px; font-weight: 700; font-size: 12.5px; padding: 3px 8px; }
    .med-tip:before { display: none; }
  `;
  document.head.appendChild(css);
  const bar = document.createElement('div');
  bar.id = 'herrBar'; bar.hidden = true;
  document.body.appendChild(bar);
  L.DomEvent.disableClickPropagation(bar);

  const ROJO = '#e11d48';
  // En móvil el dedo tapa el punto: se marca con la cruz roja del centro del mapa
  const TACTIL = !!((window.matchMedia && matchMedia('(pointer: coarse)').matches) || L.Browser.mobile);
  const BTN_CRUZ = '<button class="pri cruz" onclick="gisHerr.puntoCruz()">' + icono('plus') + 'Punto en la cruz</button>';
  const AYUDA_CRUZ = TACTIL ? 'Mueve el mapa hasta poner la cruz roja en el punto y pulsa «＋ Punto»' : 'Haz clic en el mapa (o usa la cruz roja del centro)';
  // La cruz roja se coloca exactamente en el centro real del mapa (en la app instalada en el móvil,
  // la barra de estado desplaza el mapa y el CSS dejaba la cruz unos píxeles por encima)
  function colocarCruz() {
    const cruz = document.getElementById('cross'); if (!cruz) return;
    const r = map.getContainer().getBoundingClientRect();
    cruz.style.position = 'fixed';
    cruz.style.left = (r.left + r.width / 2) + 'px';
    cruz.style.top = (r.top + r.height / 2) + 'px';
  }
  // Fuerza a Leaflet a releer el tamaño y la posición del mapa (si no, al tocar marca desplazado)
  function refrescarMapa() { try { map.invalidateSize({ pan: false }); } catch (e) {} colocarCruz(); }
  colocarCruz();
  map.on('resize', colocarCruz);
  window.addEventListener('resize', refrescarMapa);
  window.addEventListener('orientationchange', () => setTimeout(refrescarMapa, 300));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(refrescarMapa, 200); });
  setTimeout(refrescarMapa, 500); setTimeout(refrescarMapa, 2000);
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
    try { map.invalidateSize({ pan: false }); } catch (e) {}
    colocarCruz();
    map.doubleClickZoom.disable();
    map.getContainer().classList.add('gis-herr');
    if (window.innerWidth < 700) { const p = document.getElementById('panel'); if (p) p.hidden = true; }
  }
  function cancelarModo() {
    if (!modo) return;
    if (modo === 'mano') finMano(true);
    map.off('click', clickElipse).off('mousemove', moverElipse).off('click', clickMed).off('mousemove', moverMed).off('move', centroMovido);
    map.doubleClickZoom.enable();
    map.dragging.enable();
    map.touchZoom.enable();
    if (map.tap) map.tap.enable();
    map.getContainer().classList.remove('gis-herr', 'gis-mano');
    tmp.clearLayers();
    if (modo === 'mdist' || modo === 'marea') { if (medLinea && mPts.length < (modo === 'marea' ? 3 : 2)) medidas.removeLayer(medLinea); medVertices.forEach(v => medidas.removeLayer(v)); }
    modo = null; ePts = []; mPts = []; medLinea = null; medVertices = [];
    barraResto();
  }
  function barraResto() {
    if (grabando) { barraTrack(); return; }
    if (medidas.getLayers().length) barra('<button onclick="gisHerr.cerrarMedidas()">Borrar mediciones</button>');
    else bar.hidden = true;
  }
  map.on('pm:drawstart', () => { if (modo) cancelarModo(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modo) cancelarModo(); });

  /* ---------- Alta de cualquier dibujo (sustituye al manejador de app.js) ---------- */
  function alCrear(l, shape) {
    let nota = '';
    if (shape === 'Circle' && l instanceof L.Circle) {
      [drawn, propGroup, borrGroup].forEach(g => g.hasLayer(l) && g.removeLayer(l));
      map.removeLayer(l);
      const r = circuloAPoligono(l); l = r.poly; nota = r.nota;
    }
    l.feature = { type: 'Feature', properties: { cat: DEF_CAT[kindOf(l)], unidad: '—', notas: nota } };
    if (puedeEditar()) {
      if (!drawn.hasLayer(l)) drawn.addLayer(l);
      prepareLayer(l, 'main'); pending = l; featureForm(l, true, false);
    } else if (puedeProponer()) {   // en una operación: a su capa privada; luego puede solicitar publicarlo
      [drawn, propGroup].forEach(g => g.hasLayer(l) && g.removeLayer(l));
      if (!borrGroup.hasLayer(l)) borrGroup.addLayer(l);
      prepareLayer(l, 'borr'); pending = l; featureForm(l, true, 'borr');
    } else {
      [drawn, propGroup, borrGroup].forEach(g => g.hasLayer(l) && g.removeLayer(l));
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
    barra(`<div class="res">Elipse</div><div class="sub" id="hTxt">1/3 · Marca el centro</div><div class="sub">${AYUDA_CRUZ}</div>${BTN_CRUZ}<button onclick="gisHerr.cancelar()">Cancelar</button>`);
    map.on('click', clickElipse).on('mousemove', moverElipse).on('move', centroMovido);
  }
  function previaElipse(B) {
    tmp.clearLayers();
    if (ePts.length === 1 && B) L.polyline([ePts[0], B], { color: ROJO, dashArray: '5 5', weight: 2, interactive: false }).addTo(tmp);
    if (ePts.length === 2) L.polygon(elipse(ePts[0], ePts[1], B, map.getZoom()).pts, { color: ROJO, dashArray: '5 5', weight: 2, fillOpacity: .08, interactive: false }).addTo(tmp);
  }
  function moverElipse(e) { if (!TACTIL) previaElipse(e.latlng); }
  function centroMovido() {
    if (!TACTIL) return;
    if (modo === 'elipse') previaElipse(map.getCenter());
    else if (modo === 'mdist' || modo === 'marea') pintarMed(map.getCenter());
  }
  function clickElipse(e) {
    ePts.push(e.latlng);
    const t = document.getElementById('hTxt');
    if (ePts.length === 1) { t.textContent = '2/3 · Marca el extremo del eje largo'; previaElipse(TACTIL ? map.getCenter() : null); }
    else if (ePts.length === 2) { t.textContent = '3/3 · Marca hasta dónde llega la anchura'; previaElipse(TACTIL ? map.getCenter() : null); }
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
    map.touchZoom.disable();
    if (map.tap) map.tap.disable();
    cont.classList.add('gis-mano');
    barra('<div class="res">Mano alzada</div><div class="sub">Dibuja arrastrando el dedo (el mapa queda quieto). Si acabas cerca del punto de inicio, se cierra como área.</div><button onclick="gisHerr.cancelar()">Cancelar</button>');
  }
  function enControl(t) { return t && t.closest && t.closest('.leaflet-control, #herrBar, #panel, #topbar, #modal'); }
  function empezarTrazo(ll) {
    trazo = [ll];
    tmp.clearLayers();
    trazoPrev = L.polyline(trazo, { color: ROJO, weight: 4, interactive: false }).addTo(tmp);
  }
  function seguirTrazo(ll) {
    const ult = trazo[trazo.length - 1];
    if (map.latLngToContainerPoint(ll).distanceTo(map.latLngToContainerPoint(ult)) >= 3) { trazo.push(ll); trazoPrev.setLatLngs(trazo); }
  }
  // Dedo (móvil y tableta): eventos táctiles, que el navegador no convierte en desplazamiento del mapa
  const opt = { capture: true, passive: false };
  cont.addEventListener('touchstart', e => {
    if (modo !== 'mano' || enControl(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    if (e.touches.length === 1) empezarTrazo(map.mouseEventToLatLng(e.touches[0]));
  }, opt);
  cont.addEventListener('touchmove', e => {
    if (modo !== 'mano') return;
    e.preventDefault(); e.stopPropagation();
    if (trazo && e.touches.length === 1) seguirTrazo(map.mouseEventToLatLng(e.touches[0]));
  }, opt);
  const finTactil = e => { if (modo === 'mano' && trazo) { e.preventDefault(); e.stopPropagation(); finMano(false); } };
  cont.addEventListener('touchend', finTactil, opt);
  cont.addEventListener('touchcancel', finTactil, opt);
  // Ratón y lápiz
  const tactil = e => e.pointerType === 'touch';
  cont.addEventListener('pointerdown', e => {
    if (modo !== 'mano' || tactil(e) || enControl(e.target) || (e.button && e.button !== 0)) return;
    e.preventDefault(); e.stopPropagation();
    empezarTrazo(map.mouseEventToLatLng(e));
    try { cont.setPointerCapture(e.pointerId); } catch (err) {}
  }, true);
  cont.addEventListener('pointermove', e => {
    if (modo !== 'mano' || !trazo || tactil(e)) return;
    e.preventDefault();
    seguirTrazo(map.mouseEventToLatLng(e));
  }, true);
  const soltar = e => { if (modo === 'mano' && trazo && !tactil(e)) { e.preventDefault(); finMano(false); } };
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
  let modoPerfil = false, ultimoTramo = null;   // perfil de elevación: se marcan los puntos igual que al medir una distancia
  function iniciarMedida(tipo, perfil) {
    activarModo(tipo);
    modoPerfil = tipo === 'mdist' && perfil === true;
    mPts = []; medVertices = [];
    medLinea = (tipo === 'marea' ? L.polygon([], estiloMed) : L.polyline([], estiloMed)).addTo(medidas);
    map.on('click', clickMed).on('mousemove', moverMed).on('move', centroMovido);
    pintarMed(TACTIL ? map.getCenter() : null);
  }
  function clickMed(e) {
    mPts.push(e.latlng);
    medVertices.push(L.circleMarker(e.latlng, { radius: TACTIL ? 6 : 4, color: '#fff', weight: 1.5, fillColor: ROJO, fillOpacity: 1, interactive: false, pmIgnore: true }).addTo(medidas));
    pintarMed(TACTIL ? map.getCenter() : null);
  }
  function moverMed(e) { if (!TACTIL) pintarMed(e.latlng); }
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
    const pts = cursor && mPts.length && cursor.distanceTo(mPts[mPts.length - 1]) > 0.5 ? mPts.concat([cursor]) : mPts;
    medLinea.setLatLngs(pts);
    const t = textoMed(pts, modo), min = modo === 'mdist' ? 2 : 3;
    const titulo = modo === 'mdist' ? (modoPerfil ? icono('perfil') + ' Perfil de elevación' : 'Medir distancia') : 'Medir área';
    const fin = modoPerfil ? 'Ver perfil' : 'Terminar';
    const ayuda = !mPts.length ? (modoPerfil ? 'Marca el punto de inicio' : 'Marca el primer punto') : mPts.length < min ? (modoPerfil ? 'Marca el punto final' : 'Marca el siguiente punto') : `Añade puntos intermedios o pulsa ${fin}`;
    barra(`<div class="sub">${titulo}</div><div class="res">${t ? t.res : '—'}</div><div class="sub">${t && t.sub ? t.sub + ' · ' : ''}${ayuda}</div>
      ${mPts.length ? '' : `<div class="sub">${AYUDA_CRUZ}</div>`}${BTN_CRUZ}<br>
      <button onclick="gisHerr.deshacer()" ${mPts.length ? '' : 'disabled'}>Deshacer</button>
      <button class="pri" onclick="gisHerr.terminar()" ${mPts.length >= min ? '' : 'disabled'}>${fin}</button>
      <button onclick="gisHerr.cerrarMedidas()">Cerrar</button>`);
  }
  function deshacer() {
    if (!mPts.length) return;
    mPts.pop(); const v = medVertices.pop(); if (v) medidas.removeLayer(v);
    pintarMed(TACTIL ? map.getCenter() : null);
  }
  function terminarMed() {
    const tipo = modo, pts = mPts.slice(), linea = medLinea, t = textoMed(pts, tipo), eraPerfil = modoPerfil;
    if (!t) return;
    modoPerfil = false;
    if (tipo === 'mdist') ultimoTramo = pts.slice();
    linea.setLatLngs(pts);
    const donde = tipo === 'marea' ? linea.getBounds().getCenter() : pts[pts.length - 1];
    L.tooltip({ permanent: true, direction: 'top', className: 'med-tip', offset: [0, -6] }).setLatLng(donde).setContent(t.res).addTo(medidas);
    map.off('click', clickMed).off('mousemove', moverMed).off('move', centroMovido);
    medLinea = null; medVertices = []; mPts = [];
    modo = null;
    map.doubleClickZoom.enable();
    map.getContainer().classList.remove('gis-herr');
    barra(`<div class="sub">${tipo === 'mdist' ? 'Distancia' : 'Área'}</div><div class="res">${t.res}</div>${t.sub && tipo === 'marea' ? `<div class="sub">${t.sub}</div>` : ''}
      ${tipo === 'mdist' ? '<button class="pri" onclick="gisHerr.perfilUltimo()">' + icono('perfil') + 'Perfil</button>' : ''}
      <button class="${tipo === 'mdist' ? '' : 'pri'}" onclick="${eraPerfil ? 'gisHerr.perfil()' : `gisHerr.medir('${tipo}')`}">${eraPerfil ? 'Otro perfil' : 'Otra medición'}</button>
      <button onclick="gisHerr.cerrarMedidas()">Borrar mediciones</button>`);
    if (eraPerfil && window.gisElev) gisElev.perfil(pts, 'Perfil de elevación');
  }
  function cerrarMedidas() { cancelarModo(); medidas.clearLayers(); bar.hidden = true; barraResto(); }

  function puntoCruz() {
    const ll = map.getCenter();
    if (modo === 'elipse') clickElipse({ latlng: ll });
    else if (modo === 'mdist' || modo === 'marea') clickMed({ latlng: ll });
  }
  /* ---------- Grabar track GPS (ruta andada) → línea + GPX ----------
     Va aparte de las demás herramientas: se puede medir, dibujar o recibir cambios de la operación sin cortar la grabación.
     Mantiene la pantalla encendida (con la pantalla apagada el móvil para el GPS de la app) y guarda los puntos
     en el móvil cada poco: si la app se cierra o se reinicia, al volver se ofrece continuar o guardar el track. */
  const TRK_KEY = 'gis_track_en_curso', TRK_ACC_MAX = 50;
  const trkGroup = L.featureGroup().addTo(map);
  let trkId = null, trkPts = [], trkLine = null, trkT0 = 0, grabando = false, trkPantalla = null, trkGuardadoT = 0, trkUltAcc = null;
  function distPts(pts) { let d = 0; for (let i = 1; i < pts.length; i++) d += L.latLng(pts[i - 1].lat, pts[i - 1].lon).distanceTo(L.latLng(pts[i].lat, pts[i].lon)); return d; }
  function fmtDur(ms) { const s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + 'h ' : '') + m + 'm ' + (ss < 10 ? '0' : '') + ss + 's'; }
  function marcaBoton(on) { document.querySelectorAll('.gis-ic-track').forEach(e => e.classList.toggle('grabando', on)); }
  function barraTrack() {
    if (modo) return;   // la barra la está usando otra herramienta; se vuelve a mostrar al acabar
    const espera = trkUltAcc != null && trkUltAcc > TRK_ACC_MAX ? ` · esperando GPS preciso (±${Math.round(trkUltAcc)} m)` : '';
    barra(`<div class="res"><span class="rec">${icono('rec')}</span> Grabando track</div><div class="sub">${trkPts.length} puntos · ${fmtLen(distPts(trkPts))} · ${fmtDur(Date.now() - trkT0)}${espera}</div>
      <div class="sub">Deja la app abierta: la pantalla se queda encendida mientras graba</div>
      <button class="pri" onclick="gisHerr.pararTrack()">${icono('stop')}Parar y guardar</button>
      <button onclick="gisHerr.cancelarTrack()">Cancelar</button>`);
  }
  let trkGuardadoN = 0;
  function trkPersistir(forzar) {
    if (!grabando || (!forzar && Date.now() - trkGuardadoT < 10000 && trkPts.length - trkGuardadoN < 5)) return;
    trkGuardadoT = Date.now(); trkGuardadoN = trkPts.length;
    lsSet(TRK_KEY, JSON.stringify({ t0: trkT0, act: Date.now(), pts: trkPts }));
  }
  async function trkPedirPantalla() {
    try { if (grabando && navigator.wakeLock && !document.hidden && !trkPantalla) { trkPantalla = await navigator.wakeLock.request('screen'); trkPantalla.addEventListener('release', () => { trkPantalla = null; }); } } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => {
    if (!grabando) return;
    if (document.hidden) trkPersistir(true);
    else trkPedirPantalla();
  });
  window.addEventListener('pagehide', () => trkPersistir(true));
  document.addEventListener('pointerdown', () => { if (grabando && !trkPantalla) trkPedirPantalla(); }, true);
  function trkPintar() {
    if (!trkLine) trkLine = L.polyline([], { color: '#2563eb', weight: 4, interactive: false, pmIgnore: true }).addTo(trkGroup);
    trkLine.setLatLngs(trkPts.map(q => [q.lat, q.lon]));
  }
  function trkFix(p) {
    const lat = p.coords.latitude, lon = p.coords.longitude, acc = p.coords.accuracy || 999;
    trkUltAcc = acc;
    if (acc > TRK_ACC_MAX) { barraTrack(); return; }   // fix malo (inicio, bajo techo): no ensucia el track
    const last = trkPts[trkPts.length - 1];
    // mínimo 3 m entre puntos (más si el GPS va impreciso: así, parado, no se dibuja una maraña)
    if (last && L.latLng(last.lat, last.lon).distanceTo(L.latLng(lat, lon)) < Math.max(3, acc * 0.4)) { barraTrack(); return; }
    trkPts.push({ lat, lon, ele: p.coords.altitude != null ? p.coords.altitude : null, t: p.timestamp || Date.now() });
    trkPintar(); barraTrack(); trkPersistir(false);
  }
  function trkGPS() {
    if (trkId !== null) return;
    trkId = navigator.geolocation.watchPosition(trkFix, e => { if (e && e.code !== 3) toast('GPS: ' + e.message, 4000); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
  }
  function trackLimpiar() {   // detiene el GPS, quita la línea en vivo y olvida lo guardado
    if (trkId !== null) { try { navigator.geolocation.clearWatch(trkId); } catch (e) {} trkId = null; }
    if (trkLine) { trkGroup.removeLayer(trkLine); trkLine = null; }
    try { if (trkPantalla) trkPantalla.release(); } catch (e) {}
    trkPantalla = null; trkPts = []; grabando = false; trkUltAcc = null; marcaBoton(false);
    lsDel(TRK_KEY);
  }
  function iniciarTrack(continuar) {
    if (grabando) { barraTrack(); return; }
    if (!navigator.geolocation) { toast('Este navegador no da ubicación'); return; }
    if (modo) cancelarModo();
    grabando = true; trkLine = null;
    if (continuar && continuar.pts) { trkPts = continuar.pts; trkT0 = continuar.t0 || Date.now(); trkPintar(); }
    else { trkPts = []; trkT0 = Date.now(); }
    map.closePopup();
    if (window.innerWidth < 700) { const p = document.getElementById('panel'); if (p) p.hidden = true; }
    marcaBoton(true);
    trkGPS(); trkPedirPantalla(); trkPersistir(true);
    barraTrack();
  }
  function cancelarTrack() {
    const n = trkPts.length;
    const fin = () => { trackLimpiar(); bar.hidden = true; barraResto(); };
    if (n < 10) fin(); else confirmBox(`¿Descartar el track grabado (${n} puntos, ${fmtLen(distPts(trkPts))})?`, 'Descartar', fin);
  }
  function guardarTrack(pts) {
    if (pts.length < 2) { bar.hidden = true; barraResto(); toast('Track demasiado corto: necesita al menos 2 puntos', 4000); return; }
    const l = L.polyline(pts.map(q => [q.lat, q.lon])); l.addTo(map);
    alCrear(l, 'Track');
    if (l.feature) {
      if (!l.feature.properties.nombre) l.feature.properties.nombre = 'Track ' + new Date(pts[0].t || Date.now()).toLocaleString('es', { hour: '2-digit', minute: '2-digit' });
      const f = document.getElementById('fNom'); if (f && !f.value) f.value = l.feature.properties.nombre;
    }
    window.__ultimoGPX = { nombre: (l.feature && l.feature.properties.nombre) || 'track', gpx: buildGPX(pts, (l.feature && l.feature.properties.nombre) || 'Track') };
    barra(`<div class="res">Track guardado ✓</div><div class="sub">${pts.length} puntos · ${fmtLen(distPts(pts))}</div>
      <button class="pri" onclick="gisHerr.descargarGPX()">${icono('download')}Descargar GPX</button>
      <button onclick="gisHerr.cerrarBarra()">Cerrar</button>`);
  }
  function pararTrack() {
    const pts = trkPts.slice();
    trackLimpiar();
    guardarTrack(pts);
  }
  // Track que se quedó a medias (la app se cerró, se reinició el móvil…): se ofrece continuar o guardarlo
  function revisarTrack() {
    if (grabando) return;
    let d = null; try { d = JSON.parse(lsGet(TRK_KEY) || 'null'); } catch (e) {}
    if (!d || !Array.isArray(d.pts) || !d.pts.length) { lsDel(TRK_KEY); return; }
    if (Date.now() - (d.act || 0) > 24 * 3600e3) { lsDel(TRK_KEY); return; }
    if (!$('modal').hidden) { setTimeout(revisarTrack, 3000); return; }   // hay otro diálogo abierto: luego
    window.__trkPendiente = d;
    modal(`<h3>Track sin terminar</h3><p>Se estaba grabando un track cuando se cerró la app: ${d.pts.length} puntos, ${fmtLen(distPts(d.pts))}, empezado ${hace(d.t0)}.</p>
      <button class="btn" id="tkSeguir">Continuar grabando</button><button class="btn sec" id="tkGuardar">Guardarlo ya</button><button class="btn del" id="tkTirar">Descartar</button>`);
    $('tkSeguir').onclick = () => { closeModal(); iniciarTrack(d); };
    $('tkGuardar').onclick = () => { closeModal(); lsDel(TRK_KEY); guardarTrack(d.pts); };
    $('tkTirar').onclick = () => { closeModal(); lsDel(TRK_KEY); };
  }
  function buildGPX(pts, nombre) {
    const x = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
    const seg = pts.map(q => `<trkpt lat="${q.lat.toFixed(7)}" lon="${q.lon.toFixed(7)}">${q.ele != null ? `<ele>${(+q.ele).toFixed(1)}</ele>` : ''}${q.t ? `<time>${new Date(q.t).toISOString()}</time>` : ''}</trkpt>`).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="GIS SIEN 111" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${x(nombre)}</name><trkseg>${seg}</trkseg></trk></gpx>`;
  }
  function descargarArchivo(nombre, texto, mime) {
    try {
      const blob = new Blob([texto], { type: mime || 'application/octet-stream' }), url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (e) { toast('No se pudo descargar el archivo: ' + e.message, 5000); }
  }
  function descargarGPX() {
    const g = window.__ultimoGPX; if (!g) { toast('No hay ningún track reciente'); return; }
    descargarArchivo((g.nombre || 'track').replace(/[\\/:*?"<>|]+/g, '_') + '.gpx', g.gpx, 'application/gpx+xml');
  }
  window.gisGPX = { build: buildGPX, descargar: descargarArchivo };

  window.gisHerr = {
    puntoCruz,
    cancelar: () => { cancelarModo(); barraResto(); },
    medir: iniciarMedida, deshacer, terminar: terminarMed, cerrarMedidas,
    grabarTrack: () => iniciarTrack(), pararTrack, cancelarTrack, descargarGPX, revisarTrack, grabando: () => grabando,
    perfil: () => iniciarMedida('mdist', true),
    perfilUltimo: () => { if (ultimoTramo && window.gisElev) gisElev.perfil(ultimoTramo, 'Perfil de elevación'); },
    cerrarBarra: () => { bar.hidden = true; barraResto(); }
  };

  /* ---------- Botones en la barra de herramientas ---------- */
  const T = map.pm.Toolbar;
  const crear = (name, block, title, className, onClick) => { try { T.createCustomControl({ name, block, title, className, toggle: false, onClick }); } catch (e) { console.warn('control', name, e); } };
  crear('gisElipse', 'draw', 'Dibujar elipse', 'gis-ic-elipse', iniciarElipse);
  crear('gisMano', 'draw', 'Dibujar a mano alzada', 'gis-ic-mano', iniciarMano);
  crear('gisMedirDist', 'custom', 'Medir distancia (no se guarda)', 'gis-ic-mdist', () => iniciarMedida('mdist'));
  crear('gisMedirArea', 'custom', 'Medir área (no se guarda)', 'gis-ic-marea', () => iniciarMedida('marea'));
  crear('gisPerfil', 'custom', 'Perfil de elevación entre puntos', 'gis-ic-perfil', () => iniciarMedida('mdist', true));
  crear('gisReja', 'draw', 'Enrejillado: cuadrícula A1, B2, C3… sobre un área', 'gis-ic-reja', () => { if (window.gisReja) gisReja.iniciar(); });
  crear('gisTrack', 'custom', 'Grabar track GPS (ruta andada → línea + GPX)', 'gis-ic-track', () => iniciarTrack());

  const _applyPermissions = applyPermissions;
  applyPermissions = function (ligero) {
    if (ligero) { _applyPermissions(true); return; }
    if (modo) cancelarModo();
    _applyPermissions.apply(this, arguments);
    const dibuja = puedeEditar() || puedeProponer(), edita = puedeEditar();
    try {
      map.pm.removeControls();
      map.pm.addControls({
        position: 'topleft',
        drawPolyline: dibuja, drawPolygon: dibuja, drawRectangle: dibuja, drawCircle: dibuja, drawMarker: dibuja,
        gisElipse: dibuja, gisMano: dibuja, gisReja: dibuja,
        drawCircleMarker: false, drawText: false, cutPolygon: false, rotateMode: false,
        editMode: edita, dragMode: edita, removalMode: edita,
        customControls: true, gisMedirDist: true, gisMedirArea: true, gisPerfil: true, gisTrack: dibuja
      });
      try { T.changeControlOrder(['drawPolyline', 'drawPolygon', 'drawRectangle', 'drawCircle', 'gisElipse', 'gisMano', 'gisReja', 'gisTrack', 'drawMarker']); } catch (e) {}
      map.pm.setGlobalOptions({ layerGroup: edita ? drawn : borrGroup, snappable: true });
    } catch (e) { console.warn('toolbar', e); }
  };
  if (typeof ME !== 'undefined' && ME) applyPermissions();
})();
