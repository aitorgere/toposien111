/* GIS SIEN 111 — app.js: Sincronización, entrada y salida, panel, mapas sin conexión y arranque.
   La app se reparte en varios archivos que se cargan en este orden (index.html): nucleo.js, mapa.js, capas.js,
   operaciones.js, posicion.js, app.js. Todos comparten las mismas variables globales. */
/* ===================== Sincronización periódica ===================== */
let syncBusy = false, syncTimer = null, avisoVersion = '', porEntrar = '', porEntrarN = 0;
function borrEditando() { let e = false; borrGroup.eachLayer(l => { if (l.pm && l.pm.enabled && l.pm.enabled()) e = true; }); return e; }
async function doSync() {
  if (!TOKEN || !ME) return;
  if (syncBusy) { syncOtraVez = true; return; }   // al acabar la actual se lanza otra (p. ej. con una posición nueva)
  syncBusy = true; ultSync = Date.now();
  try {
    flushOutbox().catch(e => console.warn('cola', e));   // va por su cuenta: una foto que tarda en subir no retrasa tu posición ni los cambios de los demás
    const pos = pendingPos, id = op.id || '';
    const r = JSON.parse(await rpc('sync', [id, pos], 15000));
    ultSyncOk = Date.now();
    if (pendCrear && op._nueva && !guardandoP) { pendCrear = false; toast('Ya hay cobertura: pulsa «Guardar como operación» para publicarla', 8000); }
    if (pendingPos === pos) pendingPos = null;
    const mismo = (op.id || '') === id;   // si mientras tanto se ha cambiado de mapa, esta respuesta es del anterior
    if (!mismo) { syncOtraVez = true; r.version = 0; r.borrada = false; r.aportaciones = r.posiciones = null; }
    if (op.id && r.borrada) quitarAbierta(op.id);
    if (op.id && r.borrada) toast('Esta operación ya no existe en el servidor', 4000);
    if (op.id && r.version && r.version > (op.version || 0) && !guardadoPendiente(op.id) && !guardandoP) {
      // Con algo a medias (formulario abierto, dibujando, editando, midiendo…) se espera: se recarga en la siguiente
      const ocupado = pending || !$('modal').hidden || modoOcupado() || borrEditando();
      if (!isDirty && !ocupado) { if (await abrir(op.id, true)) toast('Mapa actualizado por ' + r.modificadoPor); }
      else if (isDirty && avisoVersion !== op.id + ':' + r.version) { avisoVersion = op.id + ':' + r.version; toast(`${r.modificadoPor} ha publicado cambios. Guarda o recarga.`, 5000); }
    }
    if (r.aportaciones) renderAportaciones(r.aportaciones);
    if (r.posiciones) renderPosiciones(r.posiciones, r.ahora);
    else if (mismo && posData.length) renderPosiciones([], r.ahora);
    if (r.activa !== ACTIVA) {
      ACTIVA = r.activa; refreshTitle();
      porEntrar = esAdmin() ? '' : ACTIVA; porEntrarN = 0;
    }
    // La operación activa se abre sola a la gente; si estaban con algo a medias, en cuanto terminen
    if (porEntrar && (porEntrar === op.id || porEntrar !== ACTIVA)) porEntrar = '';
    if (porEntrar && !abriendo && !isDirty && !pending && $('modal').hidden && !modoOcupado() && !borrEditando()) {
      const cual = porEntrar; porEntrar = '';
      if (await abrir(cual)) toast('Se ha activado una operación nueva'); else if (++porEntrarN < 3) porEntrar = cual;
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
  const ultima = lsGet('gis_ultima'), inicial = ACTIVA || (ultima !== 'nueva' && ultima);
  applyPermissions(); renderList(); writeForm();
  const abrirInicial = () => {
    if (inicial) abrir(inicial).then(ok => { if (ok === false) irALibre(); });
    else irALibre();
  };
  // Si la app se cerró creando una operación nueva, se sigue con ella (si es de hoy; si no, queda en Abrir)
  if (ultima === 'nueva' && esAdmin()) abrirNueva(12).then(ok => { if (ok === false) abrirInicial(); });
  else abrirInicial();
  pedirAlmacenPersistente().then(infoAlmacen);   // que el móvil no borre los datos sin conexión
  comprobarSinConexion(); vigilarInstalacion(); soltarHueco();   // (el hueco, por si una descarga se quedó a medias)
  setTimeout(() => { if (window.gisHerr && gisHerr.revisarTrack) gisHerr.revisarTrack(); }, 2500);   // ¿track a medias?
  clearInterval(syncTimer);
  syncTimer = setInterval(() => { if (!document.hidden && Date.now() - ultSync >= (op.id ? 15000 : 40000)) doSync(); }, 5000);   // cada 15 s en operación, 40 s fuera
  doSync();
}
// Respuesta del servidor que llega cuando ya se trabajaba con lo guardado (arranque con cobertura lenta)
function actualizarYo(r) {
  if (!ME || !r || !r.usuario || r.usuario.usuario !== ME.usuario) return;
  const mismoRol = ME.rol === r.usuario.rol;
  ME = r.usuario; LIBRO_URL = r.libroUrl || LIBRO_URL;
  lsSet('gis_me', JSON.stringify({ usuario: r.usuario, activa: r.activa, libroUrl: r.libroUrl }));
  $('meTxt').textContent = `${ME.nombre} (${ME.rol})`;
  if (LIBRO_URL) $('lnkUsuarios').href = LIBRO_URL;
  actualizarShareBar(); applyPermissions(mismoRol); refreshTitle();
}
function salirLocal(msg) {
  guardarSuelto(); aperturaN++; abriendo = null; libreListo = false; porEntrar = '';
  guardarCambiosLocales();   // si la sesión caduca con cambios sin publicar, se recuperan al volver a entrar
  TOKEN = null; ME = null; lsDel('gis_token');
  clearInterval(syncTimer); stopWatch();
  $('shareBar').hidden = true; posGroup.clearLayers(); layersCtl.removeLayer(posGroup); map.removeLayer(posGroup);
  drawn.clearLayers(); propGroup.clearLayers(); borrGroup.clearLayers(); baseGroup.clearLayers(); op = nuevaOp(); setDirty(false); reiniciarDeshacer();
  Object.values(capaLayers).forEach(g => map.removeLayer(g));
  $('panel').hidden = true;
  mostrarLogin(msg);
}
/* Al salir se borra la sesión, y para volver a entrar hace falta el servidor: sin cobertura te quedarías fuera de la app */
async function salirSesion() {
  toast('Comprobando la conexión…', 12000);
  await dejarActual();   // lo que falte por publicar queda en la cola de tu usuario
  let red = true;
  try { await rpc('yo', [], 8000); } catch (err) { red = !(err.offline || err.temporal); }
  if (!ME) return;   // la sesión ya había caducado
  if (red && outbox.length) await Promise.race([flushOutbox(), new Promise(r => setTimeout(r, 10000))]);
  $('toast').classList.remove('show');
  const go = () => { rpc('logout', []).catch(() => {}); setTimeout(() => salirLocal('Has salido.'), 50); };
  const n = outbox.length, avisos = [];
  if (!red) avisos.push('<b>No hay conexión.</b> Si sales ahora, no podrás volver a entrar en la app, ni ver los mapas guardados, hasta que tengas cobertura.');
  if (n) avisos.push(`Tienes ${n} ${n > 1 ? 'envíos pendientes' : 'envío pendiente'} de publicar. Se queda${n > 1 ? 'n' : ''} en este móvil y saldrá${n > 1 ? 'n' : ''} cuando vuelvas a entrar con tu usuario.`);
  if (esAdmin() && await DB.get(nuevaKey())) avisos.push('Tienes una operación nueva sin publicar. Se queda guardada en este móvil: la encontrarás en «Abrir» cuando vuelvas a entrar con tu usuario.');
  if (!avisos.length) { go(); return; }
  modal(`<h3>¿Seguro que quieres salir?</h3>${avisos.map(a => `<p>${a}</p>`).join('')}<button class="btn" onclick="closeModal()">Quedarme</button><button class="btn del" id="sSalir">Salir igualmente</button>`);
  $('sSalir').onclick = () => { closeModal(); go(); };
}
$('btnSalir').onclick = e => {
  e.preventDefault();
  salirSesion();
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
  $('panel').hidden = false; $('btnMenu').innerHTML = icono('x');
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  document.querySelectorAll('.tab').forEach(t => t.hidden = t.id !== tab);
  if (tab === 'tAbrir') listarOps();
  if (tab === 'tEl') renderList();
  if (tab === 'tCapas') renderCapList();
  if (tab === 'tPer') renderPersonal();
}
function cerrarPanel() { $('panel').hidden = true; $('btnMenu').innerHTML = icono('menu'); }
$('btnMenu').onclick = () => { $('panel').hidden ? openPanel('tOp') : cerrarPanel(); };
$('btnCerrarPanel').onclick = cerrarPanel;
new MutationObserver(() => { if ($('panel').hidden) $('btnMenu').innerHTML = icono('menu'); }).observe($('panel'), { attributes: true, attributeFilter: ['hidden'] });
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => openPanel(b.dataset.tab));
$('btnGuardar').onclick = () => guardar().catch(() => {});
$('btnNueva').onclick = nueva;
$('btnVaciar').onclick = vaciarLibre;
$('btnRecargar').onclick = () => {
  if (!op.id) { listarOps(); return; }
  const go = () => abrir(op.id, false, true);
  isDirty ? confirmBox('Hay cambios sin publicar. ¿Descartarlos y cargar la última versión publicada?', 'Descartar y recargar', () => descartarCambios().then(go)) : go();
};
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
let almacenProtegido = null, libsFaltan = null, instalada = null;   // instalada: ¿está la app entera guardada en el móvil?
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
  if (instalada === false) txt += (txt ? ' · ' : '') + '⚠ La app aún no está guardada en el móvil: déjala abierta con buena cobertura hasta que aquí ponga «lista para usar sin conexión»';
  else if (instalada === null && !('serviceWorker' in navigator)) txt += (txt ? ' · ' : '') + '⚠ Este navegador no permite usar la app sin conexión (¿modo privado?)';
  else if (libsFaltan === 0) txt += (txt ? ' · ' : '') + 'App lista para usar sin conexión ✓';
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
/* Primera vez: comprueba que la app acaba de guardarse en el móvil; si falla por la cobertura, se reintenta mientras esté abierta */
async function vigilarInstalacion(n = 0) {
  const sw = navigator.serviceWorker;
  if (!sw) { infoAlmacen(); return; }
  const lista = () => { const primera = instalada === false; instalada = true; infoAlmacen(); if (primera) toast('La app ya está guardada en el móvil: funciona sin conexión ✓', 5000); };
  let reg = null;
  try { reg = await sw.getRegistration(); if (!reg) reg = await sw.register('sw.js'); } catch (e) {}
  if (reg && reg.active) { lista(); return; }
  instalada = false; infoAlmacen();
  const w = reg && (reg.installing || reg.waiting);
  let hecho = false;
  const otra = () => {
    if (hecho) return; hecho = true;
    if (n === 0) toast('⚠ La app aún no se ha podido guardar en el móvil. Déjala abierta con buena cobertura: se reintenta sola.', 7000);
    setTimeout(() => vigilarInstalacion(n + 1), Math.min(10000 * (n + 1), 60000));
  };
  if (!w) { otra(); return; }
  const mirar = () => { if (w.state === 'activated' && !hecho) { hecho = true; lista(); } else if (w.state === 'redundant') otra(); };
  w.addEventListener('statechange', mirar); mirar();
}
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
  let libre = Infinity;
  const calc = () => {
    const b = zona(), zmax = +$('dZoom').value, sel = [...document.querySelectorAll('.dCapa:checked')].map(x => x.value);
    const { tot, mb } = estimar(b, zmax, sel);
    $('dEst').textContent = `${tot.toLocaleString('es')} teselas · unos ${Math.round(mb)} MB` + (tot > 40000 ? ' · Demasiado: reduce la zona o el detalle' : mb > libre ? ` · ⚠ Puede que no quepa: a la app le quedan unos ${Math.round(libre)} MB` : '');
    $('dOk').disabled = !sel.length || tot > 40000;
    return { b, zmax, sel };
  };
  document.querySelectorAll('#modalBox select, .dCapa').forEach(el => el.onchange = calc);
  calc(); espacioLibre().then(x => { libre = x; if ($('dEst')) calc(); });
  $('dOk').onclick = () => { const { b, zmax, sel } = calc(); descargar(b, zmax, sel); };
}
async function espacioLibre() {   // MB que el navegador deja usar todavía a la app (Infinity si no lo dice)
  try { const e = await navigator.storage.estimate(); return e.quota ? Math.max(0, e.quota - e.usage) / 1048576 : Infinity; } catch (e) { return Infinity; }
}
async function porBajar(b, zmax, sel) {   // MB que faltan de verdad (sin contar lo ya descargado)
  const ya = new Set((await (await caches.open(TILE_CACHE)).keys()).map(r => r.url));
  let kb = 0;
  for (const k of sel) for (const u of urlsTeselas(k, b, 6, zmax)) if (!ya.has(u)) kb += DESCARGABLES[k];
  return kb / 1024;
}
/* Mientras se descargan mapas se aparta un hueco en el móvil; al acabar se suelta. Así, aunque los mapas llenen el espacio,
   queda sitio para guardar dibujos, fotos y envíos pendientes. (El móvil no dice cuánto espacio libre tiene de verdad.) */
