/* ===================== Enrejillado (cuadrícula de referencia rápida: A1, B3, C4…) =====================
   Se guarda como un área más (cat 'reja') con properties.reja = { cols, filas, color }.
   Columnas con letras (A, B, C… de izquierda a derecha) y filas con números (1, 2, 3… de arriba abajo).
   Se publica, se propone y se guarda sin conexión igual que cualquier dibujo. */
(function () {
  const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const MAX_COLS = 26, MAX_FILAS = 40;
  const COLORES = { '#111827': 'Negro', '#dc2626': 'Rojo', '#1d4ed8': 'Azul', '#facc15': 'Amarillo (sobre ortofoto)', '#ffffff': 'Blanco (sobre ortofoto)' };

  const css = document.createElement('style');
  css.textContent = `
    .leaflet-pane > svg path.leaflet-interactive.reja-borde { pointer-events: stroke; }
    .reja-lbl { font: 700 13px/1 -apple-system, system-ui, sans-serif; white-space: nowrap; text-align: center; pointer-events: none;
      text-shadow: 0 0 3px #fff, 0 0 3px #fff, 0 0 2px #fff; }
    .reja-lbl.osc { text-shadow: 0 0 3px #000, 0 0 3px #000, 0 0 2px #000; }
    .reja-cel { font-weight: 700; opacity: .8; }
    .reja-nom { font-size: 12px; font-weight: 600; }
    #rejaBar { position: fixed; left: 50%; bottom: 82px; transform: translateX(-50%); z-index: 1500; background: rgba(255,255,255,.98); color: var(--tinta);
      border-radius: 18px; padding: 10px 14px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; justify-content: center; width: max-content;
      max-width: calc(100vw - 20px); font-size: 15px; box-shadow: 0 6px 24px rgba(0,0,0,.24); }
    #rejaBar button { margin: 0; }
    .reja-dims { display: flex; gap: 10px; } .reja-dims > div { flex: 1; min-width: 0; }
    .reja-casilla { font-size: 21px; line-height: 26px; font-weight: 700; padding: 2px 40px 0 0; }
    .reja-ir { display: flex; gap: 8px; } .reja-ir input { flex: 1; min-width: 0; text-transform: uppercase; }
    .reja-ir input::placeholder { text-transform: none; } .leaflet-container .reja-ir .btn { flex: none; min-height: 44px; border-radius: 10px; color: #fff; }`;
  document.head.appendChild(css);

  const colNombre = i => LETRAS[i] || ('C' + (i + 1));
  const esReja = l => !!(l && l.feature && l.feature.properties && l.feature.properties.reja && l.getBounds);
  const oscuro = c => c === '#facc15' || c === '#ffffff';
  const conf = l => { const r = l.feature.properties.reja; return { cols: Math.max(1, Math.min(MAX_COLS, r.cols | 0 || 1)), filas: Math.max(1, Math.min(MAX_FILAS, r.filas | 0 || 1)), color: /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#111827' }; };

  /* ---------- Geometría ---------- */
  function rejillaDe(l) {
    const b = l.getBounds(), { cols, filas } = conf(l);
    const s = b.getSouth(), n = b.getNorth(), w = b.getWest(), e = b.getEast();
    return { s, n, w, e, cols, filas, dLng: (e - w) / cols, dLat: (n - s) / filas };
  }
  function casillaEn(l, ll) {
    const g = rejillaDe(l);
    if (ll.lat < g.s || ll.lat > g.n || ll.lng < g.w || ll.lng > g.e) return null;
    const c = Math.min(g.cols - 1, Math.floor((ll.lng - g.w) / g.dLng)), f = Math.min(g.filas - 1, Math.floor((g.n - ll.lat) / g.dLat));
    return { c, f, txt: colNombre(c) + (f + 1) };
  }
  function boundsCasilla(l, c, f) {
    const g = rejillaDe(l);
    return L.latLngBounds([g.n - (f + 1) * g.dLat, g.w + c * g.dLng], [g.n - f * g.dLat, g.w + (c + 1) * g.dLng]);
  }
  function medidas(b, cols, filas) {
    const w = b.getSouthWest().distanceTo(b.getSouthEast()), h = b.getSouthWest().distanceTo(b.getNorthWest());
    return { w, h, cw: w / cols, ch: h / filas };
  }
  const m = v => v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + ' km' : Math.round(v) + ' m';

  /* ---------- Todas las rejillas visibles ---------- */
  function rejas() {
    const out = [];
    [drawn, borrGroup, propGroup, baseGroup].forEach(g => { if (g && map.hasLayer(g)) g.eachLayer(l => { if (esReja(l) && l._map) out.push(l); }); });
    return out;
  }
  function casillasEn(ll) {
    const r = [];
    rejas().forEach(l => { const c = casillaEn(l, ll); if (c) r.push({ l, c }); });
    return r;
  }
  const nombreReja = l => l.feature.properties.nombre || 'Enrejillado';

  /* ---------- Dibujo: líneas interiores y rótulos ---------- */
  function construir(l) {
    if (!l._map) return;
    if (!l._rejaLin) { l._rejaLin = L.layerGroup(); l._rejaLbl = L.layerGroup(); }
    l._rejaLin.clearLayers();
    const g = rejillaDe(l), { color } = conf(l), k = l._kind;
    const discont = k === 'prop' ? '4 7' : k === 'borr' ? '2 6' : null;
    const halo = { color: oscuro(color) ? '#000' : '#fff', weight: 4, opacity: .55, interactive: false, pmIgnore: true };
    const lin = { color: k === 'prop' ? '#ea580c' : color, weight: 1.6, opacity: .95, dashArray: discont, interactive: false, pmIgnore: true };
    const add = pts => { l._rejaLin.addLayer(L.polyline(pts, halo)); l._rejaLin.addLayer(L.polyline(pts, lin)); };
    for (let i = 1; i < g.cols; i++) { const x = g.w + i * g.dLng; add([[g.s, x], [g.n, x]]); }
    for (let j = 1; j < g.filas; j++) { const y = g.n - j * g.dLat; add([[y, g.w], [y, g.e]]); }
    if (!map.hasLayer(l._rejaLin)) l._rejaLin.addTo(map);
    if (!map.hasLayer(l._rejaLbl)) l._rejaLbl.addTo(map);
    if (l._path) l._path.classList.add('reja-borde');
    rotular(l);
  }
  function etiqueta(ll, txt, color, clase, ancla) {
    const html = `<div class="reja-lbl ${clase || ''}${oscuro(color) ? ' osc' : ''}" style="color:${color}">${txt}</div>`;
    return L.marker(ll, { icon: L.divIcon({ className: '', html, iconSize: [60, 18], iconAnchor: ancla || [30, 9] }), interactive: false, keyboard: false, pmIgnore: true });
  }
  function rotular(l) {
    if (!l._rejaLbl || !l._map) return;
    l._rejaLbl.clearLayers();
    const g = rejillaDe(l), { color } = conf(l);
    const p0 = map.latLngToContainerPoint([g.n, g.w]), p1 = map.latLngToContainerPoint([g.s, g.e]);
    const cpx = Math.abs(p1.x - p0.x) / g.cols, fpx = Math.abs(p1.y - p0.y) / g.filas;
    const vista = map.getBounds().pad(0.15);
    if (!vista.intersects(l.getBounds())) return;
    const salto = (px, min) => Math.max(1, Math.ceil(min / Math.max(px, 0.1)));
    const sc = salto(cpx, 20), sf = salto(fpx, 16);
    const midLat = (g.s + g.n) / 2, midLng = (g.w + g.e) / 2;
    const off = 11 / Math.max(fpx / g.dLat, 1e-9);            // ~11 px en grados de latitud
    const offX = 16 / Math.max(cpx / g.dLng, 1e-9);           // ~16 px en grados de longitud
    // Letras arriba y abajo; números a izquierda y derecha (fuera del borde)
    for (let i = 0; i < g.cols; i += sc) {
      const x = g.w + (i + .5) * g.dLng;
      l._rejaLbl.addLayer(etiqueta([g.n + off, x], colNombre(i), color));
      l._rejaLbl.addLayer(etiqueta([g.s - off, x], colNombre(i), color));
    }
    for (let j = 0; j < g.filas; j += sf) {
      const y = g.n - (j + .5) * g.dLat;
      l._rejaLbl.addLayer(etiqueta([y, g.w - offX], String(j + 1), color));
      l._rejaLbl.addLayer(etiqueta([y, g.e + offX], String(j + 1), color));
    }
    // Nombre del enrejillado sobre la esquina superior izquierda
    l._rejaLbl.addLayer(etiqueta([g.n + off * 2.8, g.w], '▦ ' + esc(nombreReja(l)), color, 'reja-nom', [0, 9]));
    // Nombre de cada casilla en su centro, solo con casillas grandes en pantalla y solo las que se ven
    if (cpx >= 26 && fpx >= 18) {
      const v = map.getBounds();
      const c0 = Math.max(0, Math.floor((v.getWest() - g.w) / g.dLng)), c1 = Math.min(g.cols - 1, Math.floor((v.getEast() - g.w) / g.dLng));
      const f0 = Math.max(0, Math.floor((g.n - v.getNorth()) / g.dLat)), f1 = Math.min(g.filas - 1, Math.floor((g.n - v.getSouth()) / g.dLat));
      const tam = Math.round(Math.max(12, Math.min(26, Math.min(cpx, fpx * 1.6) / 5)));
      let n = 0;
      for (let j = f0; j <= f1 && n < 500; j++) for (let i = c0; i <= c1 && n < 500; i++, n++) {
        l._rejaLbl.addLayer(L.marker([g.n - (j + .5) * g.dLat, g.w + (i + .5) * g.dLng], {
          icon: L.divIcon({ className: '', html: `<div class="reja-lbl reja-cel${oscuro(color) ? ' osc' : ''}" style="color:${color};font-size:${tam}px">${colNombre(i)}${j + 1}</div>`, iconSize: [80, tam + 4], iconAnchor: [40, (tam + 4) / 2] }),
          interactive: false, keyboard: false, pmIgnore: true
        }));
      }
    }
  }
  function quitar(l) {
    if (l._rejaLin) map.removeLayer(l._rejaLin);
    if (l._rejaLbl) map.removeLayer(l._rejaLbl);
  }
  let rotT = null;
  map.on('zoomend moveend', () => { clearTimeout(rotT); rotT = setTimeout(() => rejas().forEach(rotular), 60); });

  // Llamado desde prepareLayer: engancha el dibujo de la rejilla a la vida de la capa
  function preparar(l) {
    if (!esReja(l) || l instanceof L.Marker) return;
    if (!l._rejaHook) {
      l._rejaHook = true;
      l.on('add', () => setTimeout(() => construir(l), 0));
      l.on('remove', () => quitar(l));
    }
    if (!l._rejaEdit) {
      l._rejaEdit = () => {
        // Siempre rectangular: si se mueve un vértice, se rehace con su caja
        const b = l.getBounds();
        l.setLatLngs([[b.getSouth(), b.getWest()], [b.getNorth(), b.getWest()], [b.getNorth(), b.getEast()], [b.getSouth(), b.getEast()]]);
        construir(l);
        if (l._kind === 'main') setDirty(true); else if (l._kind === 'borr') guardarBorrador();
      };
      l._rejaDrag = () => quitar(l);
    }
    l.off('pm:edit pm:dragend', l._rejaEdit).on('pm:edit pm:dragend', l._rejaEdit);
    l.off('pm:dragstart', l._rejaDrag).on('pm:dragstart', l._rejaDrag);
    if (l._map) construir(l);
  }
  function estilo(l) {
    const { color } = conf(l), k = l._kind;
    l.setStyle({
      color: k === 'prop' ? '#ea580c' : color, weight: 3, opacity: k === 'base' ? .7 : 1, fill: true, fillColor: color, fillOpacity: 0,
      dashArray: k === 'prop' ? '4 7' : k === 'borr' ? '2 6' : null
    });
    if (l._path) l._path.classList.add('reja-borde');
    if (l._rejaLin) construir(l);
  }

  /* ---------- Resaltar e ir a una casilla ---------- */
  let resalte = null, resalteT = null;
  function resaltarCasilla(l, c, f, abrir) {
    const b = boundsCasilla(l, c, f), txt = colNombre(c) + (f + 1);
    if (resalte) map.removeLayer(resalte);
    clearTimeout(resalteT);
    resalte = L.rectangle(b, { color: '#facc15', weight: 4, fillColor: '#facc15', fillOpacity: .28, interactive: false, pmIgnore: true }).addTo(map);
    resalteT = setTimeout(() => { if (resalte) { map.removeLayer(resalte); resalte = null; } }, 8000);
    if (window.innerWidth < 700) $('panel').hidden = true;
    map.closePopup();
    map.fitBounds(b, { padding: [50, 50], maxZoom: 18 });
    if (abrir) setTimeout(() => popupCasilla(l, b.getCenter(), txt), 450);
  }
  function parseCasilla(txt) {
    const t = String(txt || '').trim().toUpperCase().replace(/\s+/g, ' ');
    const mt = t.match(/^(?:(.*?)\s+)?([A-Z])\s*-?\s*(\d{1,2})$/);
    if (!mt) return null;
    return { nombre: (mt[1] || '').trim(), c: LETRAS.indexOf(mt[2]), f: +mt[3] - 1, txt: mt[2] + mt[3] };
  }
  // Busca «C4» (o «Pueblo C4» si hay varios enrejillados). Devuelve true si lo ha encontrado.
  function irACasilla(txt, preferida) {
    const q = parseCasilla(txt); if (!q) return false;
    let cand = preferida ? [preferida] : rejas();
    if (q.nombre) {
      const n = q.nombre.toLowerCase();
      const conNombre = rejas().filter(l => nombreReja(l).toLowerCase().includes(n));
      if (conNombre.length) cand = conNombre; else return false;
    }
    cand = cand.filter(l => { const { cols, filas } = conf(l); return q.c < cols && q.f >= 0 && q.f < filas; });
    if (!cand.length) {
      if (!preferida && !rejas().length) return false;
      toast(`No existe la casilla ${q.txt} ${preferida ? 'en este enrejillado' : 'en los enrejillados visibles'}`, 4000);
      return true;
    }
    if (cand.length > 1) {
      // Varios enrejillados con esa casilla: el que esté más cerca del centro de la pantalla
      const ctr = map.getCenter();
      cand.sort((a, b) => a.getBounds().getCenter().distanceTo(ctr) - b.getBounds().getCenter().distanceTo(ctr));
      toast(`Hay ${cand.length} enrejillados: vas a la ${q.txt} de «${nombreReja(cand[0])}». Escribe el nombre delante para elegir (ej.: «${nombreReja(cand[1])} ${q.txt}»)`, 6000);
    }
    resaltarCasilla(cand[0], q.c, q.f, true);
    return true;
  }
  function popupCasilla(l, ll, txt) {
    L.popup({ maxWidth: 300 }).setLatLng(ll).setContent(`<div class="pop"><div class="reja-casilla">Casilla ${esc(txt)}</div>
      <div class="muted">${esc(nombreReja(l))}</div><table>${coordTable(ll).replace(filaFicha(ll), '')}</table><div class="acc">${irAHtml(ll)}</div></div>`).openOn(map);
  }

  /* ---------- Tocar dentro de un enrejillado: dice en qué casilla estás ---------- */
  let habiaPopup = false;
  map.on('preclick', () => { habiaPopup = !!(map._popup && map._popup.isOpen && map._popup.isOpen()); });
  map.on('click', e => {
    if (habiaPopup || !e.latlng || modoOcupado() || Date.now() - ultimoPopupT < 400) return;
    const t = e.originalEvent && e.originalEvent.target;
    if (t && t.closest && t.closest('.leaflet-marker-icon, .leaflet-popup, .leaflet-control')) return;
    setTimeout(() => {   // si el toque abrió una línea cercana, manda la línea
      if (Date.now() - ultimoPopupT < 300) return;
      const r = casillasEn(e.latlng); if (!r.length) return;
      const x = r[r.length - 1];
      popupCasilla(x.l, e.latlng, x.c.txt);
    }, 0);
  });

  /* ---------- Textos para fichas y caja de coordenadas ---------- */
  function texto(ll) {
    const r = casillasEn(ll); if (!r.length) return '';
    const varias = r.length > 1;
    return r.map(x => x.c.txt + (varias ? ' (' + nombreReja(x.l) + ')' : '')).join(' · ');
  }
  function filaFicha(ll) { const t = texto(ll); return t ? `<tr><td>Casilla</td><td><b>${esc(t)}</b></td></tr>` : ''; }
  function filasPopup(l, ll) {
    const { cols, filas } = conf(l), d = medidas(l.getBounds(), cols, filas);
    return `<tr><td>Cuadrícula</td><td>${cols} × ${filas} (A–${colNombre(cols - 1)}, 1–${filas})</td></tr><tr><td>Casilla</td><td>${m(d.cw)} × ${m(d.ch)}</td></tr>`;
  }
  function botonesPopup(l) {
    const id = L.stamp(l), editable = (l._kind === 'main' && puedeEditar()) || l._kind === 'borr';
    return `<div class="reja-ir"><input type="text" id="rejaIr" placeholder="Casilla (ej. C4)" maxlength="4" autocomplete="off"
      onkeydown="if(event.key==='Enter')gisReja.irDesdeFicha(${id})"><button class="btn" onclick="gisReja.irDesdeFicha(${id})">Ir</button></div>` +
      (editable ? `<button class="btn sec" onclick="gisReja.editar(${id})">${icono('grid')}Cambiar cuadrícula</button>` : '');
  }
  function capaPorId(id) { let r = null; [drawn, borrGroup, propGroup, baseGroup].forEach(g => { if (!r && g) r = g.getLayer(id); }); return r; }

  /* ---------- KML: el enrejillado sale con cada casilla como polígono con su nombre ---------- */
  function kmlCasillas(f) {
    const r = f.properties && f.properties.reja; if (!r || !f.geometry || f.geometry.type !== 'Polygon') return '';
    const xs = f.geometry.coordinates[0].map(c => c[0]), ys = f.geometry.coordinates[0].map(c => c[1]);
    const w = Math.min(...xs), e = Math.max(...xs), s = Math.min(...ys), n = Math.max(...ys);
    const cols = Math.max(1, Math.min(MAX_COLS, r.cols | 0)), filas = Math.max(1, Math.min(MAX_FILAS, r.filas | 0));
    const dx = (e - w) / cols, dy = (n - s) / filas, out = [];
    for (let j = 0; j < filas; j++) for (let i = 0; i < cols; i++) {
      const x0 = w + i * dx, x1 = x0 + dx, y1 = n - j * dy, y0 = y1 - dy;
      const cs = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(c => c[0].toFixed(6) + ',' + c[1].toFixed(6)).join(' ');
      out.push(`<Placemark><name>${colNombre(i)}${j + 1}</name><styleUrl>#reja</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${cs}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`);
    }
    return `<Folder><name>${xmlEsc((f.properties.nombre || 'Enrejillado') + ' · casillas')}</name>${out.join('')}</Folder>`;
  }

  /* ---------- Crear: elegir el área ---------- */
  let sel = null;   // { pts, marca, rect, destino }
  function barra(html) {
    let b = $('rejaBar');
    if (!html) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'rejaBar'; document.body.appendChild(b); }
    b.innerHTML = html;
    return b;
  }
  function limpiarSel() {
    if (!sel) return;
    map.off('click', clickSel); map.off('mousemove', moverSel);
    if (sel.marca) map.removeLayer(sel.marca);
    if (sel.rect) map.removeLayer(sel.rect);
    map.getContainer().style.cursor = '';
    barra(null); sel = null;
  }
  function moverSel(e) {
    if (!sel || sel.pts.length !== 1) return;
    const b = L.latLngBounds(sel.pts[0], e.latlng);
    if (sel.rect) sel.rect.setBounds(b);
    else sel.rect = L.rectangle(b, { color: '#2563eb', weight: 2, dashArray: '6 4', fillOpacity: .06, interactive: false, pmIgnore: true }).addTo(map);
  }
  function clickSel(e) {
    if (!sel) return;
    sel.pts.push(e.latlng);
    if (sel.pts.length === 1) {
      sel.marca = L.circleMarker(e.latlng, { radius: 6, color: '#2563eb', weight: 3, fillOpacity: 1, fillColor: '#fff', interactive: false, pmIgnore: true }).addTo(map);
      barra(`<span>Ahora toca la <b>esquina opuesta</b></span><button class="c" id="rjNo">Cancelar</button>`);
      $('rjNo').onclick = limpiarSel;
    } else {
      const b = L.latLngBounds(sel.pts[0], sel.pts[1]), destino = sel.destino;
      limpiarSel();
      if (medidas(b, 1, 1).w < 20 || medidas(b, 1, 1).h < 20) { toast('Área demasiado pequeña. Vuelve a marcarla.'); iniciar(destino); return; }
      dialogo(b, destino);
    }
  }
  function iniciar(destino) {
    if (!destino && !(puedeEditar() || puedeProponer())) { toast('En esta operación no puedes dibujar'); return; }
    limpiarSel();
    try { map.pm.disableDraw(); map.pm.disableGlobalEditMode(); map.pm.disableGlobalRemovalMode(); map.pm.disableGlobalDragMode(); if (window.gisHerr) gisHerr.cancelar(); } catch (e) {}
    map.closePopup();
    if (window.innerWidth < 700) $('panel').hidden = true;
    sel = { pts: [], destino: destino || null };
    map.getContainer().style.cursor = 'crosshair';
    map.on('click', clickSel); map.on('mousemove', moverSel);
    barra(`<span>${icono('grid')} Toca una <b>esquina</b> del área</span><button class="v" id="rjVista">Usar lo que se ve</button><button class="c" id="rjNo">Cancelar</button>`);
    $('rjNo').onclick = limpiarSel;
    $('rjVista').onclick = () => {
      const v = map.getBounds(), d = destino;
      // un margen para que los rótulos de letras y números queden dentro de la pantalla
      const b = L.latLngBounds(
        [v.getSouth() + (v.getNorth() - v.getSouth()) * .08, v.getWest() + (v.getEast() - v.getWest()) * .08],
        [v.getNorth() - (v.getNorth() - v.getSouth()) * .1, v.getEast() - (v.getEast() - v.getWest()) * .08]);
      limpiarSel(); dialogo(b, d);
    };
  }

  /* ---------- Crear / cambiar: filas, columnas, color ---------- */
  function dialogo(b, destino) {
    const p = destino ? destino.feature.properties : {};
    const r0 = destino ? conf(destino) : null;
    const d0 = medidas(b, 1, 1);
    // Por defecto: unas 6 columnas en el lado largo y casillas casi cuadradas
    let cols = r0 ? r0.cols : Math.max(2, Math.min(MAX_COLS, Math.round(d0.w >= d0.h ? 6 : 6 * d0.w / d0.h)));
    let filas = r0 ? r0.filas : Math.max(1, Math.min(MAX_FILAS, Math.round(cols * d0.h / d0.w)));
    const colorAct = r0 ? r0.color : '#111827';
    const copts = Object.entries(COLORES).map(([c, n]) => `<option value="${c}" ${c === colorAct ? 'selected' : ''}>${n}</option>`).join('');
    modal(`<h3>${destino ? 'Cambiar enrejillado' : 'Nuevo enrejillado'}</h3>
      <div class="muted">Área de ${m(d0.w)} × ${m(d0.h)}. Columnas con letras (A, B, C…) de izquierda a derecha y filas con números (1, 2, 3…) de arriba abajo: A1 es la esquina de arriba a la izquierda.</div>
      <label>Nombre</label><input type="text" id="rjNom" value="${esc(p.nombre || '')}" placeholder="Ej.: Defensa Valdemorillo">
      <div class="reja-dims">
        <div><label>Columnas (letras)</label><input type="number" id="rjCols" min="1" max="${MAX_COLS}" value="${cols}" inputmode="numeric"></div>
        <div><label>Filas (números)</label><input type="number" id="rjFilas" min="1" max="${MAX_FILAS}" value="${filas}" inputmode="numeric"></div>
      </div>
      <div class="chk"><input type="checkbox" id="rjCuad" ${r0 ? '' : 'checked'}><label for="rjCuad">Casillas cuadradas (calcula las filas solo)</label></div>
      <p class="muted" id="rjInfo"></p>
      <label>Color</label><select id="rjColor">${copts}</select>
      <button class="btn" id="rjOk">${destino ? 'Guardar cambios' : 'Crear enrejillado'}</button>
      ${destino ? '<button class="btn sec" id="rjArea">Volver a marcar el área</button>' : ''}
      <button class="btn sec" id="rjCancel">Cancelar</button>`);
    const leer = () => {
      cols = Math.max(1, Math.min(MAX_COLS, parseInt($('rjCols').value, 10) || 1));
      if ($('rjCuad').checked) { filas = Math.max(1, Math.min(MAX_FILAS, Math.round(cols * d0.h / d0.w))); $('rjFilas').value = filas; }
      else filas = Math.max(1, Math.min(MAX_FILAS, parseInt($('rjFilas').value, 10) || 1));
      const d = medidas(b, cols, filas);
      $('rjInfo').innerHTML = `<b>${cols * filas} casillas</b> (A1 … ${colNombre(cols - 1)}${filas}) · cada casilla <b>${m(d.cw)} × ${m(d.ch)}</b>`;
    };
    $('rjCols').oninput = leer;
    $('rjFilas').oninput = () => { $('rjCuad').checked = false; leer(); };
    $('rjCuad').onchange = leer;
    leer();
    $('rjCancel').onclick = closeModal;
    if (destino) $('rjArea').onclick = () => { closeModal(); iniciar(destino); };
    $('rjOk').onclick = () => {
      leer();
      const reja = { cols, filas, color: $('rjColor').value }, nombre = $('rjNom').value.trim();
      const anillo = [[b.getSouth(), b.getWest()], [b.getNorth(), b.getWest()], [b.getNorth(), b.getEast()], [b.getSouth(), b.getEast()]];
      closeModal();
      if (destino) {
        const pp = destino.feature.properties;
        pp.reja = reja; pp.nombre = nombre; pp.cat = 'reja';
        destino.setLatLngs(anillo);
        styleLayer(destino); construir(destino);
        if (destino._kind === 'borr') guardarBorrador(); else setDirty(true);
        renderList();
        toast('Enrejillado actualizado');
        return;
      }
      const l = L.polygon(anillo);
      l.feature = { type: 'Feature', properties: { cat: 'reja', nombre, unidad: '—', notas: '', reja } };
      if (puedeEditar()) {
        drawn.addLayer(l); prepareLayer(l, 'main'); setDirty(true);
        toast(op.id ? 'Enrejillado creado. Pulsa «Guardar y publicar» para que lo vea todo el mundo.' : 'Enrejillado creado', 5000);
      } else {
        borrGroup.addLayer(l); prepareLayer(l, 'borr'); guardarBorrador();
        toast('Enrejillado creado (solo lo ves tú). Tócalo en el borde y pulsa «Solicitar publicar».', 6000);
      }
      renderList();
    };
  }

  window.gisReja = {
    iniciar: () => iniciar(null),
    editar: id => { const l = capaPorId(id); if (!l) return; map.closePopup(); dialogo(l.getBounds(), l); },
    irDesdeFicha: id => { const l = capaPorId(id), el = $('rejaIr'); if (!l || !el) return; if (!irACasilla(el.value, l)) toast('Escribe una casilla, por ejemplo C4'); },
    ir: irACasilla, parse: parseCasilla, casillasEn, texto, filaFicha, filasPopup, botonesPopup, preparar, estilo, kmlCasillas, esReja
  };
})();
