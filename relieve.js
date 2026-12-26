/* GIS SIEN 111 — Elevación: altitud de cualquier punto, perfil de elevación y mapa de relieve por colores.
   Datos: teselas «Terrarium» (AWS Open Data · Mapzen/Tilezen; en España, modelo europeo EU-DEM y otras fuentes).
   Las teselas pasan por el service worker: se guardan en el móvil y sirven sin conexión si se han descargado
   (o se han visto antes). Sin conexión se usa automáticamente el nivel de detalle que haya guardado.
   Se carga después de app.js y usa sus funciones globales. */
(function () {
  'use strict';
  if (typeof L === 'undefined' || typeof map === 'undefined') return;

  const ZMAX = 15;   // máximo detalle de la fuente (~4 m/píxel en España)
  const URLT = (z, x, y) => TERRARIUM.replace('{z}', z).replace('{x}', x).replace('{y}', y);

  /* ======================= Teselas de elevación decodificadas ======================= */
  const mem = new Map();        // 'z/x/y' -> Float32Array(65536) con metros
  const enCurso = new Map();    // 'z/x/y' -> Promise
  const faltan = new Map();     // 'z/x/y' -> hora del último intento fallido (no se reintenta en 45 s)
  const LIM = 140;              // teselas en memoria (~35 MB como máximo)
  let lienzo = null;

  async function aBitmap(blob) {
    try { return await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); }
    catch (e) { return await createImageBitmap(blob); }
  }
  function decodificar(bmp) {
    if (!lienzo) { lienzo = document.createElement('canvas'); lienzo.width = lienzo.height = 256; }
    const ctx = lienzo.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, 256, 256); ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, 256, 256).data, e = new Float32Array(65536);
    for (let i = 0, j = 0; i < 65536; i++, j += 4) e[i] = d[j] * 256 + d[j + 1] + d[j + 2] / 256 - 32768;
    return e;
  }
  function norm(z, x, y) { const n = 2 ** z; return [((x % n) + n) % n, y]; }
  function tesela(z, x, y) {
    [x, y] = norm(z, x, y);
    if (y < 0 || y >= 2 ** z) return Promise.resolve(null);
    const k = z + '/' + x + '/' + y;
    const v = mem.get(k);
    if (v) { mem.delete(k); mem.set(k, v); return Promise.resolve(v); }   // usada hace poco: al final de la cola
    if (enCurso.has(k)) return enCurso.get(k);
    if (Date.now() - (faltan.get(k) || 0) < 45000) return Promise.resolve(null);
    const p = fetch(URLT(z, x, y), { mode: 'cors' })
      .then(r => (r.ok ? r.blob() : null))
      .then(b => (b && b.size > 150 ? aBitmap(b) : null))                  // la tesela vacía del service worker pesa ~70 B
      .then(bmp => (bmp && bmp.width === 256 && bmp.height === 256 ? decodificar(bmp) : null))
      .catch(() => null)
      .then(e => {
        enCurso.delete(k);
        if (e) { mem.set(k, e); faltan.delete(k); if (mem.size > LIM) mem.delete(mem.keys().next().value); }
        else faltan.set(k, Date.now());
        return e;
      });
    enCurso.set(k, p);
    return p;
  }
  async function cargar(z, claves) {
    const cola = [...new Set(claves)];
    const trabajador = async () => { while (cola.length) { const [x, y] = cola.shift().split('/').map(Number); await tesela(z, x, y); } };
    await Promise.all(Array.from({ length: Math.min(6, cola.length) }, trabajador));
  }
  function hay(z, x, y) { [x, y] = norm(z, x, y); return mem.has(z + '/' + x + '/' + y); }

  // Muestreo bilineal en coordenadas de píxel globales (con centro de píxel en .5) a nivel z
  function muestreador(z) {
    const n = 2 ** z, cache = new Map();
    const tes = (tx, ty) => {
      const k = tx * 100000 + ty;
      if (cache.has(k)) return cache.get(k);
      const t = ty < 0 || ty >= n ? null : (mem.get(z + '/' + (((tx % n) + n) % n) + '/' + ty) || null);
      cache.set(k, t); return t;
    };
    const val = (ix, iy) => {
      const t = tes(Math.floor(ix / 256), Math.floor(iy / 256));
      return t ? t[(((iy % 256) + 256) % 256) * 256 + (((ix % 256) + 256) % 256)] : NaN;
    };
    return (gx, gy) => {
      const x0 = Math.floor(gx), y0 = Math.floor(gy), ax = gx - x0, ay = gy - y0;
      const a = val(x0, y0);
      if (a !== a) return NaN;
      let b = val(x0 + 1, y0), c = val(x0, y0 + 1), d = val(x0 + 1, y0 + 1);
      if (b !== b) b = a; if (c !== c) c = a; if (d !== d) d = b !== a ? b : c;
      return a * (1 - ax) * (1 - ay) + b * ax * (1 - ay) + c * (1 - ax) * ay + d * ax * ay;
    };
  }
  function pix(ll, z) {
    const s = 256 * 2 ** z, r = ll.lat * Math.PI / 180;
    return [(ll.lng + 180) / 360 * s - 0.5, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * s - 0.5];
  }

  /** Altitudes (m) de una lista de puntos. Usa el mayor detalle disponible; sin conexión baja de nivel solo donde falte. */
  async function altitudes(lls, zPref) {
    const res = new Array(lls.length).fill(NaN);
    let pend = lls.map((_, i) => i);
    const zmin = Math.max(5, zPref - 8);
    for (let z = zPref; z >= zmin && pend.length; z--) {
      const coords = new Map(), need = [];
      pend.forEach(i => {
        const p = pix(lls[i], z); coords.set(i, p);
        const tx0 = Math.floor(p[0] / 256), ty0 = Math.floor(p[1] / 256), tx1 = Math.floor((p[0] + 1) / 256), ty1 = Math.floor((p[1] + 1) / 256);
        need.push(tx0 + '/' + ty0, tx1 + '/' + ty0, tx0 + '/' + ty1, tx1 + '/' + ty1);
      });
      await cargar(z, need);
      const f = muestreador(z), quedan = [];
      pend.forEach(i => { const [gx, gy] = coords.get(i); const v = f(gx, gy); if (v !== v) quedan.push(i); else res[i] = v; });
      pend = quedan;
    }
    return res;
  }
  async function altitud(ll, z) {
    const [v] = await altitudes([L.latLng(ll)], Math.min(ZMAX, z || ZMAX));
    return v === v ? Math.round(v) : null;
  }

  /* ======================= Mapa de relieve por colores ======================= */
  const RAMPA = [[0, [38, 115, 62]], [0.14, [82, 156, 72]], [0.3, [158, 196, 96]], [0.45, [236, 226, 132]],
                 [0.6, [226, 180, 96]], [0.74, [190, 128, 74]], [0.87, [146, 100, 86]], [1, [248, 246, 242]]];
  const LUT = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255; let k = 1;
    while (k < RAMPA.length - 1 && RAMPA[k][0] < t) k++;
    const [t0, c0] = RAMPA[k - 1], [t1, c1] = RAMPA[k], f = (t - t0) / (t1 - t0 || 1);
    for (let j = 0; j < 3; j++) LUT[i * 3 + j] = c0[j] + (c1[j] - c0[j]) * f;
  }
  const colorDe = t => { const q = Math.max(0, Math.min(255, Math.round(t * 255))) * 3; return `rgb(${LUT[q]},${LUT[q + 1]},${LUT[q + 2]})`; };
  const gradienteCSS = () => 'linear-gradient(to right,' + RAMPA.map(([t]) => colorDe(t) + ' ' + Math.round(t * 100) + '%').join(',') + ')';

  const FIJA = { lo: 0, hi: 3000 };
  const rango = (() => {   // se recuerda la última escala usada: al abrir, los colores ya salen bien desde el principio
    let auto = true, lo = 400, hi = 1600;
    try { auto = lsGet('gis_rel_auto') !== '0'; const g = JSON.parse(lsGet('gis_rel_rango') || 'null'); if (g && g.hi > g.lo) { lo = g.lo; hi = g.hi; } } catch (e) {}
    return auto ? { lo, hi, auto } : { lo: 0, hi: 3000, auto };
  })();

  async function pintarTesela(cv, c) {
    const z = c.z, zTop = Math.min(z, ZMAX);
    for (let zs = zTop; zs >= Math.max(3, zTop - 6); zs--) {
      const k = 2 ** (z - zs);
      // píxeles fuente (globales) que cubren la tesela, con 1 píxel de margen para el sombreado
      const a0 = (c.x * 256 - 1.5) / k - 0.5, a1 = (c.x * 256 + 257.5) / k - 0.5;
      const b0 = (c.y * 256 - 1.5) / k - 0.5, b1 = (c.y * 256 + 257.5) / k - 0.5;
      const tx0 = Math.floor(a0 / 256), tx1 = Math.floor((a1 + 1) / 256), ty0 = Math.floor(b0 / 256), ty1 = Math.floor((b1 + 1) / 256);
      // núcleo: las teselas que cubren la propia tesela (sin margen); el margen es opcional
      const cx0 = Math.floor(c.x * 256 / k / 256), cx1 = Math.floor(((c.x + 1) * 256 - 1) / k / 256);
      const cy0 = Math.floor(c.y * 256 / k / 256), cy1 = Math.floor(((c.y + 1) * 256 - 1) / k / 256);
      const claves = [];
      for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) claves.push(tx + '/' + ty);
      await cargar(zs, claves);
      let ok = true;
      for (let tx = cx0; tx <= cx1 && ok; tx++) for (let ty = cy0; ty <= cy1 && ok; ty++) ok = hay(zs, tx, ty);
      if (!ok) continue;   // sin esa tesela (sin conexión): se prueba con un nivel de menos detalle
      dibujar(cv, c, zs, k);
      return true;
    }
    return false;
  }
  function dibujar(cv, c, zs, k) {
    const z = c.z, f = muestreador(zs), W = 258, E = new Float32Array(W * W);
    // vía rápida: con el mismo nivel (k = 1) el interior es la propia tesela; solo el margen se interpola
    const n = 2 ** zs, T = k === 1 ? mem.get(zs + '/' + (((c.x % n) + n) % n) + '/' + c.y) : null;
    for (let py = -1; py <= 256; py++) {
      const gy = (c.y * 256 + py + 0.5) / k - 0.5, fila = (py + 1) * W + 1, interior = T && py >= 0 && py < 256;
      for (let px = -1; px <= 256; px++) {
        E[fila + px] = interior && px >= 0 && px < 256 ? T[py * 256 + px] : f((c.x * 256 + px + 0.5) / k - 0.5, gy);
      }
    }
    // margen sin datos: se repite el borde interior
    for (let i = 0; i < W; i++) {
      if (E[i] !== E[i]) E[i] = E[W + i];
      if (E[(W - 1) * W + i] !== E[(W - 1) * W + i]) E[(W - 1) * W + i] = E[(W - 2) * W + i];
    }
    for (let j = 0; j < W; j++) {
      if (E[j * W] !== E[j * W]) E[j * W] = E[j * W + 1];
      if (E[j * W + W - 1] !== E[j * W + W - 1]) E[j * W + W - 1] = E[j * W + W - 2];
    }
    const latC = Math.atan(Math.sinh(Math.PI * (1 - 2 * (c.y + 0.5) / 2 ** z))) * 180 / Math.PI;
    const res = 156543.034 * Math.cos(latC * Math.PI / 180) / 2 ** z;          // metros por píxel en pantalla
    const ex = z >= 14 ? 1.6 : z >= 11 ? 2.2 : z >= 8 ? 3.2 : 5;               // exageración vertical del sombreado
    const g = ex / (2 * res), lo = rango.lo, span = Math.max(1, rango.hi - rango.lo);
    const ctx = cv.getContext('2d'), img = ctx.createImageData(256, 256), d = img.data;
    for (let py = 0; py < 256; py++) {
      for (let px = 0; px < 256; px++) {
        const i = (py + 1) * W + px + 1, o = (py * 256 + px) * 4, e = E[i];
        const dx = (E[i + 1] - E[i - 1]) * g, dy = (E[i - W] - E[i + W]) * g;   // pendientes hacia el este y el norte
        let sh = (0.5 * dx - 0.5 * dy + 0.7071) / Math.sqrt(dx * dx + dy * dy + 1);   // luz del noroeste a 45°
        if (sh < 0) sh = 0;
        let r, gg, b;
        if (e <= 0) { r = 150; gg = 192; b = 226; sh = 0.75; }                   // mar
        else {
          let t = (e - lo) / span; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const q = (t * 255 | 0) * 3; r = LUT[q]; gg = LUT[q + 1]; b = LUT[q + 2];
        }
        const m = 0.38 + 0.78 * sh;
        d[o] = r * m; d[o + 1] = gg * m; d[o + 2] = b * m; d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const Relieve = L.GridLayer.extend({
    createTile(c, done) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      pintarTesela(cv, c).then(() => done(null, cv), () => done(null, cv));
      return cv;
    }
  });
  const ATRIB = 'Relieve: AWS Terrarium · EU-DEM';
  const relBase = new Relieve({ maxZoom: 20, attribution: ATRIB, keepBuffer: 1, className: 'rel-base' });
  const relSup = new Relieve({ maxZoom: 20, opacity: 0.5, zIndex: 2, attribution: ATRIB, keepBuffer: 1, className: 'rel-sup' });
  const relActivos = () => [relBase, relSup].filter(l => map.hasLayer(l));

  // Escala de colores automática: se ajusta a las altitudes de la zona visible para que el relieve destaque
  let tRango = null;
  function recalcularRango() {
    if (!rango.auto) { aplicarRango(FIJA.lo, FIJA.hi); return; }
    const z = Math.min(Math.round(map.getZoom()), ZMAX), f = muestreador(z), b = map.getBounds();
    const [x0, y0] = pix(b.getNorthWest(), z), [x1, y1] = pix(b.getSouthEast(), z);
    const paso = Math.max(4, Math.min(x1 - x0, y1 - y0) / 60), vals = [];
    for (let y = y0; y <= y1; y += paso) for (let x = x0; x <= x1; x += paso) { const v = f(x, y); if (v === v && v > 0) vals.push(v); }
    if (vals.length < 30) return;
    vals.sort((a, b2) => a - b2);
    let lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.floor(vals.length * 0.98)];
    if (hi - lo < 80) { const m = (hi + lo) / 2; lo = m - 40; hi = m + 40; }
    const pad = (hi - lo) * 0.06; lo = Math.max(0, lo - pad); hi += pad;
    const span = rango.hi - rango.lo;
    if (Math.abs(lo - rango.lo) > span * 0.12 || Math.abs(hi - rango.hi) > span * 0.12) aplicarRango(lo, hi);
  }
  function aplicarRango(lo, hi) {
    const cambia = Math.round(lo) !== Math.round(rango.lo) || Math.round(hi) !== Math.round(rango.hi);
    rango.lo = lo; rango.hi = hi; pintarLeyenda();
    if (rango.auto) try { lsSet('gis_rel_rango', JSON.stringify({ lo: Math.round(lo), hi: Math.round(hi) })); } catch (e) {}
    if (cambia) relActivos().forEach(l => l.redraw());
  }
  [relBase, relSup].forEach(l => l.on('load', () => { clearTimeout(tRango); tRango = setTimeout(recalcularRango, 250); }));

  // Leyenda (toca para cambiar entre escala automática y fija)
  const Leyenda = L.Control.extend({
    options: { position: 'topright' },
    onAdd() {
      const d = L.DomUtil.create('div', 'rel-ley');
      L.DomEvent.disableClickPropagation(d);
      d.title = 'Toca para cambiar entre escala automática (según la zona) y escala fija (0–3000 m)';
      d.onclick = () => { rango.auto = !rango.auto; try { lsSet('gis_rel_auto', rango.auto ? '1' : '0'); } catch (e) {} recalcularRango(); pintarLeyenda(); };
      return d;
    }
  });
  const leyenda = new Leyenda();
  function pintarLeyenda() {
    const d = leyenda.getContainer(); if (!d) return;
    d.innerHTML = `<div class="rl-t">Altitud <span>${rango.auto ? 'auto' : 'fija'}</span></div><div class="rl-bar" style="background:${gradienteCSS()}"></div>
      <div class="rl-l"><span>${Math.round(rango.lo)} m</span><span>${Math.round((rango.lo + rango.hi) / 2)}</span><span>${Math.round(rango.hi)} m</span></div>`;
  }
  map.on('layeradd layerremove', e => {
    if (e.layer !== relBase && e.layer !== relSup) return;
    if (relActivos().length) { if (!leyenda._map) { leyenda.addTo(map); pintarLeyenda(); } }
    else if (leyenda._map) leyenda.remove();
  });
  layersCtl.addBaseLayer(relBase, 'Relieve por colores');
  layersCtl.addOverlay(relSup, 'Relieve en color (sobre el mapa)');

  // Recordar la capa base y el relieve superpuesto entre sesiones
  map.on('baselayerchange', e => { try { lsSet('gis_base', e.name); } catch (er) {} });
  map.on('overlayadd overlayremove', e => { if (e.layer === relSup) try { lsSet('gis_relsup', e.type === 'overlayadd' ? '1' : '0'); } catch (er) {} });
  try {
    const nombre = lsGet('gis_base');
    const ent = nombre && layersCtl._layers.find(x => !x.overlay && x.name === nombre);
    if (ent && !map.hasLayer(ent.layer)) {
      layersCtl._layers.forEach(x => { if (!x.overlay && map.hasLayer(x.layer)) map.removeLayer(x.layer); });
      map.addLayer(ent.layer);
    }
    if (lsGet('gis_relsup') === '1') map.addLayer(relSup);
  } catch (e) {}

  /* ======================= Perfil de elevación ======================= */
  const css = document.createElement('style');
  css.textContent = `
    .rel-ley { background: var(--flota); padding: 8px 12px 6px; border-radius: 12px; font: 12px/16px var(--letra); color: var(--tinta);
      box-shadow: var(--sombra); cursor: pointer; width: 168px; user-select: none; -webkit-user-select: none; font-variant-numeric: tabular-nums; }
    .rel-ley .rl-t { font-weight: 600; } .rel-ley .rl-t span { font-weight: 400; color: var(--gris); float: right; }
    .rel-ley .rl-bar { height: 8px; border-radius: 4px; margin: 4px 0 3px; }
    .rel-ley .rl-l { display: flex; justify-content: space-between; color: var(--gris2); }
    #perfilBox { position: fixed; left: 0; right: 0; bottom: 0; z-index: 1060; background: #fff; box-shadow: 0 -4px 24px rgba(0,0,0,.22);
      border-radius: 20px 20px 0 0; padding: 14px 16px calc(12px + env(safe-area-inset-bottom)); font-size: 13px; }
    @media (min-width: 900px) { #perfilBox { left: auto; right: 12px; bottom: 12px; width: 600px; border-radius: 20px; } }
    #perfilBox .ph { display: flex; align-items: center; gap: 8px; }
    #perfilBox .ph b { flex: 1; min-width: 0; font-size: 19px; line-height: 24px; letter-spacing: -.3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #perfilBox .ph button { display: flex; align-items: center; justify-content: center; border: 0; background: var(--relleno); color: var(--azul); border-radius: 17px; min-width: 34px; height: 34px; padding: 0 8px; font-size: 13px; font-weight: 600; cursor: pointer; }
    #perfilBox .ph button .ic { width: 17px; height: 17px; stroke-width: 2.2; } #perfilBox #pfCsv { padding: 0 12px; } #perfilBox #pfX { color: var(--gris2); background: #E9E9EE; }
    #pfStats { display: flex; flex-wrap: wrap; gap: 3px 14px; font-size: 13px; line-height: 17px; color: var(--gris); margin: 6px 0 4px; font-variant-numeric: tabular-nums; }
    #pfStats b { color: var(--tinta); font-weight: 600; }
    #pfSvg { width: 100%; height: 160px; display: block; touch-action: none; user-select: none; }
    #pfInfo { font-size: 13px; line-height: 18px; color: var(--gris2); min-height: 18px; text-align: center; font-variant-numeric: tabular-nums; }
    .pf-dot { width: 14px; height: 14px; border-radius: 50%; background: #e11d48; border: 3px solid #fff; box-shadow: 0 1px 5px rgba(0,0,0,.5); }`;
  document.head.appendChild(css);

  const caja = document.createElement('div');
  caja.id = 'perfilBox'; caja.hidden = true;
  caja.innerHTML = `<div class="ph"><b id="pfTit">Perfil de elevación</b><button id="pfZoom" title="Encuadrar en el mapa">${icono('encuadrar')}</button><button id="pfCsv" title="Descargar datos (CSV)">CSV</button><button id="pfX" title="Cerrar">${icono('x')}</button></div>
    <div id="pfStats"></div><svg id="pfSvg"></svg><div id="pfInfo"></div>`;
  document.body.appendChild(caja);
  L.DomEvent.disableClickPropagation(caja); L.DomEvent.disableScrollPropagation(caja);
  const $p = id => document.getElementById(id);

  const capaPerfil = L.layerGroup();
  let perf = null, marcaPf = null;

  function densificar(lls, n) {
    const acum = [0];
    for (let i = 1; i < lls.length; i++) acum.push(acum[i - 1] + lls[i - 1].distanceTo(lls[i]));
    const tot = acum[acum.length - 1], pts = [], dist = [];
    let s = 1;
    for (let k = 0; k < n; k++) {
      const d = tot * k / (n - 1);
      while (s < lls.length - 1 && acum[s] < d) s++;
      const t = acum[s] - acum[s - 1] > 0 ? (d - acum[s - 1]) / (acum[s] - acum[s - 1]) : 0;
      pts.push(L.latLng(lls[s - 1].lat + (lls[s].lat - lls[s - 1].lat) * t, lls[s - 1].lng + (lls[s].lng - lls[s - 1].lng) * t));
      dist.push(d);
    }
    return { pts, dist, tot };
  }
  function rellenarHuecos(h) {   // puntos sin dato (sin conexión): se interpolan entre los vecinos con dato
    let faltan = 0;
    for (let i = 0; i < h.length; i++) {
      if (h[i] === h[i]) continue;
      faltan++;
      let a = i - 1; while (a >= 0 && h[a] !== h[a]) a--;
      let b = i + 1; while (b < h.length && h[b] !== h[b]) b++;
      h[i] = a < 0 ? h[b] : b >= h.length ? h[a] : h[a] + (h[b] - h[a]) * (i - a) / (b - a);
    }
    return faltan;
  }
  function estadisticas(d, h) {
    let sub = 0, baj = 0, ref = h[0], pmax = 0, ipmax = 0, mn = Infinity, mx = -Infinity, imn = 0, imx = 0;
    for (let i = 0; i < h.length; i++) {
      if (h[i] < mn) { mn = h[i]; imn = i; }
      if (h[i] > mx) { mx = h[i]; imx = i; }
      const dh = h[i] - ref;   // histéresis de 3 m para no sumar el ruido del modelo como desnivel
      if (dh >= 3) { sub += dh; ref = h[i]; } else if (dh <= -3) { baj -= dh; ref = h[i]; }
    }
    const tramo = Math.max(25, d[d.length - 1] / 60);
    for (let i = 0, j = 0; i < h.length; i++) {
      if (j < i) j = i;
      while (j < h.length - 1 && d[j] - d[i] < tramo) j++;
      if (d[j] - d[i] < tramo * 0.6) break;
      const p = Math.abs(h[j] - h[i]) / (d[j] - d[i]) * 100;
      if (p > pmax) { pmax = p; ipmax = Math.round((i + j) / 2); }
    }
    return { sub, baj, mn, mx, imn, imx, pmax, ipmax, ini: h[0], fin: h[h.length - 1] };
  }
  const fmtD = m => m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 1 : 2).replace('.', ',') + ' km' : Math.round(m) + ' m';
  const redondo = v => { const p = 10 ** Math.floor(Math.log10(Math.max(1, v))); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= v); };

  function pintarGrafico() {
    if (!perf) return;
    const svg = $p('pfSvg'), W = Math.max(240, svg.clientWidth || 320), H = 160;
    const ml = 42, mr = 8, mt = 8, mb = 20, w = W - ml - mr, hh = H - mt - mb;
    const { dist: d, h, st } = perf, tot = d[d.length - 1];
    const dsp = Math.max(10, st.mx - st.mn), paso = redondo(dsp / 4);
    const y0 = Math.floor((st.mn - dsp * 0.08) / paso) * paso, y1 = Math.ceil((st.mx + dsp * 0.08) / paso) * paso;
    const X = v => ml + v / tot * w, Y = v => mt + (y1 - v) / (y1 - y0) * hh;
    perf.X = X; perf.Y = Y; perf.ml = ml; perf.w = w;
    let linea = '';
    for (let i = 0; i < h.length; i++) linea += (i ? 'L' : 'M') + X(d[i]).toFixed(1) + ',' + Y(h[i]).toFixed(1);
    const area = linea + `L${X(tot).toFixed(1)},${(mt + hh).toFixed(1)}L${ml},${(mt + hh).toFixed(1)}Z`;
    // degradado vertical con los colores del relieve, según las altitudes del propio perfil
    const stops = [0, 0.2, 0.4, 0.6, 0.8, 1].map(t => {
      const alt = y1 - t * (y1 - y0), tt = (alt - st.mn) / Math.max(1, st.mx - st.mn);
      return `<stop offset="${t}" stop-color="${colorDe(Math.max(0, Math.min(1, 0.05 + tt * 0.9)))}"/>`;
    }).join('');
    let rej = '';
    for (let v = y0; v <= y1 + 0.01; v += paso) rej += `<line x1="${ml}" x2="${ml + w}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e5e7eb"/><text x="${ml - 4}" y="${Y(v) + 3.5}" text-anchor="end" font-size="10" fill="#555">${Math.round(v)}</text>`;
    const pasoX = redondo(tot / 4);
    for (let v = 0; v <= tot + 0.01; v += pasoX) rej += `<line x1="${X(v)}" x2="${X(v)}" y1="${mt}" y2="${mt + hh}" stroke="#f1f5f9"/><text x="${X(v)}" y="${H - 6}" text-anchor="${v === 0 ? 'start' : 'middle'}" font-size="10" fill="#555">${fmtD(v)}</text>`;
    const marca = (i, color, txt, arriba) => `<circle cx="${X(d[i])}" cy="${Y(h[i])}" r="3" fill="${color}"/><text x="${Math.min(ml + w - 2, Math.max(ml + 2, X(d[i])))}" y="${Y(h[i]) + (arriba ? -6 : 13)}" text-anchor="middle" font-size="10" font-weight="700" fill="${color}">${txt}</text>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `<defs><linearGradient id="pfGr" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient></defs>${rej}
      <path d="${area}" fill="url(#pfGr)" opacity=".9"/><path d="${linea}" fill="none" stroke="#1f2937" stroke-width="1.8" stroke-linejoin="round"/>
      ${marca(st.imx, '#7c2d12', Math.round(st.mx) + ' m', true)}${marca(st.imn, '#14532d', Math.round(st.mn) + ' m', false)}
      <g id="pfCur" style="display:none"><line id="pfCl" y1="${mt}" y2="${mt + hh}" stroke="#e11d48" stroke-width="1.5"/><circle id="pfCc" r="4.5" fill="#e11d48" stroke="#fff" stroke-width="2"/></g>`;
  }
  function cursor(i) {
    if (!perf) return;
    const { dist: d, h, pts } = perf;
    i = Math.max(0, Math.min(h.length - 1, i));
    const g = $p('pfCur'); if (g) { g.style.display = ''; $p('pfCl').setAttribute('x1', perf.X(d[i])); $p('pfCl').setAttribute('x2', perf.X(d[i])); $p('pfCc').setAttribute('cx', perf.X(d[i])); $p('pfCc').setAttribute('cy', perf.Y(h[i])); }
    const k = Math.max(1, Math.round(h.length / 80)), a = Math.max(0, i - k), b = Math.min(h.length - 1, i + k);
    const pend = d[b] > d[a] ? (h[b] - h[a]) / (d[b] - d[a]) * 100 : 0;
    $p('pfInfo').innerHTML = `<b>${fmtD(d[i])}</b> · <b>${Math.round(h[i])} m</b> · pendiente ${pend >= 0 ? '+' : ''}${pend.toFixed(0)} %`;
    if (!marcaPf) marcaPf = L.marker(pts[i], { icon: L.divIcon({ className: '', html: '<div class="pf-dot"></div>', iconSize: [14, 14], iconAnchor: [7, 7] }), interactive: false, pmIgnore: true, zIndexOffset: 1000 }).addTo(capaPerfil);
    else marcaPf.setLatLng(pts[i]);
  }
  function indiceEn(clientX) {
    const r = $p('pfSvg').getBoundingClientRect(), vb = $p('pfSvg').viewBox.baseVal;
    const x = (clientX - r.left) * (vb && vb.width ? vb.width / r.width : 1);
    const dd = (x - perf.ml) / perf.w * perf.dist[perf.dist.length - 1];
    let lo = 0, hi = perf.dist.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (perf.dist[m] < dd) lo = m; else hi = m; }
    return dd - perf.dist[lo] < perf.dist[hi] - dd ? lo : hi;
  }
  const svgEl = $p('pfSvg');
  ['pointerdown', 'pointermove'].forEach(ev => svgEl.addEventListener(ev, e => {
    if (!perf || (ev === 'pointermove' && e.pointerType !== 'mouse' && !e.buttons)) return;
    e.preventDefault(); cursor(indiceEn(e.clientX));
  }));
  function encuadrar() {
    if (!perf) return;
    map.fitBounds(L.latLngBounds(perf.linea), { paddingTopLeft: [30, 70], paddingBottomRight: [30, caja.offsetHeight + 30], maxZoom: 16 });
  }
  function cerrar() {
    caja.hidden = true; perf = null; capaPerfil.clearLayers(); marcaPf = null;
    if (map.hasLayer(capaPerfil)) map.removeLayer(capaPerfil);
  }
  $p('pfX').onclick = cerrar;
  $p('pfZoom').onclick = encuadrar;
  $p('pfCsv').onclick = () => {
    if (!perf) return;
    const filas = ['distancia_m;altitud_m;lat;lon'].concat(perf.h.map((v, i) => `${Math.round(perf.dist[i])};${v.toFixed(1)};${perf.pts[i].lat.toFixed(6)};${perf.pts[i].lng.toFixed(6)}`));
    const nom = (perf.nombre || 'perfil').replace(/[\\/:*?"<>|]+/g, '_') + '.csv';
    if (window.gisGPX) gisGPX.descargar(nom, filas.join('\n'), 'text/csv');
  };
  window.addEventListener('resize', () => { if (perf) pintarGrafico(); });

  /** Muestra el perfil de elevación a lo largo de una línea (lista de puntos). */
  async function perfil(lls, nombre) {
    lls = (lls || []).map(p => L.latLng(p)).filter((p, i, a) => !i || p.distanceTo(a[i - 1]) > 0.1);
    if (lls.length < 2) { toast('Hacen falta al menos 2 puntos'); return; }
    map.closePopup();
    const tot = lls.reduce((s, p, i) => i ? s + p.distanceTo(lls[i - 1]) : 0, 0);
    const n = Math.max(60, Math.min(600, Math.round(tot / 8) + 1));
    const den = densificar(lls, n), latM = lls[0].lat * Math.PI / 180;
    const zPref = Math.max(10, Math.min(ZMAX, Math.ceil(Math.log2(156543.034 * Math.cos(latM) / Math.max(1, den.tot / (n - 1) / 2)))));
    caja.hidden = false; $p('pfTit').textContent = nombre || 'Perfil de elevación';
    $p('pfStats').textContent = ''; $p('pfSvg').innerHTML = ''; $p('pfInfo').textContent = 'Calculando el perfil…';
    capaPerfil.clearLayers(); marcaPf = null; capaPerfil.addTo(map);
    L.polyline(lls, { color: '#fff', weight: 7, opacity: .9, interactive: false, pmIgnore: true }).addTo(capaPerfil);
    L.polyline(lls, { color: '#e11d48', weight: 3.5, interactive: false, pmIgnore: true }).addTo(capaPerfil);
    const seq = (perfil._seq = (perfil._seq || 0) + 1);
    const h = await altitudes(den.pts, zPref);
    if (seq !== perfil._seq || caja.hidden) return;
    if (h.every(v => v !== v)) {
      $p('pfInfo').textContent = 'No hay datos de elevación para esta zona: sin conexión y sin el relieve descargado. Descárgalo en «Sin conexión».';
      return;
    }
    const huecos = rellenarHuecos(h), st = estadisticas(den.dist, h);
    perf = { pts: den.pts, dist: den.dist, h, st, linea: lls, nombre: nombre || 'perfil' };
    $p('pfStats').innerHTML = `<span>Distancia <b>${fmtD(den.tot)}</b></span><span>Subida <b>+${Math.round(st.sub)} m</b></span><span>Bajada <b>−${Math.round(st.baj)} m</b></span>
      <span>Mín <b>${Math.round(st.mn)} m</b></span><span>Máx <b>${Math.round(st.mx)} m</b></span><span>Pendiente máx. <b>${st.pmax.toFixed(0)} %</b></span>
      <span>Media <b>${((st.fin - st.ini) / Math.max(1, den.tot) * 100).toFixed(1)} %</b></span>`;
    pintarGrafico();
    $p('pfInfo').innerHTML = huecos ? `<span style="color:#A3410A">${icono('aviso')} Sin datos en parte del recorrido (${Math.round(huecos / h.length * 100)} %): se ha interpolado</span>`
      : 'Desliza el dedo sobre el gráfico para ver cada punto en el mapa';
    encuadrar();
  }

  /* ======================= Altitud en fichas y en el cuadro de coordenadas ======================= */
  function rellenarAltitudes(raiz) {
    if (!raiz) return;
    raiz.querySelectorAll('.altv:not([data-ok])').forEach(td => {
      td.setAttribute('data-ok', '1');
      altitud(L.latLng(+td.dataset.lat, +td.dataset.lng)).then(a => { td.textContent = a == null ? 'sin datos (sin conexión)' : a + ' m'; });
    });
  }
  map.on('popupopen', e => rellenarAltitudes(e.popup.getElement()));

  window.gisElev = { altitud, altitudes, perfil, rellenarAltitudes, cerrarPerfil: cerrar };
})();