const RESERVA_CACHE = 'gis-reserva', RESERVA_MB = 15;
async function apartarHueco() {
  try { await (await caches.open(RESERVA_CACHE)).put('./hueco', new Response(new Blob([new Uint8Array(RESERVA_MB * 1048576)]))); return true; }
  catch (e) { await soltarHueco(); return !(e && e.name === 'QuotaExceededError'); }
}
function soltarHueco() { return caches.delete(RESERVA_CACHE).catch(() => {}); }
async function descargar(b, zmax, sel, aunqueNoQuepa) {
  if (descargando) { toast('Ya hay una descarga en marcha'); return; }
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
  if (!aunqueNoQuepa) {
    const libre = await espacioLibre();
    if (estimar(b, zmax, sel).mb + RESERVA_MB > libre) {
      const mb = await porBajar(b, zmax, sel);
      if (mb + RESERVA_MB > libre) {
        modal(`<h3>${icono('aviso')} No hay espacio para todo el mapa</h3><p>Faltan por bajar unos <b>${Math.round(mb)} MB</b> y a la app le quedan unos <b>${Math.round(libre)} MB</b> en este móvil.</p>
          <p class="muted">Reduce la zona o el detalle, o borra mapas que ya no necesites. Si bajas lo que quepa, primero va lo menos detallado de cada mapa.</p>
          <button class="btn" id="dOtra">Cambiar zona o detalle</button><button class="btn sec" id="dParte">Bajar lo que quepa</button><button class="btn sec" onclick="closeModal()">Cancelar</button>`);
        $('dOtra').onclick = dialogoDescarga;
        $('dParte').onclick = () => { closeModal(); descargar(b, zmax, sel, true); };
        return;
      }
    }
  }
  descargando = true;
  if (!(await apartarHueco())) {
    descargando = false; closeModal(); infoAlmacen();
    toast('No queda espacio en el móvil para descargar mapas. Borra algo del móvil o los mapas descargados y vuelve a intentarlo.', 7000);
    return;
  }
  let pantalla = null;   // mantiene la pantalla encendida: si se apaga, el móvil corta la descarga
  try { if (navigator.wakeLock) pantalla = await navigator.wakeLock.request('screen'); } catch (e) {}
  const total = estimar(b, zmax, sel).tot;
  descargaCancelada = false;
  modal(`<h3>Descargando mapas…</h3><progress id="pBar" max="${total}" value="0"></progress><p class="muted" id="pTxt">0 / ${total}</p>
    <p class="muted">Deja la app abierta hasta que termine (la pantalla se mantiene encendida). Si se corta, repítela: solo baja lo que falte.</p><button class="btn sec" id="pCancel">Cancelar</button>`);
  $('pCancel').onclick = () => { descargaCancelada = true; };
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
          if (await valida(vista)) { await cache.put(url, vista); await vistas.delete(url); }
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
  await soltarHueco();
  descargando = false;
  try { if (pantalla) await pantalla.release(); } catch (e) {}
  if ($('pBar')) closeModal();   // solo cierra su propio diálogo
  infoAlmacen();
  if (sinEspacio) toast('No ha cabido todo el mapa: el móvil se ha quedado sin espacio. He dejado hueco para tus dibujos y fotos.', 7000);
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
  const id = op.id;
  toast('Guardando la operación en el móvil…', 120000);
  try {
    const { d, local } = await cargarOpDatos(id, true);
    // Se cuenta todo lo que no se haya podido guardar: decir «lista» sin estarlo es peor que no decir nada
    let sinRed = local && !guardadoPendiente(id), capas = 0, fotos = 0, base = false;
    const bajar = async (clave, pedir) => {   // true si queda guardado en el móvil
      if (await DB.get(clave)) return true;
      for (let i = 0; i < 2 && !sinRed; i++) {
        try { const v = await pedir(); if (v && await DB.set(clave, v)) return true; } catch (e) { if (e.offline && i) sinRed = true; }
      }
      return false;
    };
    for (const c of d.capas || []) if (!(await bajar('capa:' + c.id, async () => JSON.parse(await api('cargarCapa', c.id))))) capas++;
    if (!sinRed) { try { base = await DB.set('base:' + id, JSON.parse(await api('cargarCapaBase', id))); } catch (e) { if (e.offline) sinRed = true; } }
    if (!base) base = !!(await DB.get('base:' + id));
    const ids = new Set();
    ((d.features && d.features.features) || []).forEach(f => (f.properties && f.properties.fotos || []).forEach(x => ids.add(x)));
    for (const fid of ids) if (!(await bajar('foto:' + fid, () => api('cargarFoto', fid)))) fotos++;
    await pedirAlmacenPersistente(); comprobarSinConexion(); infoAlmacen();
    const falta = [];
    if (capas) falta.push(capas > 1 ? capas + ' capas' : '1 capa');
    if (fotos) falta.push(fotos > 1 ? fotos + ' fotos' : '1 foto');
    if (!base) falta.push('la capa permanente (puntos de agua, helisuperficies…)');
    if (libsFaltan > 0 || instalada === false) falta.push('parte de la propia app');
    if (falta.length || sinRed) {
      $('toast').classList.remove('show');
      modal(`<h3>${icono('aviso')} La operación no está lista del todo</h3>
        ${falta.length ? `<p>Falta por guardar en el móvil: <b>${esc(falta.join(', '))}</b>.</p>` : ''}
        <p>${sinRed ? 'No hay conexión: lo que ya estaba guardado se puede usar, pero no he podido comprobar si hay una versión más nueva.' : 'El resto sí está guardado.'} Repítelo con buena cobertura: solo bajará lo que falte.</p>
        <button class="btn" id="pOtra">Volver a intentarlo</button><button class="btn sec" onclick="closeModal()">Cerrar</button>`);
      $('pOtra').onclick = () => { closeModal(); prepararOp(); };
      return;
    }
    toast('Operación, capas y fotos guardadas en el móvil ✓ Ahora descarga los mapas de la zona.', 5000);
    if (op.id === id) setTimeout(op.descargaSugerida ? descargarSugerida : dialogoDescarga, 800);
  } catch (e) { toast('No se pudo preparar: ' + e.message, 5000); }
}
$('btnDescargar').onclick = dialogoDescarga;
$('btnBorrarMapas').onclick = borrarMapas;
$('btnPreparar').onclick = prepararOp;
$('btnSugerida').onclick = descargarSugerida;
$('btnZonaSugerida').onclick = definirZonaSugerida;

