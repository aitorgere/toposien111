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
  // Todo lo que sigue es de ESTA operación. Si mientras se publica (cobertura lenta) se abre otra o el mapa libre, el
  // resultado no puede tocar lo que haya entonces en pantalla: al salir, dejarActual() ya ha puesto los cambios en la cola.
  const mia = op, sigue = () => op === mia;
  if (!op.nombre) { toast('Ponle un nombre a la operación'); if (!auto) { openPanel('tOp'); $('opNombre').focus(); } throw new Error('sin nombre'); }
  const nueva = !op.id;
  const eraNuevaDraft = !!op._nueva;
  let n = cambiosN;   // si se sigue editando mientras se publica, esos cambios quedan pendientes para la siguiente vez
  const snapshot = () => { n = cambiosN; return copiaOp(); };
  const quedaPendiente = () => cambiosN !== n;
  if (auto) estadoPub('Publicando…'); else toast('Guardando…', 15000);
  try {
    let ya = null;
    if (nueva && (op._enviado || op._creada)) {   // el intento anterior se cortó: puede que el servidor sí la creara (si no, saldría repetida)
      ya = await buscarCreada(mia);
      if (!sigue()) return;
      if (ya) op._creada = ya.id;
    }
    if (!nueva && guardadoPendiente(op.id)) { const e = new Error('cola'); e.offline = true; throw e; }   // respeta el orden de la cola
    for (const l of drawn.getLayers()) if (l.feature && l.feature.properties && l.feature.properties.fotos) await subirFotosDe(l.feature.properties);
    if (!sigue()) return;
    await subirCapasDe(op.capas);
    if (!sigue()) return;
    const data = snapshot(), enviado = huella(data);
    if (ya) { data.id = ya.id; data.version = ya.version; }
    if (nueva && !ya) op._enviado = JSON.stringify(data.features);
    if (eraNuevaDraft) guardarNueva();
    const r = JSON.parse(await api('guardarOperacion', JSON.stringify(data), false));
    if (!sigue()) { await publicadaTrasSalir(r, data, enviado, eraNuevaDraft ? mia._nid : 0); return; }
    op.id = r.id; op.version = r.version; op.modificadoPor = ME.nombre; ['_nueva', '_nid', '_enviado', '_creada'].forEach(k => delete op[k]);
    data.id = r.id; data.version = r.version; data.modificadoPor = ME.nombre;
    DB.set('op:' + r.id, data);
    marcarAbierta(op.id, op.nombre);
    if (nueva) { clearTimeout(setDirty._t); DB.del(eraNuevaDraft ? nuevaKey() : libreKey()); lsSet('gis_ultima', op.id); writeForm(); }
    if (quedaPendiente()) { setDirty(true); guardarCambiosLocales(); }
    else { if (!nueva) borrarCambiosLocales(op.id); setDirty(false); }
    applyPermissions(true); renderCapList(); if (nueva) cargarBase();
    estadoPub('Publicado ' + horaTxt());
    if (!auto) toast('Guardado y publicado ✓');
  } catch (err) {
    if (!sigue()) return;   // ya está en la cola de envíos
    const conflicto = /CONFLICTO/.test(err.message || '');
    if ((err.offline || conflicto) && !nueva) {
      // Sin cobertura: a la cola. Conflicto (otro publicó antes): también a la cola, que comprueba si ya estaba publicado,
      // pregunta qué hacer o lo guarda en «Cambios recuperados»
      const data = snapshot();
      await DB.set('op:' + op.id, data);
      const enCola = await enqueue({ tipo: 'guardar', opId: data.id, data });
      if (!sigue()) return;
      if (quedaPendiente()) { setDirty(true); guardarCambiosLocales(); }
      else { if (enCola) borrarCambiosLocales(op.id); setDirty(false); }   // la copia de seguridad solo se borra si la cola se ha guardado
      applyPermissions(true); estadoPub('');
      if (conflicto) { toast('Otra persona ha publicado cambios en esta operación a la vez que tú', 5000); flushOutbox(); }
      else {
        if (!auto) toast('Sin conexión: guardado en el móvil. Se publicará solo al recuperar cobertura.', 5000);
        if (online) setTimeout(doSync, 300);
      }
      return;
    }
    estadoPub('');
    if (nueva && !esTemporal(err)) delete op._enviado;
    if (eraNuevaDraft) { await guardarNueva(); if (err.offline) pendCrear = true; }
    if (err.offline) toast(eraNuevaDraft ? 'Sin conexión: la operación queda guardada en este móvil. Pulsa «Guardar como operación» cuando haya cobertura (la app te avisará).'
      : 'Para crear una operación nueva hace falta conexión. Tu trabajo sigue guardado en el mapa libre.', 6000);
    else toast((auto ? 'No se pudo publicar automáticamente: ' : 'Error al guardar: ') + err.message, 7000);
    throw err;
  }
}
/* ===================== Mapas independientes ===================== */
/* En pantalla hay UN mapa: una operación o el mapa libre. Nada de uno puede acabar en otro:
   - aperturaN: cada vez que se cambia de mapa sube; lo que llegue tarde de una apertura anterior se descarta.
   - dejarActual(): al salir de una operación con cambios sin publicar, se ponen en la cola y se publican solos en la suya.
   - Los cambios que chocan con los de otra persona van a «Cambios recuperados» (Menú → Abrir), nunca al mapa libre. */