/* ===================== Arranque ===================== */
const abiertaEn = Date.now();
if ('serviceWorker' in navigator) {
  // La app abre siempre con la versión guardada; si al abrirla había una nueva, se instala en segundo plano.
  // Si acaba de abrirse y no hay nada a medias, se recarga sola con la nueva; si no, se avisa.
  const habiaVersion = !!navigator.serviceWorker.controller;
  let avisado = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (avisado || !habiaVersion) return;
    avisado = true;
    const libre = !isDirty && !pending && $('modal').hidden && !guardandoP && !(typeof modoOcupado === 'function' && modoOcupado());
    if (libre && Date.now() - abiertaEn < 30000) { guardarCambiosLocales(); location.reload(); return; }
    toast('Hay una versión nueva de la app. Ciérrala y ábrela para usarla.', 6000);
  });
}
updateStatus();
if (window.gisFalta) console.warn('Falta algún archivo de la app: no se arranca (ver index.html)');
else if (TOKEN) {
  let meCache = null;
  try { meCache = JSON.parse(lsGet('gis_me') || 'null'); } catch (e) {}
  $('lMsg').textContent = 'Conectando…';
  // Si ya habías entrado antes en este móvil se entra al momento con lo guardado, sin esperar al servidor;
  // su respuesta (rol, operación activa…) se aplica cuando llega. Si la sesión ha caducado, rpc pide volver a entrar.
  let dentro = false;
  if (meCache && meCache.usuario) { dentro = true; entrar(meCache); }
  rpc('yo', []).then(r => { if (dentro) actualizarYo(r); else entrar(r); }).catch(e => {
    if (dentro) return;   // ya se trabaja con lo guardado; si la sesión ha caducado, rpc ya ha pedido volver a entrar
    if (e.offline && meCache) { entrar(meCache); toast('Sin conexión: trabajando con lo guardado en el móvil', 4000); }
    else if (e.offline) mostrarLogin('Sin conexión. Vuelve a intentarlo con cobertura.');
    else if (!/SESION/.test(e.message)) mostrarLogin(e.message);
  });
} else {
  mostrarLogin(/script\.google/.test(API_URL) ? '' : 'Falta configurar API_URL en config.js');
}

/* ===================== Cuánto ha tardado en abrirse (se ve en el menú, sección «Sin conexión») ===================== */
(function medirArranque() {
  const el = $('arranque'); if (el && !window.gisFalta) el.remove();
  const total = performance.now() / 1000;
  const nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
  const pagina = (nav.responseEnd || 0) / 1000;
  const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
  const s = n => n.toFixed(1).replace('.', ',') + ' s';
  const pinta = v => {
    $('arranqueInfo').textContent = `Último arranque: ${s(total)} (página ${s(pagina)}) · ` +
      (sw ? 'cargada desde el móvil' : 'cargada desde internet (la app aún no estaba instalada en el móvil)') + (v ? ' · ' + v.replace('gis-app-', '') : '');
  };
  pinta('');
  if (sw) {
    navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.tipo === 'version') pinta(e.data.v); });
    sw.postMessage('version');
  }
})();