let aperturaN = 0, abriendo = null, libreListo = false;
let pendCrear = false;   // se intentó crear una operación sin cobertura: se avisa cuando vuelva
const vistas = {};   // dónde se estaba mirando en cada mapa, para volver al mismo sitio
function huella(d) { return JSON.stringify([d.features, d.capas, d.nombre, d.tipo, d.fecha, d.notas, d.base, d.permiso, d.descargaSugerida]); }
// Copia de lo que hay en pantalla, sin los datos internos (los que empiezan por _)
function copiaOp() {
  const d = Object.assign({}, op, { features: toGeoJSON(), capas: (op.capas || []).map(c => Object.assign({}, c)), vista: { c: map.getCenter(), z: map.getZoom() } });
  Object.keys(d).forEach(k => { if (k[0] === '_') delete d[k]; });
  return d;
}
async function dejarActual() {
  let n;
  do {
    n = edicionesN;
    clearTimeout(autoPubT);
    vistas[claveDeshacer()] = { c: map.getCenter(), z: map.getZoom() };
    if (!ME) return;
    if (!op.id) { await guardarSuelto(); continue; }
    if (!isDirty) continue;
    readForm();
    if (!puedeEditar() || !op.nombre) { await guardarCambiosLocales(); continue; }   // se recuperan al volver a abrirla
    const id = op.id, data = copiaOp();
    await DB.set('op:' + id, data);
    if (await enqueue({ tipo: 'guardar', opId: id, data })) await borrarCambiosLocales(id);
    if (n === edicionesN) setDirty(false);
  } while (n !== edicionesN);   // si justo entonces se ha dibujado algo más, se guarda otra vez
}
// La publicación ha terminado cuando ya se estaba en otro mapa: se actualiza la copia de SU operación y su envío pendiente
const creadas = {};   // borrador → operación ya creada, por si la respuesta llega justo mientras se vuelve a abrir el borrador
async function publicadaTrasSalir(r, data, enviado, nid) {
  data.id = r.id; data.version = r.version; data.modificadoPor = ME ? ME.nombre : data.modificadoPor;
  if (nid) creadas[nid] = r.id;
  if (nid) {   // era una operación nueva: su borrador ya no hace falta (y lo que se le añadiera después va a la operación creada)
    if (op._nueva && op._nid === nid) {   // se ha vuelto a ella
      const mas = huella(copiaOp()) !== enviado;
      op.id = r.id; op.version = r.version; op.modificadoPor = data.modificadoPor; ['_nueva', '_nid', '_enviado', '_creada'].forEach(k => delete op[k]);
      clearTimeout(setDirty._t); await DB.del(nuevaKey()); await DB.set('op:' + r.id, data);
      marcarAbierta(op.id, op.nombre); lsSet('gis_ultima', op.id); writeForm(); applyPermissions(true); setDirty(mas);
      return;
    }
    const b = await DB.get(nuevaKey());
    if (b && b._nid === nid) {
      if (huella(b) !== enviado) {
        const d = Object.assign({}, b, { id: r.id, version: r.version }); Object.keys(d).forEach(k => { if (k[0] === '_') delete d[k]; });
        await enqueue({ tipo: 'guardar', opId: r.id, data: d });
      }
      await DB.del(nuevaKey());
    }
    marcarAbierta(r.id, data.nombre); toast(`Operación «${data.nombre}» creada ✓`, 4000);
  }
  const q = guardadoPendiente(r.id);
  if (q && huella(q.data) !== enviado) q.data.version = r.version;   // se siguió editando antes de salir: esos cambios van detrás
  else if (q) outbox = outbox.filter(x => x !== q);
  if (q) await saveOutbox();
  await DB.set('op:' + r.id, q && outbox.includes(q) ? q.data : data);
  if (op.id === r.id) { op.version = r.version; op.modificadoPor = data.modificadoPor; applyPermissions(true); }   // se ha vuelto a ella
}
/* Al abrir una operación se enseña al momento la copia del móvil, y la sincronización que se lanza a la vez la recarga si en
   el servidor hay una versión más nueva. (Si hay cambios sin publicar se espera al servidor, para comparar con la buena.) */
async function cargarOpDatos(id, delServidor) {
  const pend = guardadoPendiente(id);
  if (pend) return { d: JSON.parse(JSON.stringify(pend.data)), local: true };
  if (!delServidor) {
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
/* Devuelve true si se ha abierto, false si no se ha podido, y nada si entre tanto se ha elegido otro mapa. */
async function abrir(id, silent, delServidor) {
  if (silent && abriendo) return;   // se está abriendo otra: una recarga en segundo plano no la interrumpe
  const tk = ++aperturaN, vale = () => tk === aperturaN;
  if (!silent) abriendo = id;
  const aviso1 = silent ? 0 : setTimeout(() => { if (vale()) toast('Abriendo la operación…', 15000); }, 500);
  try {
    const { d, local, rapido } = await cargarOpDatos(id, silent || delServidor);
    const opId = d.id || id;
    // ¿Quedaron cambios sin publicar de esta operación (la app se cerró antes de publicarlos)?
    let copia = ME ? await DB.get(cambiosKey(opId)) : null, aviso = '';
    if (!vale()) return;
    if (silent && opId === op.id) copia = null;   // recarga de la que ya se está viendo, sin cambios propios: manda la publicada
    if (copia && (copia.version || 0) !== (d.version || 0)) {
      // Mientras tanto se publicó otra versión: no se mezclan; se guardan aparte
      if (await guardarRescate(opId, copia.nombre, (copia.features || {}).features || [], copia.capas || [], 'se publicó una versión más nueva')) {
        await DB.del(cambiosKey(opId));
        aviso = 'Tenías cambios sin publicar, pero se ha publicado una versión más nueva. Los tienes en Abrir → Cambios recuperados.';
      }
      copia = null;
    }
    if (opId !== op.id) await dejarActual();
    else if (silent && (isDirty || pending || modoOcupado())) return;   // se ha empezado a editar mientras llegaba: no se pisa
    if (!vale()) return;
    const feats = copia ? ((copia.features || {}).features || []) : ((d.features && d.features.features) || []);
    delete d.features; delete d.vista_;
    const vista = d.vista; delete d.vista;
    const otra = opId !== op.id, parcial = silent && !otra && !copia, antes = op;
    if (otra) limpiarMapa();
    else if (!parcial) { drawn.clearLayers(); propGroup.clearLayers(); borrGroup.clearLayers(); propSig = ''; propIdsVistos = null; }
    if (pending) pending = null;
    if (!silent) map.closePopup();
    op = Object.assign(nuevaOp(), d, { id: opId });
    libreListo = false;
    if (copia) {
      ['nombre', 'tipo', 'fecha', 'notas', 'base', 'permiso'].forEach(k => { if (copia[k] !== undefined) op[k] = copia[k]; });
      op.capas = (copia.capas || []).map(c => Object.assign({}, c));
      aviso = `Recuperados tus cambios sin publicar (de las ${horaTxt(new Date(copia.copiaHora || Date.now()))}).` +
        (puedeEditar() ? ' Se publicarán solos en un minuto.' : '');
    }
    writeForm();
    if (parcial) {   // ha publicado otra persona: solo se toca lo que cambia (rehacer todo el mapa lo dejaba parado)
      actualizarDibujos(feats);
      const mismasCapas = JSON.stringify(op.capas || []) === JSON.stringify(antes.capas || []);
      if (mismasCapas) op.capas = antes.capas;
      reiniciarDeshacer(); setDirty(false);
      applyPermissions((antes.permiso || '') === (op.permiso || '')); renderList(); if (!mismasCapas) loadCapas(); cargarBase();
    } else {
      addFeatures(feats, drawn, 'main');
      reiniciarDeshacer();
      setDirty(!!copia); applyPermissions(); renderList(); loadCapas(); cargarBase(); cargarBorrador();
    }
    lsSet('gis_ultima', op.id); marcarAbierta(op.id, op.nombre);
    if (!silent) {
      const v = otra && vistas[op.id];
      if (v) map.setView(v.c, v.z, { animate: false });
      else if (drawn.getLayers().length) map.fitBounds(drawn.getBounds(), { padding: [40, 40], maxZoom: 16 });
      else if (vista) map.setView(vista.c, vista.z);
    }
    if (aviso) toast(aviso, 8000);
    else if (rapido) toast('Operación abierta: ' + (op.nombre || ''), 2000);
    else if (!silent) toast(local && !guardadoPendiente(op.id) ? `Sin conexión: versión guardada en el móvil (v${op.version})` : 'Operación abierta: ' + (op.nombre || ''), local ? 4000 : 2500);
    if (!latido() || rapido) doSync();   // con la copia del móvil se comprueba ya si hay versión nueva; además, al entrar en una operación tu posición se envía ya, en la misma sincronización
    return true;
  } catch (err) {
    if (!vale()) return;
    toast('No se pudo abrir: ' + err.message, 5000);
    return false;
  } finally {
    clearTimeout(aviso1);
    if (vale()) abriendo = null;
  }
}
// Deja los dibujos como en `feats` tocando solo los que han cambiado
function claveFeat(f) {
  const p = f.properties || {}, g = f.geometry || {};
  const red = c => Array.isArray(c) ? c.map(red) : typeof c === 'number' ? Math.round(c * 1e6) / 1e6 : c;   // el mapa las da con 6 decimales
  return JSON.stringify([g.type, red(g.coordinates), Object.keys(p).filter(k => k[0] !== '_' && p[k] !== undefined).sort().map(k => [k, p[k]])]);
}
function actualizarDibujos(feats) {
  const quedan = new Map();   // clave → cuántos hay que tener
  const lista = feats.flatMap(explode).map(f => [claveFeat(f), f]);
  lista.forEach(([k]) => quedan.set(k, (quedan.get(k) || 0) + 1));
  drawn.getLayers().forEach(l => {
    if (!l.feature) return;
    const g = l.toGeoJSON(); g.properties = l.feature.properties;
    const k = claveFeat(g), n = quedan.get(k) || 0;
    if (n) quedan.set(k, n - 1); else drawn.removeLayer(l);
  });
  const nuevos = lista.filter(([k]) => { const n = quedan.get(k) || 0; if (n) quedan.set(k, n - 1); return n; }).map(([, f]) => f);
  addFeatures(nuevos, drawn, 'main');
}
// Quita del mapa TODO lo del mapa anterior: dibujos, solicitudes, borradores, capa permanente, capas importadas y personal
function limpiarMapa() {
  [drawn, propGroup, borrGroup, baseGroup].forEach(g => g.clearLayers());
  Object.keys(capaLayers).forEach(k => { map.removeLayer(capaLayers[k]); delete capaLayers[k]; });
  map.closePopup(); propSig = ''; propIdsVistos = null; pending = null; pendingPos = null;
  finZonaSel(); if (zonaRect) { map.removeLayer(zonaRect); zonaRect = null; }
  posGroup.clearLayers(); posData = []; baseSig = '';
  estadoPub('');
}
/* Operación nueva que aún no existe en el servidor: se guarda sola en el móvil hasta que se publique,
   así no se pierde al cerrar la app, sin cobertura o al cambiar de mapa. */
function nuevaKey() { return 'nueva:' + (ME ? ME.usuario : ''); }
function guardarNueva() {
  clearTimeout(setDirty._t);
  if (!op._nueva || op.id || !ME) return Promise.resolve(false);
  readForm();
  const d = copiaOp();
  if (!d.features.features.length && !d.capas.length && !d.nombre && !d.notas) return Promise.resolve(false);
  return DB.set(nuevaKey(), Object.assign(d, { _nid: op._nid, _enviado: op._enviado, _creada: op._creada, _hora: Date.now() }));
}
function guardarSuelto() { return op._nueva ? guardarNueva() : guardarLibre(); }   // lo que no es de ninguna operación publicada
window.abrirNueva = async maxHoras => {   // devuelve false si no hay ninguna a medias
  const tk = ++aperturaN; abriendo = null; porEntrar = '';
  if (op._nueva) await guardarNueva();
  const d = await DB.get(nuevaKey());
  if (tk !== aperturaN) return;
  if (!d || (maxHoras && Date.now() - (d._hora || 0) > maxHoras * 3600e3)) return false;
  await dejarActual();
  if (tk !== aperturaN) return;
  if (creadas[d._nid]) { abrir(creadas[d._nid]); return true; }   // ya no es un borrador
  const feats = (d.features || {}).features || [], v = vistas.nueva || d.vista;
  limpiarMapa(); libreListo = false;
  op = Object.assign(nuevaOp(), d, { id: null, version: 0, _nueva: true });
  delete op.features; delete op.vista; delete op._hora;
  writeForm(); addFeatures(feats, drawn, 'main'); reiniciarDeshacer();
  isDirty = true; $('dirty').hidden = false;
  lsSet('gis_ultima', 'nueva');
  applyPermissions(); renderList(); loadCapas();
  if (v) map.setView(v.c, v.z, { animate: false });
  if (outbox.length) doSync();
  toast('Operación nueva sin publicar: sigue donde la dejaste', 4000);
  return true;
};
window.borrarNueva = () => confirmBox('¿Borrar la operación nueva que aún no se ha publicado? No se puede recuperar.', 'Borrar', async () => {
  const enPantalla = op._nueva;
  clearTimeout(setDirty._t); if (enPantalla) { isDirty = false; op._nueva = false; libreListo = false; }
  await DB.del(nuevaKey());
  if (enPantalla) await irALibre();
  if (!$('tAbrir').hidden) listarOps();
  toast('Borrada');
});
// ¿El intento anterior de crearla llegó al servidor? Solo se da por buena si es del mismo autor y tiene exactamente los mismos dibujos
async function buscarCreada(o) {
  if (o._creada) {
    try { return { id: o._creada, version: JSON.parse(await api('cargarOperacion', o._creada)).version }; } catch (e) { if (esTemporal(e)) throw e; }
  }
  for (const x of await api('listarOperaciones')) {
    if (x.nombre !== o.nombre) continue;
    const c = JSON.parse(await api('cargarOperacion', x.id));
    if ((!c.modificadoPor || c.modificadoPor === ME.nombre) && JSON.stringify(c.features || null) === o._enviado) return { id: x.id, version: c.version };
  }
  return null;
}
window.abrirOp = id => {
  if (window.innerWidth < 700) $('panel').hidden = true;
  porEntrar = '';
  if (id === op.id && !abriendo) { toast('Ya estás en esta operación'); return; }
  abrir(id);
};
/* Operaciones abiertas en este móvil: se cambia de una a otra tocando el nombre de la barra superior */
const abiertasKey = () => 'gis_abiertas:' + (ME ? ME.usuario : '');
function abiertas() { try { return JSON.parse(lsGet(abiertasKey())) || []; } catch (e) { return []; } }
function marcarAbierta(id, nombre) {
  const l = abiertas(), x = l.find(o => o.id === id);
  if (x) x.nombre = nombre; else l.push({ id, nombre });
  lsSet(abiertasKey(), JSON.stringify(l.slice(-12)));
}
function quitarAbierta(id) { lsSet(abiertasKey(), JSON.stringify(abiertas().filter(o => o.id !== id))); }
window.cerrarOp = id => {
  const go = () => { quitarAbierta(id); if ($('listaMapas')) elegirMapa(); };
  if (op.id !== id) { go(); return; }
  irAlLibre().then(go);
};
window.elegirMapa = async () => {
  if (!ME) return;
  if (op._nueva) await guardarNueva();
  const nueva = esAdmin() ? await DB.get(nuevaKey()) : null;
  const fila = (id, nombre, sub, tags, cerrar) => `<div class="row"><div class="t ci" onclick="closeModal();${id ? `abrirOp('${esc(id)}')` : 'irLibre()'}"><div><span class="ri">${icono(id ? 'doc' : 'map')}</span>${esc(nombre)}${tags}</div>${sub ? `<small>${sub}</small>` : ''}</div>
    ${cerrar ? `<button class="btn sec sm" title="Quitar de la lista (no se borra)" onclick="cerrarOp('${esc(id)}')">${icono('x')}</button>` : ''}</div>`;
  const aqui = '<span class="tag g">en pantalla</span>';
  modal(`<div id="listaMapas"></div><h3>Cambiar de mapa</h3><div class="grupo">
    ${fila('', 'Mapa libre', 'Solo tuyo, sin nada de las operaciones', !op.id && !op._nueva ? aqui : '')}
    ${nueva || op._nueva ? `<div class="row"><div class="t ci" onclick="closeModal();${op._nueva ? '' : 'abrirNueva()'}"><div><span class="ri">${icono('edit')}</span>${esc((nueva || op).nombre || 'Operación nueva')}${op._nueva ? aqui : ''}</div><small>Nueva, sin publicar · guardada en este móvil</small></div>
      <button class="btn sec sm" title="Borrarla" onclick="borrarNueva()">${icono('trash')}</button></div>` : ''}
    ${abiertas().map(o => fila(o.id, o.nombre || '(sin nombre)', guardadoPendiente(o.id) ? icono('reloj') + ' cambios pendientes de publicar' : '',
      (o.id === op.id ? aqui : '') + (o.id === ACTIVA ? '<span class="tag g">activa</span>' : ''), true)).join('')}</div>
    <button class="btn" onclick="closeModal();openPanel('tAbrir')">Abrir otra operación…</button><button class="btn sec" onclick="closeModal()">Cerrar</button>`);
};
$('opTitle').onclick = () => elegirMapa();

/* ---- Cambios recuperados: lo que no se pudo publicar, aparte del mapa libre y de las operaciones ---- */
const rescateKey = () => 'rescate:' + (ME ? ME.usuario : '');
async function guardarRescate(opId, nombre, features, capas, motivo) {
  if (!(features || []).length && !(capas || []).length) return true;
  const l = (await DB.get(rescateKey())) || [];
  l.push({ rid: Date.now() + '_' + Math.random().toString(36).slice(2, 7), opId, nombre: nombre || (abiertas().find(o => o.id === opId) || {}).nombre || 'Operación', fecha: Date.now(), motivo, features, capas: capas || [] });
  return DB.set(rescateKey(), l);
}
async function quitarRescate(rid) { await DB.set(rescateKey(), ((await DB.get(rescateKey())) || []).filter(x => x.rid !== rid)); listarOps(); }
async function htmlRescates() {
  const l = (await DB.get(rescateKey())) || [];
  if (!l.length) return '';
  return '<h4>Cambios recuperados</h4><p class="muted">No se pudieron publicar porque otra persona publicó antes o el servidor los rechazó.</p><div class="grupo">' + l.map(x =>
    `<div class="row"><div class="t"><div>${esc(x.nombre)}</div><small>${hace(x.fecha)} · ${x.features.length} elementos${x.capas.length ? ` · ${x.capas.length} capas` : ''} · ${esc(x.motivo || '')}</small>
      <div class="mini"><button class="btn sm" onclick="usarRescate('${x.rid}')">Añadir a la operación</button><button class="btn sec sm" onclick="rescateALibre('${x.rid}')">Pasar al mapa libre</button><button class="btn sec sm roj" title="Borrarlos" onclick="borrarRescate('${x.rid}')">${icono('trash')}</button></div></div></div>`).join('') + '</div>';
}
const buscarRescate = async rid => ((await DB.get(rescateKey())) || []).find(x => x.rid === rid);
window.usarRescate = async rid => {
  const x = await buscarRescate(rid); if (!x) return;
  if (op.id !== x.opId && !(await abrir(x.opId))) return;
  // La copia lleva la operación entera: solo se añade lo que no está ya igual en el mapa
  const clave = f => { const p = Object.assign({}, f.properties); Object.keys(p).forEach(k => { if (k[0] === '_') delete p[k]; }); return JSON.stringify([f.geometry, Object.keys(p).sort().map(k => [k, p[k]])]); };
  const ya = new Set(toGeoJSON().features.map(clave)), nuevos = x.features.filter(f => !ya.has(clave(f)));
  const capas = x.capas.filter(c => !(op.capas || []).some(y => y.id === c.id));
  if (puedeEditar()) {
    addFeatures(nuevos, drawn, 'main');
    if (capas.length) { op.capas = (op.capas || []).concat(capas.map(c => Object.assign({}, c))); loadCapas(); }
    if (nuevos.length || capas.length) setDirty(true);
  } else if (nuevos.length) { addFeatures(nuevos, borrGroup, 'borr'); guardarBorrador(); }
  renderList(); await quitarRescate(rid);
  toast(nuevos.length || capas.length ? `Añadidos ${nuevos.length} elementos${puedeEditar() ? '' : ' a tus dibujos sin publicar'}. Si cambiaste alguno que ya existía, verás los dos: borra el que sobre.` : 'La operación ya tenía todos esos elementos', 7000);
};
window.rescateALibre = async rid => {
  const x = await buscarRescate(rid); if (!x) return;
  await guardarLibre();
  if (await anexarALibre(x.features, x.capas)) { await quitarRescate(rid); toast('Copiado a tu mapa libre'); }
};
window.borrarRescate = rid => confirmBox('¿Borrar estos cambios recuperados? No se pueden volver a recuperar.', 'Borrar', () => quitarRescate(rid));

function libreKey() { return 'libre:' + (ME ? ME.usuario : ''); }
function guardarLibre() {
  clearTimeout(setDirty._t);
  if (op.id || op._nueva || !ME || !libreListo) return Promise.resolve(false);
  return DB.set(libreKey(), { nombre: op.nombre, tipo: op.tipo, fecha: op.fecha, notas: op.notas, permiso: op.permiso, base: op.base,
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
  const tk = ++aperturaN; abriendo = null;
  clearTimeout(autoPubT); clearTimeout(setDirty._t);
  libreListo = false;
  limpiarMapa();
  op = nuevaOp();
  let d = await DB.get(libreKey());
  const viejo = ME && lsGet('gis_libre_' + ME.usuario);   // migración desde la v2
  if (!d && viejo) {
    try {
      d = JSON.parse(viejo);
      for (const c of d.capas || []) { if (c.fc) await DB.set('capa:' + c.id, c.fc); delete c.fc; }
      await DB.set(libreKey(), d); lsDel('gis_libre_' + ME.usuario);
    } catch (e) { d = null; }
  }
  if (tk !== aperturaN) return;   // se eligió otro mapa mientras se cargaba
  if (d) {
    ['nombre', 'tipo', 'fecha', 'notas', 'permiso', 'base'].forEach(k => { if (d[k] !== undefined && d[k] !== null) op[k] = d[k]; });
    op.capas = (d.capas || []).map(c => Object.assign({}, c));
    addFeatures((d.features && d.features.features) || [], drawn, 'main');
  }
  libreListo = true;
  reiniciarDeshacer();
  lsSet('gis_ultima', '');
  writeForm(); isDirty = false; $('dirty').hidden = true;
  applyPermissions(); renderList(); loadCapas();
  const v = vistas.libre; if (v) map.setView(v.c, v.z, { animate: false });
  if (outbox.length) doSync();   // lo que quedara sin publicar de la operación que se acaba de dejar
}
async function irAlLibre() {   // desde otro mapa: primero se pone a salvo lo que hubiera sin publicar
  const tk = ++aperturaN; abriendo = null;
  await dejarActual();
  if (tk === aperturaN) await irALibre();
}
function nueva() {
  porEntrar = '';
  irAlLibre().then(() => toast('Mapa libre'));
}
window.irLibre = () => { nueva(); if (window.innerWidth < 700) $('panel').hidden = true; };
function crearNuevaOperacion() {
  if (!esAdmin()) { toast('Solo un administrador puede crear operaciones'); return; }
  const go = async () => {
    const tk = ++aperturaN; abriendo = null;
    await dejarActual();
    if (tk !== aperturaN) return;
    limpiarMapa(); libreListo = false;
    op = nuevaOp(); op._nueva = true; op._nid = Date.now(); lsSet('gis_ultima', 'nueva');   // borrador de operación nueva: NO toca el mapa libre
    reiniciarDeshacer();
    isDirty = false; $('dirty').hidden = true;
    writeForm(); applyPermissions(); renderList(); loadCapas();
    if (outbox.length) doSync();
    openPanel('tOp'); setTimeout(() => $('opNombre').focus(), 60);
    toast('Operación nueva: ponle nombre, dibuja o importa, y pulsa «Guardar como operación»', 6000);
  };
  (async () => {
    if (op._nueva) await guardarNueva();
    if (!(await DB.get(nuevaKey()))) { go(); return; }
    modal(`<h3>Ya tienes una operación nueva sin publicar</h3><p class="muted">Está guardada en este móvil. ¿Sigues con ella o empiezas otra?</p>
      <button class="btn" id="nSeguir">Seguir con ella</button><button class="btn del" id="nOtra">Borrarla y empezar otra</button><button class="btn sec" onclick="closeModal()">Cancelar</button>`);
    $('nSeguir').onclick = () => { closeModal(); if (!op._nueva) abrirNueva(); };
    $('nOtra').onclick = async () => { closeModal(); clearTimeout(setDirty._t); if (op._nueva) { op._nueva = false; libreListo = false; isDirty = false; } await DB.del(nuevaKey()); go(); };
  })();
}
window.nuevaOperacion = () => { crearNuevaOperacion(); if (window.innerWidth < 700) $('panel').hidden = false; };
function vaciarLibre() {
  confirmBox('¿Borrar todo lo dibujado y las capas del mapa libre?', 'Vaciar', () => {
    libreListo = false; clearTimeout(setDirty._t);
    DB.del(libreKey()).then(() => { irALibre(); toast('Mapa libre vacío'); });
  });
}
window.borrarOp = (id, nombre) => {
  confirmBox(`¿Mandar «${nombre}» a la papelera de Drive?`, 'Mandar a la papelera', () => {
    api('eliminarOperacion', id).then(() => { toast('Enviada a la papelera'); quitarAbierta(id); if (op.id === id) { descartarCambios(); irALibre(); } if (ACTIVA === id) ACTIVA = ''; listarOps(); cargarBase(); refreshTitle(); })
      .catch(err => toast('Error: ' + err.message, 5000));
  });
};
function listarOps() {
  let libre = (esAdmin() ? `<div class="btns"><button class="btn" onclick="nuevaOperacion()">${icono('plus')}Nueva operación</button></div>` : '')
    + `<div class="grupo"><div class="row"><div class="t ci" onclick="irLibre()"><div><span class="ri">${icono('map')}</span>Mapa libre${!op.id && !op._nueva ? '<span class="tag g">abierto</span>' : ''}</div><small>Trabajo interno, sin operación · solo en este dispositivo</small></div></div>`;
  api('listarOperaciones').then(list => { DB.set('oplist', list); return list; }).catch(async err => {
    if (!err.offline) throw err;
    const list = ((await DB.get('oplist')) || []);
    const res = [];
    for (const o of list) if (await DB.get('op:' + o.id)) res.push(o);
    res._offline = true;
    return res;
  }).then(async list => {
    const nueva = esAdmin() && (op._nueva ? op : await DB.get(nuevaKey()));
    if (nueva) libre += `<div class="row"><div class="t ci" onclick="${op._nueva ? '' : 'abrirNueva()'}"><div><span class="ri">${icono('edit')}</span>${esc(nueva.nombre || 'Operación nueva')}${op._nueva ? '<span class="tag g">en pantalla</span>' : ''}</div><small>Nueva, sin publicar · guardada en este móvil</small></div><button class="btn sec sm roj" title="Borrarla" onclick="borrarNueva()">${icono('trash')}</button></div>`;
    libre += '</div>' + (await htmlRescates()) + '<h4>Operaciones</h4>';
    if (list._offline) libre += '<p class="muted">Sin conexión: solo se muestran las operaciones guardadas en este móvil.</p>';
    if (!list.length) { $('opList').innerHTML = libre + '<p class="muted">No hay operaciones guardadas todavía.</p>'; return; }
    $('opList').innerHTML = libre + '<div class="grupo">' + list.map(o => `<div class="row"><div class="t" onclick="abrirOp('${o.id}')"><div>${esc(o.nombre)}${o.id === op.id ? '<span class="tag g">en pantalla</span>' : ''}${o.id === ACTIVA ? '<span class="tag g">activa</span>' : ''}${o.base ? '<span class="tag">permanente</span>' : ''}</div>
      <small>${esc(o.tipo)}${o.fecha ? ' · ' + esc(o.fecha) : ''} · ${o.n} elementos</small></div>
      ${esAdmin() ? `<button class="btn sec sm roj" title="Borrar la operación" onclick="borrarOp('${o.id}', ${esc(JSON.stringify(o.nombre))})">${icono('trash')}</button>` : ''}</div>`).join('') + '</div>';
  }).catch(err => { $('opList').textContent = 'Error: ' + err.message; });
}
let baseSig = '';
function cargarBase() {
  // En modo libre (sin operación) no se muestran los dibujos de ninguna operación: el mapa queda limpio.
  if (!op.id) { baseGroup.clearLayers(); baseSig = ''; return; }
  const id = op.id;
  const pintar = feats => { if (op.id !== id) return;   // si ya se está en otro mapa, no se pinta
    const sig = JSON.stringify([op.nombre, feats]); if (sig === baseSig) return;
    baseSig = sig; baseGroup.clearLayers();
    addFeatures((feats || []).filter(f => (f.properties || {}).origen !== op.nombre), baseGroup, 'base'); };
  // Copia por operación para verla sin conexión (la del servidor depende de la operación abierta)
  const clave = 'base:' + id;
  api('cargarCapaBase', id).then(txt => { const f = JSON.parse(txt); pintar(f); DB.set(clave, f); DB.set('base', f); })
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
  modal(`<h3>Exportar «${esc(f.properties.nombre || nombre)}»</h3>
    <p class="muted">Elige el formato. Se abre el menú de compartir del móvil (WhatsApp, correo, Drive…) o, si el móvil no lo permite, se guarda en Descargas.</p>
    ${punto ? `<button class="btn" onclick="enviarExport('texto')">${icono('pin')}Coordenadas en texto (MGRS, UTM, lat-lon)</button>` : ''}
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
