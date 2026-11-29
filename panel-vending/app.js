// Crystal Ice Cube Polair · panel de ventas y mantenimiento de las máquinas vending.
// Lee Firestore (proyecto de la calculadora). Admin Polair ve todas las máquinas; cada cliente, solo las suyas.
// El panel solo consulta y gestiona registros: el cobro, la cancelación y los pulsos siguen en el sistema de vending.
import * as C from './calculos.js';
import { barras, ranking, proporcion, calor, dispersion, activarTooltips, esc } from './graficos.js';

const DEMO = new URLSearchParams(location.search).has('demo');
const WHATSAPP_BOT = '5493412426568';
const $ = s => document.querySelector(s);
const pesosFmt = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const numFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
const pctFmt = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1 });

const S = {
  rol: null, email: null, uid: null, acceso: null, verDinero: true,
  maquinas: {}, ventas: new Map(), devoluciones: new Map(), tramos: new Map(), accesos: [], temps: {},
  periodo: 'hoy', desdeTxt: '', hastaTxt: '', f: { sede: '', maquina: '', producto: '', medio: '' },
  tab: 'inicio', serieVal: 'ventas', filtroLista: '', paginaLista: 0,
  ultimaAct: null, sinConexion: false, desuscribir: [], detalles: new Map(),
};
let fb = null;  // módulos de Firebase (solo fuera de la demo)
const pesos = n => S.verDinero ? pesosFmt.format(n || 0) : '—';
const ahora = () => Date.now();

// ======================= arranque =======================
activarTooltips(document.body);
document.addEventListener('click', alHacerClick);
if (DEMO) iniciarDemo(); else iniciarFirebase();
setInterval(() => { if (S.rol) render(); }, 30000);   // refresca tiempos relativos y avisos

async function iniciarDemo() {
  const { generarDemo } = await import('./demo.js');
  const d = generarDemo();
  S.rol = 'demo'; S.maquinas = d.maquinas; S.temps = d.temps;
  d.ventas.forEach(v => S.ventas.set(v.id, v));
  d.devoluciones.forEach(v => S.devoluciones.set(v.id, v));
  d.tramos.forEach(v => S.tramos.set(v.id, v));
  S.ultimaAct = ahora();
  $('#demo-banda').hidden = false;
  mostrarPanel();
}

async function iniciarFirebase() {
  const [{ firebaseConfig }, app, auth, fs] = await Promise.all([
    import('../auth/firebase-config.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js'),
  ]);
  const a = app.initializeApp(firebaseConfig);
  let db;
  try { db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
  catch { db = fs.getFirestore(a); }
  fb = { auth: auth.getAuth(a), A: auth, fs, db };
  if (auth.isSignInWithEmailLink(fb.auth, location.href)) {
    let email = localStorage.getItem('panelVendingEmail') || prompt('Confirmá tu email para ingresar');
    try { await auth.signInWithEmailLink(fb.auth, email, location.href); history.replaceState(null, '', location.pathname); }
    catch (e) { mensajeLogin('El link venció o ya se usó. Pedí uno nuevo.'); }
  }
  auth.onAuthStateChanged(fb.auth, u => u ? entrar(u) : mostrarLogin());
}

// ======================= ingreso =======================
function mostrarLogin() {
  pararSuscripciones(); S.rol = null; $('#estado-act').textContent = '';
  $('#login').hidden = false; $('#panel').hidden = true; $('#sin-acceso').hidden = true; $('#btn-salir').hidden = true;
}
function mensajeLogin(t) { $('#login-msg').textContent = t; }
$('#btn-google').addEventListener('click', async () => {
  try { await fb.A.signInWithPopup(fb.auth, new fb.A.GoogleAuthProvider()); }
  catch (e) { if (e.code === 'auth/popup-blocked') await fb.A.signInWithRedirect(fb.auth, new fb.A.GoogleAuthProvider()); else mensajeLogin(errorTxt(e)); }
});
$('#form-link').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('#link-email').value.trim().toLowerCase();
  try {
    await fb.A.sendSignInLinkToEmail(fb.auth, email, { url: location.origin + location.pathname, handleCodeInApp: true });
    localStorage.setItem('panelVendingEmail', email);
    mensajeLogin('Te mandamos un link a ' + email + '. Abrilo desde este mismo dispositivo.');
  } catch (er) { mensajeLogin(errorTxt(er)); }
});
$('#form-pass').addEventListener('submit', async e => {
  e.preventDefault();
  try { await fb.A.signInWithEmailAndPassword(fb.auth, $('#pass-email').value.trim(), $('#pass-clave').value); }
  catch (er) { mensajeLogin(errorTxt(er)); }
});
$('#btn-salir').addEventListener('click', () => fb && fb.A.signOut(fb.auth));
function errorTxt(e) {
  return ({ 'auth/invalid-credential': 'Email o contraseña incorrectos.', 'auth/invalid-email': 'El email no es válido.',
    'auth/too-many-requests': 'Demasiados intentos. Probá en unos minutos.', 'auth/operation-not-allowed': 'Ese método de ingreso todavía no está habilitado.',
    'auth/popup-closed-by-user': 'Se cerró la ventana de Google antes de terminar.' })[e.code] || 'No se pudo ingresar (' + (e.code || e.message) + ').';
}

async function entrar(u) {
  const { doc, getDoc } = fb.fs;
  S.uid = u.uid; S.email = (u.email || '').toLowerCase();
  $('#login').hidden = true; $('#btn-salir').hidden = false; $('#usuario').textContent = S.email;
  try {
    const us = await getDoc(doc(fb.db, 'usuarios', u.uid));
    if (us.exists() && us.data().rol === 'admin') { S.rol = 'admin'; S.verDinero = true; return arrancarDatos(); }
  } catch {}
  try {
    const ac = await getDoc(doc(fb.db, 'vending_accesos', S.email));
    if (ac.exists() && (ac.data().maquinas || []).length) {
      S.acceso = ac.data(); S.rol = ac.data().rol || 'dueno'; S.verDinero = ac.data().ver_dinero !== false;
      return arrancarDatos();
    }
  } catch (e) {
    if (e.code === 'permission-denied') return sinAcceso('Para ver el panel ingresá con Google usando el email que le diste a Polair.');
  }
  sinAcceso('Tu cuenta (' + S.email + ') todavía no tiene máquinas asignadas.');
}
function sinAcceso(t) {
  $('#sin-acceso').hidden = false; $('#sin-acceso-txt').textContent = t; $('#panel').hidden = true;
}

// ======================= datos en vivo =======================
function pararSuscripciones() { S.desuscribir.forEach(f => { try { f(); } catch {} }); S.desuscribir = []; }
function misMaquinas() { return S.rol === 'admin' ? null : (S.acceso?.maquinas || []); }

function arrancarDatos() {
  mostrarPanel();
  suscribirMaquinas();
  if (S.rol === 'admin') suscribirAccesos();
  suscribirPeriodo();
}
function marcarSnapshot(snap) {
  const cache = snap.metadata.fromCache;
  if (!cache) S.ultimaAct = ahora();
  S.sinConexion = cache && !navigator.onLine || (cache && S.ultimaAct == null);
  pedirRender();
}
window.addEventListener('offline', () => { S.sinConexion = true; pedirRender(); });
window.addEventListener('online', () => { S.sinConexion = false; pedirRender(); });

function suscribirMaquinas() {
  const { collection, doc, onSnapshot } = fb.fs;
  const ids = misMaquinas();
  const alError = e => { console.warn('maquinas', e.code); };
  if (!ids) {
    S.desuscribir.push(onSnapshot(collection(fb.db, 'vending_maquinas'), { includeMetadataChanges: true }, snap => {
      S.maquinas = {}; snap.forEach(d => { S.maquinas[d.id] = { id: d.id, ...d.data() }; }); marcarSnapshot(snap); cargarTemperaturas();
    }, alError));
  } else for (const id of ids) {
    S.desuscribir.push(onSnapshot(doc(fb.db, 'vending_maquinas', id), { includeMetadataChanges: true }, d => {
      S.maquinas[id] = d.exists() ? { id, ...d.data() } : { id, nombre: id }; marcarSnapshot(d); cargarTemperaturas();
    }, alError));
  }
}
function suscribirAccesos() {
  const { collection, onSnapshot } = fb.fs;
  S.desuscribir.push(onSnapshot(collection(fb.db, 'vending_accesos'), snap => {
    S.accesos = []; snap.forEach(d => S.accesos.push({ email: d.id, ...d.data() })); pedirRender();
  }, e => console.warn('accesos', e.code)));
}
let subsPeriodo = [];
function rangoCarga() {
  const r = periodoActual();
  return { r, desde: Math.min(r.prevDesde, ahora() - 31 * C.DIA), hasta: r.hasta };
}
function suscribirPeriodo() {
  subsPeriodo.forEach(f => f()); subsPeriodo = [];
  if (DEMO) return;
  const { collection, query, where, onSnapshot } = fb.fs;
  const { desde, hasta } = rangoCarga();
  S.ventas.clear(); S.devoluciones.clear(); S.tramos.clear();
  const ids = misMaquinas();
  const grupos = ids ? ids.map(id => [where('maquina_id', '==', id)]) : [[]];
  const escuchar = (col, campo, a, b, destino) => grupos.forEach(g => {
    const q = query(collection(fb.db, col), ...g, where(campo, '>=', a), ...(b != null ? [where(campo, '<', b)] : []));
    subsPeriodo.push(onSnapshot(q, { includeMetadataChanges: true }, snap => {
      snap.docChanges().forEach(ch => { if (ch.type === 'removed') destino.delete(ch.doc.id); else destino.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() }); });
      marcarSnapshot(snap);
    }, e => { console.warn(col, e.code, e.message); avisar('No se pudo leer ' + col + ' (' + e.code + ').'); }));
  });
  escuchar('vending_ventas', 'fecha_ms', desde, hasta, S.ventas);
  escuchar('vending_devoluciones', 'ms', desde, hasta, S.devoluciones);
  escuchar('vending_conexion', 'desde_ms', desde - 30 * C.DIA, null, S.tramos);
}

// Temperatura máxima diaria de cada sede (Open-Meteo, sin clave) para cruzar con las ventas.
let tempsPedidas = '';
async function cargarTemperaturas() {
  if (DEMO) return;
  const conCoord = Object.values(S.maquinas).filter(m => Number.isFinite(Number(m.lat)) && Number.isFinite(Number(m.lon)) && m.lat !== '' && m.lon !== '');
  const m = conCoord[0]; if (!m) return;
  const clave = m.lat + ',' + m.lon; if (tempsPedidas === clave) return; tempsPedidas = clave;
  const fin = C.claveDia(ahora()), ini = C.claveDia(ahora() - 90 * C.DIA);
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${m.lat}&longitude=${m.lon}&daily=temperature_2m_max&timezone=America%2FArgentina%2FBuenos_Aires&start_date=${ini}&end_date=${fin}`);
    const j = await r.json();
    (j.daily?.time || []).forEach((t, i) => { const d = C.diaDesdeTxt(t); if (d != null && j.daily.temperature_2m_max[i] != null) S.temps[d] = j.daily.temperature_2m_max[i]; });
    pedirRender();
  } catch { /* sin clima: la tarjeta lo indica */ }
}

// ======================= escrituras de admin (con auditoría) =======================
async function auditar(accion, detalle) {
  const { collection, addDoc } = fb.fs;
  await addDoc(collection(fb.db, 'vending_auditoria'), { quien: S.email, uid: S.uid, ms: ahora(), accion, detalle: JSON.stringify(detalle).slice(0, 1500) });
}
async function guardarMaquina(id, datos) {
  const { doc, setDoc } = fb.fs;
  await setDoc(doc(fb.db, 'vending_maquinas', id), { ...datos, editado_por: S.email, editado_ms: ahora() }, { merge: true });
  await auditar('maquina_editada', { id, ...datos });
}
async function guardarAcceso(email, datos) {
  const { doc, setDoc } = fb.fs;
  await setDoc(doc(fb.db, 'vending_accesos', email), { ...datos, editado_por: S.email, editado_ms: ahora() });
  await auditar('acceso_guardado', { email, ...datos });
}
async function borrarAcceso(email) {
  const { doc, deleteDoc } = fb.fs;
  await deleteDoc(doc(fb.db, 'vending_accesos', email));
  await auditar('acceso_quitado', { email });
}

// ======================= estado derivado =======================
function periodoActual() { return C.periodo(S.periodo, ahora(), S.desdeTxt, S.hastaTxt); }
function ventasFiltradas() {
  return [...S.ventas.values()].filter(v => C.pasaFiltros(v, S.f, S.maquinas));
}
function devFiltradas() {
  const vend = new Map([...S.ventas.values()].map(v => [v.venta_id + '|' + v.maquina_id, v]));
  return [...S.devoluciones.values()].filter(d => {
    if (S.f.maquina && d.maquina_id !== S.f.maquina) return false;
    if (S.f.sede && (S.maquinas[d.maquina_id]?.sede || 'Sin sede') !== S.f.sede) return false;
    const v = vend.get(d.venta_id + '|' + d.maquina_id);
    if ((S.f.producto || S.f.medio) && (!v || !C.pasaFiltros(v, { producto: S.f.producto, medio: S.f.medio }, S.maquinas))) return false;
    return true;
  });
}
function maquinasVisibles() {
  return Object.values(S.maquinas).filter(m => (!S.f.maquina || m.id === S.f.maquina) && (!S.f.sede || (m.sede || 'Sin sede') === S.f.sede))
    .sort((a, b) => (a.nombre || a.id).localeCompare(b.nombre || b.id));
}
const nombreMaq = id => S.maquinas[id]?.nombre || id;
function tramosDe(id) { return [...S.tramos.values()].filter(t => t.maquina_id === id); }

// Registro de listas para abrir "el detalle que compone" cada total.
function det(titulo, lista, extra) { const k = 'd' + S.detalles.size; S.detalles.set(k, { titulo, lista, extra }); return k; }

// ======================= render =======================
let renderPendiente = false;
function pedirRender() { if (!renderPendiente) { renderPendiente = true; requestAnimationFrame(() => { renderPendiente = false; render(); }); } }
function mostrarPanel() {
  $('#panel').hidden = false; $('#login').hidden = true;
  $('#tab-accesos').hidden = S.rol !== 'admin';
  render();
}
function avisar(t) { const a = $('#aviso'); a.textContent = t; a.hidden = false; clearTimeout(avisar.t); avisar.t = setTimeout(() => { a.hidden = true; }, 8000); }

function render() {
  if (!S.rol) return;
  S.detalles.clear();
  renderFiltros();
  renderConexion();
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  const cont = $('#contenido');
  const vistas = { inicio: vInicio, ventas: vVentas, horarios: vHorarios, cierres: vCierres, maquinas: vMaquinas, accesos: vAccesos };
  cont.innerHTML = (vistas[S.tab] || vInicio)();
}

function renderConexion() {
  const el = $('#estado-act');
  const t = S.ultimaAct ? 'Actualizado ' + C.horaTxt(S.ultimaAct, true) : 'Conectando…';
  el.textContent = DEMO ? 'Datos de muestra' : t;
  const banda = $('#sin-conexion');
  banda.hidden = DEMO || !S.sinConexion;
  if (S.sinConexion) banda.textContent = 'Sin conexión. Mostrando los datos recibidos hasta ' + (S.ultimaAct ? C.fechaHoraTxt(S.ultimaAct) : '—') + '. Se completa solo al volver la conexión.';
}

function renderFiltros() {
  const r = periodoActual();
  document.querySelectorAll('#periodos button').forEach(b => b.classList.toggle('on', b.dataset.p === S.periodo));
  $('#custom').hidden = S.periodo !== 'custom';
  $('#rango-txt').textContent = C.fechaTxt(r.desde) + (r.hasta - r.desde > C.DIA ? ' al ' + C.fechaTxt(r.hasta - 1) : '') + ' · hora de Argentina';
  const opciones = (sel, items, todos) => {
    const el = $(sel), val = el.value;
    el.innerHTML = `<option value="">${todos}</option>` + items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    el.value = items.some(([v]) => v === val) ? val : '';
  };
  const maqs = Object.values(S.maquinas);
  opciones('#f-sede', [...new Set(maqs.map(m => m.sede || 'Sin sede'))].sort().map(s => [s, s]), 'Todas las sedes');
  opciones('#f-maquina', maqs.map(m => [m.id, m.nombre || m.id]), 'Todas las máquinas');
  const prods = new Map(); for (const v of S.ventas.values()) prods.set(v.producto_id + '|' + v.producto, v.producto + (v.producto_detalle ? ' · ' + v.producto_detalle.toLowerCase() : ''));
  opciones('#f-producto', [...prods].sort((a, b) => a[0].localeCompare(b[0])), 'Todos los productos');
  opciones('#f-medio', Object.entries(C.MEDIOS), 'Todos los medios');
  $('#f-sede').hidden = maqs.length < 2; $('#f-maquina').hidden = maqs.length < 2;
}

// ---------- piezas comunes ----------
function kpi(titulo, valor, actual, anterior, k, nota) {
  const vr = anterior === undefined ? null : C.variacion(actual, anterior);
  return `<button class="kpi" ${k ? `data-det="${k}"` : ''}>
    <span class="kpi-l">${esc(titulo)}</span><span class="kpi-n">${valor}</span>
    ${vr ? `<span class="kpi-d ${vr.dir}">${vr.dir === 'up' ? '▲' : vr.dir === 'down' ? '▼' : '='} ${esc(vr.txt)} <span class="muted">${esc(periodoActual().compTxt)}</span></span>` : ''}
    ${nota ? `<span class="kpi-x muted">${nota}</span>` : ''}</button>`;
}
function chipPago(e) { return `<span class="chip p-${esc(e)}">${esc(C.ESTADO_PAGO[e] || e || 'Sin dato')}</span>`; }
function chipEntrega(e) { return `<span class="chip e-${esc(e)}">${esc(C.ESTADO_ENTREGA[e] || e || 'Sin dato')}</span>`; }
function chipConexion(m) {
  const c = C.estadoConexion(m, ahora());
  return `<span class="chip c-${c.clave}">${c.clave === 'en_linea' ? '●' : c.clave === 'fuera' ? '○' : '–'} ${esc(c.txt)}</span>`;
}
function tablaVentas(lista, { max = 50, conMaquina = Object.keys(S.maquinas).length > 1 } = {}) {
  if (!lista.length) return '<div class="vacio">Sin ventas para mostrar</div>';
  const ord = [...lista].sort((a, b) => b.fecha_ms - a.fecha_ms);
  return `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Hora</th>${conMaquina ? '<th>Máquina</th>' : ''}<th>Producto</th><th class="num">Importe</th><th>Medio</th><th>Pago</th><th>Entrega</th></tr></thead><tbody>
  ${ord.slice(0, max).map(v => {
    const at = C.atencion(v, ahora());
    return `<tr class="fila${at ? ' alerta' : ''}" data-venta="${esc(v.id)}" tabindex="0">
      <td>${C.fechaTxt(v.fecha_ms).slice(0, 5)} ${C.horaTxt(v.fecha_ms)}</td>${conMaquina ? `<td>${esc(nombreMaq(v.maquina_id))}</td>` : ''}
      <td>${esc(v.producto)} <span class="muted">${esc(v.producto_detalle || '')}</span>${v.prueba ? ' <span class="chip prueba">Prueba</span>' : ''}</td>
      <td class="num">${pesos(v.monto)}${v.devuelto ? `<br><span class="muted">− ${pesos(v.devuelto)} devuelto</span>` : ''}</td>
      <td>${esc(C.MEDIOS[v.medio] || 'Sin dato')}</td><td>${chipPago(v.estado_pago)}</td><td>${chipEntrega(v.estado_entrega)}${at ? `<br><span class="txt-alerta">⚠ ${esc(at)}</span>` : ''}</td></tr>`;
  }).join('')}</tbody></table></div>${ord.length > max ? `<div class="muted pie">Mostrando ${max} de ${ord.length}. La exportación incluye todas.</div>` : ''}`;
}
function tarjeta(titulo, cuerpo, { ayuda = '', ancha = false, extra = '' } = {}) {
  return `<section class="card${ancha ? ' ancha' : ''}"><div class="card-h"><h2>${esc(titulo)}</h2>${extra}</div>${ayuda ? `<p class="ayuda">${ayuda}</p>` : ''}${cuerpo}</section>`;
}

// ---------- INICIO ----------
function vInicio() {
  const r = periodoActual(), t0 = ahora();
  const vs = ventasFiltradas(), devs = devFiltradas();
  const a = C.totales(vs, devs, r.desde, r.hasta, t0), b = C.totales(vs, devs, r.prevDesde, r.prevHasta, t0);
  const maqs = maquinasVisibles();
  const disp = dispGlobal(maqs, r.desde, r.hasta), dispPrev = dispGlobal(maqs, r.prevDesde, r.prevHasta);
  const kAt = det('Ventas que requieren revisión', a.listaRevision);
  let h = `<div class="kpis">
    ${kpi('Ventas cobradas', numFmt.format(a.ventas), a.ventas, b.ventas, det('Ventas cobradas', a.lista))}
    ${kpi('Recaudación', pesos(a.bruto), a.bruto, b.bruto, det('Ventas cobradas (recaudación)', a.lista), a.devuelto ? 'Devuelto ' + pesos(a.devuelto) + ' · neto ' + pesos(a.neto) : '')}
    ${kpi('Ticket promedio', pesos(a.ticket), a.ticket, b.ticket, det('Ventas cobradas (ticket)', a.lista))}
    ${kpi('Kilos vendidos', numFmt.format(a.kg) + ' kg', a.kg, b.kg, det('Kilos vendidos según catálogo', a.lista), 'Según catálogo' + (a.kgSinCatalogo ? ` · ${a.kgSinCatalogo} inferidas del nombre` : ''))}
    ${kpi('Bolsas previstas', numFmt.format(a.bolsas), a.bolsas, b.bolsas, det('Ventas en bolsa', a.lista.filter(v => v.bolsas > 0)), 'Una por venta de 2 y 4 kg')}
    ${kpi('Disponibilidad', disp ? pctFmt.format(disp.pct) : 'Sin datos', disp?.pct ?? 0, dispPrev ? dispPrev.pct : undefined, null, disp ? 'Sin conexión ' + C.duracionTxt(disp.fueraMs) : 'Sin datos de conexión')}
    ${kpi('Requieren revisión', numFmt.format(a.revision), a.revision, undefined, kAt, a.revision ? 'Tocá para ver cuáles' : 'Todo en orden')}
  </div>`;
  // estado de cada máquina
  h += `<div class="grid">` + tarjeta('Máquinas', maqs.length ? `<div class="maq-lista">${maqs.map(m => {
    const ult = [...S.ventas.values()].filter(v => v.maquina_id === m.id && C.esComercial(v)).sort((x, y) => y.fecha_ms - x.fecha_ms)[0];
    return `<button class="maq-f" data-ir-maquina="${esc(m.id)}"><b>${esc(m.nombre || m.id)}</b>${chipConexion(m)}<span class="muted">Última venta: ${ult ? C.fechaHoraTxt(ult.fecha_ms) : 'Sin ventas recientes'}</span></button>`;
  }).join('')}</div>` : '<div class="vacio">Todavía no hay máquinas cargadas</div>');
  // alertas
  const alertas = [];
  for (const v of a.listaRevision) alertas.push({ nivel: 'critico', txt: C.atencion(v, t0), sub: nombreMaq(v.maquina_id) + ' · ' + v.producto + ' · ' + pesos(v.monto) + ' · ' + C.fechaHoraTxt(v.fecha_ms), venta: v.id });
  for (const m of maqs) { const c = C.estadoConexion(m, t0); if (c.clave === 'fuera') alertas.push({ nivel: 'serio', txt: (m.nombre || m.id) + ': ' + c.txt, sub: 'Último contacto ' + C.fechaHoraTxt(c.desde) }); }
  const rechazos = C.estadosPago(vs, r.desde, r.hasta);
  if (rechazos.conteo.rechazado >= 3) alertas.push({ nivel: 'aviso', txt: rechazos.conteo.rechazado + ' cobros rechazados en el período', sub: 'Revisá la Point si se repiten seguidos' });
  h += tarjeta('Avisos', alertas.length ? `<ul class="alertas">${alertas.map(x => `<li class="al-${x.nivel}"${x.venta ? ` data-venta="${esc(x.venta)}"` : ''}><span class="al-ico">${x.nivel === 'critico' ? '⚠ Urgente' : x.nivel === 'serio' ? '● Atención' : 'ⓘ Aviso'}</span><div><b>${esc(x.txt)}</b><br><span class="muted">${esc(x.sub)}</span></div></li>`).join('')}</ul>` : '<div class="ok-txt">✓ Sin avisos: los cobros y las entregas están en orden.</div>');
  h += `</div>`;
  const enPeriodo = vs.filter(v => !v.prueba && C.enRango(v.fecha_ms, r.desde, r.hasta));
  h += tarjeta('Ventas en vivo', tablaVentas(enPeriodo, { max: 30 }), { ancha: true, ayuda: 'Se actualiza sola cuando el servidor confirma un pago o una entrega. Tocá una fila para ver la cronología.' });
  return h;
}
function dispGlobal(maqs, a, b) {
  const xs = maqs.map(m => m.tec?.ultimo_contacto_ms != null ? C.disponibilidad(tramosDe(m.id), a, b, ahora(), monitoreoDesde(m)) : null).filter(Boolean);
  if (!xs.length) return null;
  const obs = xs.reduce((s, x) => s + x.observadoMs, 0), fuera = xs.reduce((s, x) => s + x.fueraMs, 0);
  return { pct: obs ? 1 - fuera / obs : 1, fueraMs: fuera };
}
function monitoreoDesde(m) { return m.tec?.monitoreo_desde_ms ?? m.instalada_ms ?? null; }

// ---------- VENTAS ----------
function vVentas() {
  const r = periodoActual(), t0 = ahora();
  const vs = ventasFiltradas();
  const com = vs.filter(v => C.esComercial(v) && C.enRango(v.fecha_ms, r.desde, r.hasta));
  const gran = C.granularidad(r), ser = C.serie(com, r, gran);
  const val = S.serieVal, fmtV = val === 'monto' ? (x => S.verDinero ? pesosFmt.format(x) : '—') : val === 'kg' ? (x => numFmt.format(x) + ' kg') : (x => numFmt.format(x));
  const nomGran = { hora: 'hora', dia: 'día', semana: 'semana' }[gran];
  const sel = `<div class="seg-ctrl">${[['ventas', 'Ventas'], ['monto', 'Recaudación'], ['kg', 'Kilos']].filter(([k]) => k !== 'monto' || S.verDinero).map(([k, t]) => `<button data-serie="${k}" class="${val === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  let h = '<div class="grid">';
  h += tarjeta('Ventas por ' + nomGran, barras(ser.map(c => ({ et: c.et, valor: c[val], tip: c.et + ': ' + c.ventas + ' ventas · ' + pesos(c.monto) + ' · ' + numFmt.format(c.kg) + ' kg', det: det('Ventas ' + c.et, c.lista) })), { fmt: v => val === 'monto' ? (S.verDinero ? '$' + numFmt.format(v / 1000) + 'k' : '') : numFmt.format(v) }), { ancha: true, extra: sel });
  const ep = C.estadosPago(vs, r.desde, r.hasta);
  h += tarjeta('Estado de los cobros', `<div class="estados">${Object.entries(ep.conteo).map(([k, n]) => `<button class="estado-f" data-det="${det('Cobros ' + C.ESTADO_PAGO[k].toLowerCase(), ep.lista.filter(v => v.estado_pago === k))}">${chipPago(k)}<b>${n}</b></button>`).join('')}</div>
    <p class="ayuda">Intentos de cobro: <b>${ep.intentos}</b> · Rechazo: <b>${ep.tasaRechazo == null ? 'Sin dato' : pctFmt.format(ep.tasaRechazo)}</b> · Abandonos (vencidos o cancelados): <b>${ep.abandonos}</b></p>`);
  const medios = C.agrupar(com, v => v.medio, v => C.MEDIOS[v.medio] || 'Sin dato');
  h += tarjeta('Medio de pago', ranking(medios.map(m => ({ nombre: m.nombre, valor: m.ventas, txt: m.ventas + ' · ' + pesos(m.monto), det: det('Pagos con ' + m.nombre, m.lista) }))),
    { ayuda: 'Cuando Mercado Pago no informa el medio real se muestra «Point Smart · medio sin dato».' });
  const prods = C.agrupar(com, v => v.producto_id + '|' + v.producto, v => v.producto + ' ' + (v.producto_detalle || '').toLowerCase());
  h += tarjeta('Ranking de productos', ranking(prods.map(p => ({ nombre: p.nombre, valor: p.ventas, txt: p.ventas + ' u · ' + pesos(p.monto) + ' · ' + numFmt.format(p.kg) + ' kg', det: det('Ventas de ' + p.nombre, p.lista) }))));
  if (Object.keys(S.maquinas).length > 1) {
    const mq = C.agrupar(com, v => v.maquina_id, v => nombreMaq(v.maquina_id));
    h += tarjeta('Ranking de máquinas', ranking(mq.map(p => ({ nombre: p.nombre, valor: S.verDinero ? p.monto : p.ventas, txt: p.ventas + ' ventas · ' + pesos(p.monto), det: det('Ventas de ' + p.nombre, p.lista) }))));
  }
  const bolsa = com.filter(v => v.tipo_venta === 'bolsa'), granel = com.filter(v => v.tipo_venta === 'granel');
  const kgB = bolsa.reduce((s, v) => s + v.kg, 0), kgG = granel.reduce((s, v) => s + v.kg, 0);
  h += tarjeta('En bolsa y a granel', `<p class="sub">Por cantidad de ventas</p>${proporcion([
      { nombre: 'En bolsa', valor: bolsa.length, txt: bolsa.length + ' ventas', clase: 's1', det: det('Ventas en bolsa', bolsa) },
      { nombre: 'A granel', valor: granel.length, txt: granel.length + ' ventas', clase: 's2', det: det('Ventas a granel', granel) }])}
    <p class="sub">Por kilos</p>${proporcion([
      { nombre: 'En bolsa', valor: kgB, txt: numFmt.format(kgB) + ' kg', clase: 's1' },
      { nombre: 'A granel', valor: kgG, txt: numFmt.format(kgG) + ' kg', clase: 's2' }])}`);
  const tm = C.tiempos(com);
  h += tarjeta('Tiempos', `<dl class="dl apilada">
      <dt>Desde que se pide hasta que se cobra</dt><dd>${C.duracionTxt(tm.cobroMed)} <span class="muted">mediana · el 90 % en menos de ${C.duracionTxt(tm.cobroP90)} (${tm.nCobro} ventas)</span></dd>
      <dt>Desde el pago hasta la confirmación de pulsos</dt><dd>${C.duracionTxt(tm.pulsosMed)} <span class="muted">mediana · el 90 % en menos de ${C.duracionTxt(tm.pulsosP90)} (${tm.nPulsos} ventas)</span></dd></dl>`,
    { ayuda: 'Solo ventas con las dos marcas de tiempo. Las importadas del historial viejo no tienen todas.' });
  h += '</div>';
  // lista completa
  const todas = vs.filter(v => !v.prueba && C.enRango(v.fecha_ms, r.desde, r.hasta));
  const filtradas = S.filtroLista === 'atencion' ? todas.filter(v => C.atencion(v, t0)) : S.filtroLista ? todas.filter(v => v.estado_pago === S.filtroLista) : todas;
  const filtroSel = `<select id="filtro-lista"><option value="">Todos los estados</option><option value="atencion"${S.filtroLista === 'atencion' ? ' selected' : ''}>Requieren atención</option>${Object.entries(C.ESTADO_PAGO).map(([k, t]) => `<option value="${k}"${S.filtroLista === k ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  h += tarjeta('Todas las ventas del período', tablaVentas(filtradas, { max: 200 }), { ancha: true, extra: filtroSel + ' <button class="btn" data-exportar="csv">CSV</button> <button class="btn" data-exportar="xlsx">Excel</button>' });
  // pruebas
  const pruebas = vs.filter(v => v.prueba && C.enRango(v.fecha_ms, r.desde, r.hasta));
  const pruebasCobradas = pruebas.filter(v => v.estado_pago === 'aprobado');
  h += tarjeta('Cobros de prueba', `<p class="ayuda">No cuentan en ventas, kilos, bolsas ni stock. ${pruebasCobradas.length ? `Movieron dinero real: <b>${pesos(pruebasCobradas.reduce((s, v) => s + v.monto, 0))}</b> en ${pruebasCobradas.length} cobros, para conciliar aparte.` : ''}</p>` + tablaVentas(pruebas, { max: 50 }), { ancha: true });
  return h;
}

// ---------- HORARIOS ----------
function vHorarios() {
  const r = periodoActual();
  const vs = ventasFiltradas();
  const com = vs.filter(v => C.esComercial(v) && C.enRango(v.fecha_ms, r.desde, r.hasta));
  let h = '<div class="grid">';
  const grid = C.mapaCalor(com);
  h += tarjeta('Mapa de calor: día de la semana y hora', calor(grid, C.DIAS_SEM, { fmtTip: (d, hh, c) => C.DIAS_SEM[d] + ' ' + String(hh).padStart(2, '0') + ' a ' + String(hh + 1).padStart(2, '0') + ' h: ' + c.ventas + ' ventas · ' + pesos(c.monto) }),
    { ancha: true, ayuda: 'Cada cuadro suma las ventas cobradas de esa franja en el período elegido. Más oscuro = más ventas.' });
  for (let d = 0; d < 7; d++) for (let x = 0; x < 24; x++) if (grid[d][x].ventas) S.detalles.set('calor:' + d + ':' + x, { titulo: 'Ventas ' + C.DIAS_SEM[d] + ' ' + x + ' h', lista: grid[d][x].lista });
  const hp = C.horasPico(com), mejor = [...hp].sort((a, b) => b.ventas - a.ventas)[0];
  h += tarjeta('Horas pico', barras(hp.map(x => ({ et: String(x.hora).padStart(2, '0'), valor: x.ventas, tip: String(x.hora).padStart(2, '0') + ' h: ' + x.ventas + ' ventas · ' + pesos(x.monto) })), { ancho: 380, alto: 200, etiquetas: 8 }),
    { ayuda: mejor && mejor.ventas ? `La hora más fuerte es de <b>${mejor.hora} a ${mejor.hora + 1} h</b> con ${mejor.ventas} ventas.` : '' });
  const ds = C.porDiaSemana(com, r), top = [...ds].sort((a, b) => b.promedio - a.promedio)[0];
  h += tarjeta('Promedio por día de la semana', barras(ds.map(x => ({ et: x.nombre, valor: x.promedio, tip: x.nombre + ': ' + numFmt.format(x.promedio) + ' ventas por día (' + x.dias + ' días en el período)' })), { ancho: 380, alto: 200, etiquetas: 7 }),
    { ayuda: top && top.promedio ? `El día más fuerte es el <b>${top.nombre.toLowerCase()}</b>. Elegí «Este mes» o un período largo para que el promedio sea representativo.` : '' });
  // clima
  const porDia = new Map();
  for (const v of com) { const d = C.inicioDia(v.fecha_ms); const x = porDia.get(d) || { y: 0, lista: [] }; x.y++; x.lista.push(v); porDia.set(d, x); }
  const puntos = [];
  for (let d = C.inicioDia(r.desde); d < r.finVisto; d += C.DIA) if (S.temps[d] != null) { const x = porDia.get(d) || { y: 0, lista: [] }; puntos.push({ x: S.temps[d], y: x.y, dia: d, det: x.lista.length ? det('Ventas del ' + C.fechaTxt(d), x.lista) : null }); }
  const sinCoord = !DEMO && !Object.values(S.maquinas).some(m => m.lat != null && m.lat !== '');
  h += tarjeta('Ventas según la temperatura', sinCoord ? '<div class="vacio">Cargá la ubicación (latitud y longitud) de la máquina en «Máquinas» para cruzar las ventas con el clima.</div>'
    : dispersion(puntos, { fmtTip: p => C.fechaTxt(p.dia) + ': ' + p.y + ' ventas con ' + p.x + ' °C' }),
    { ancha: true, ayuda: 'Cada punto es un día del período. La línea muestra la tendencia. Clima de Open-Meteo para la ubicación de la máquina.' });
  // ventas perdidas
  const maqs = maquinasVisibles(), diasHist = 30;
  const hist = vs.filter(v => C.esComercial(v) && C.enRango(v.fecha_ms, ahora() - diasHist * C.DIA, ahora()));
  const filas = maqs.map(m => {
    const tr = C.tramosEn(tramosDe(m.id), r.desde, r.hasta, ahora());
    const pe = C.ventasPerdidas(tr, hist.filter(v => v.maquina_id === m.id), diasHist);
    return { m, tr, pe, fuera: tr.reduce((s, t) => s + t.dur, 0) };
  });
  h += tarjeta('Ventas que se pudieron perder por desconexión', `<table class="tabla"><thead><tr><th>Máquina</th><th class="num">Tiempo sin conexión</th><th class="num">Ventas estimadas</th><th class="num">Importe estimado</th></tr></thead><tbody>
    ${filas.map(f => `<tr><td>${esc(f.m.nombre || f.m.id)}</td><td class="num">${f.m.tec ? C.duracionTxt(f.fuera) : 'Sin datos de conexión'}</td><td class="num">${f.pe ? numFmt.format(f.pe.ventas) : '—'}</td><td class="num">${f.pe ? pesos(f.pe.monto) : '—'}</td></tr>`).join('')}</tbody></table>`,
    { ancha: true, ayuda: 'Estimado: ritmo promedio de ventas de los últimos 30 días en esa misma hora, multiplicado por el tiempo sin conexión.' });
  return h + '</div>';
}

// ---------- CIERRES ----------
function vCierres() {
  const r = periodoActual();
  const ci = C.cierre(ventasFiltradas(), devFiltradas(), r.desde, r.hasta);
  const t = ci.total;
  let h = `<div class="kpis">
    ${kpi('Bruto cobrado', pesos(t.bruto), t.bruto, undefined, det('Ventas del cierre', ci.ventas))}
    ${kpi('Devoluciones', pesos(t.devuelto), t.devuelto, undefined, null, ci.devoluciones.length + ' devoluciones registradas el día en que ocurrieron')}
    ${kpi('Neto de devoluciones', pesos(t.neto), t.neto)}
    ${kpi('Comisiones informadas', t.conComision ? pesos(t.comision) : 'Sin dato', 0, undefined, null, t.conComision + ' de ' + t.ventas + ' ventas con comisión informada')}
    ${kpi('Acreditado informado', t.conNeto ? pesos(t.acreditado) : 'Sin dato', 0, undefined, null, t.conNeto + ' de ' + t.ventas + ' ventas con neto informado')}
  </div>`;
  if (ci.faltan.length) h += `<div class="nota">Falta información de liquidación: ${ci.faltan.map(esc).join('. ')}. El bruto, las devoluciones y el neto de devoluciones sí cuadran venta por venta.</div>`;
  h += tarjeta('Cierre por día', `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Día</th><th class="num">Ventas</th><th class="num">Bruto</th><th class="num">Devoluciones</th><th class="num">Neto</th><th class="num">Comisiones</th><th class="num">Acreditado</th></tr></thead><tbody>
    ${ci.filas.map(f => `<tr class="fila" data-det="${det('Ventas del ' + f.dia.split('-').reverse().join('/'), ci.ventas.filter(v => C.claveDia(v.fecha_ms) === f.dia))}"><td>${f.dia.split('-').reverse().join('/')}</td><td class="num">${f.ventas}</td><td class="num">${pesos(f.bruto)}</td><td class="num">${f.devuelto ? '− ' + pesos(f.devuelto) : '—'}</td><td class="num"><b>${pesos(f.neto)}</b></td><td class="num">${f.conComision ? pesos(f.comision) : 'Sin dato'}</td><td class="num">${f.conNeto ? pesos(f.acreditado) : 'Sin dato'}</td></tr>`).join('') || '<tr><td colspan="7" class="vacio">Sin movimientos en el período</td></tr>'}
    </tbody><tfoot><tr><td>Total</td><td class="num">${t.ventas}</td><td class="num">${pesos(t.bruto)}</td><td class="num">${t.devuelto ? '− ' + pesos(t.devuelto) : '—'}</td><td class="num"><b>${pesos(t.neto)}</b></td><td class="num">${t.conComision ? pesos(t.comision) : 'Sin dato'}</td><td class="num">${t.conNeto ? pesos(t.acreditado) : 'Sin dato'}</td></tr></tfoot></table></div>`,
    { ancha: true, extra: '<button class="btn" data-exportar="csv">Exportar CSV</button> <button class="btn" data-exportar="xlsx">Exportar Excel</button>',
      ayuda: 'La venta se registra el día del cobro y la devolución el día en que ocurrió. Tocá un día para ver sus ventas.' });
  const ventasPorId = new Map([...S.ventas.values()].map(v => [v.venta_id + '|' + v.maquina_id, v]));
  h += tarjeta('Devoluciones del período', ci.devoluciones.length ? `<table class="tabla"><thead><tr><th>Fecha de la devolución</th><th>Venta original</th><th class="num">Monto</th><th>Tipo</th></tr></thead><tbody>${ci.devoluciones.sort((a, b) => b.ms - a.ms).map(d => {
    const v = ventasPorId.get(d.venta_id + '|' + d.maquina_id);
    return `<tr class="fila"${v ? ` data-venta="${esc(v.id)}"` : ''}><td>${C.fechaHoraTxt(d.ms)}</td><td>${v ? esc(v.producto) + ' · ' + C.fechaHoraTxt(v.fecha_ms) + ' · ' + pesos(v.monto) : esc(d.venta_id) + ' (fuera del período cargado)'}</td><td class="num">− ${pesos(d.monto)}</td><td>${d.total ? 'Total' : 'Parcial'}</td></tr>`;
  }).join('')}</tbody></table>` : '<div class="vacio">Sin devoluciones en el período</div>', { ancha: true });
  h += tarjeta('Comprobantes fiscales', '<div class="vacio">Todavía no hay una fuente fiscal conectada. Los comprobantes se van a llevar aparte del registro de cobros (tercera entrega).</div>');
  h += tarjeta('Contracargos y conciliación', '<div class="vacio">Mercado Pago todavía no informa contracargos ni liquidaciones a este panel. Cuando se integre la liquidación, las diferencias aparecen acá.</div>');
  return h;
}

// ---------- MÁQUINAS ----------
function vMaquinas() {
  const r = periodoActual(), t0 = ahora();
  const maqs = maquinasVisibles();
  if (!maqs.length) return tarjeta('Máquinas', '<div class="vacio">Todavía no hay máquinas cargadas.</div>' + (S.rol === 'admin' ? '<button class="btn" data-editar-maquina="">Agregar máquina</button>' : ''), { ancha: true });
  let h = S.rol === 'admin' ? '<div class="barra-acc"><button class="btn" data-editar-maquina="">+ Agregar máquina</button></div>' : '';
  h += '<div class="grid">';
  for (const m of maqs) {
    const t = m.tec || {}, c = C.estadoConexion(m, t0);
    const suyas = [...S.ventas.values()].filter(v => v.maquina_id === m.id && !v.prueba).sort((a, b) => b.fecha_ms - a.fecha_ms);
    const ultCobrada = suyas.find(C.esComercial), ultEntrega = suyas.find(v => ['pulsos_confirmados', 'falla'].includes(v.estado_entrega));
    const disp = t.ultimo_contacto_ms != null ? C.disponibilidad(tramosDe(m.id), r.desde, r.hasta, t0, monitoreoDesde(m)) : null;
    const tr = C.tramosEn(tramosDe(m.id), r.desde, r.hasta, t0);
    const v30 = suyas.filter(v => C.esComercial(v) && v.fecha_ms >= t0 - 30 * C.DIA);
    const roi = C.retorno(m, v30);
    const ocultarPrecio = DEMO || m.ocultar_precio;
    const fila = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    h += tarjeta(m.nombre || m.id, `${chipConexion(m)}
      <dl class="dl ficha">
        ${fila('Cliente', esc(m.cliente || 'Sin dato'))}${fila('Sede', esc([m.sede, m.direccion, m.ciudad].filter(Boolean).join(' · ') || 'Sin dato'))}
        ${fila('Identificador', esc(m.id))}${fila('ESP32', esc(t.equipo || 'Sin dato'))}${fila('Terminal Point', esc(t.terminal_id || m.terminal_id || 'Sin dato'))}
        ${fila('Último contacto', t.ultimo_contacto_ms ? C.fechaHoraTxt(t.ultimo_contacto_ms, true) : 'Sin datos de conexión')}
        ${fila('Última venta cobrada', ultCobrada ? C.fechaHoraTxt(ultCobrada.fecha_ms) + ' · ' + esc(ultCobrada.producto) + ' · ' + pesos(ultCobrada.monto) : 'Sin ventas en los datos cargados')}
        ${fila('Último resultado de entrega', ultEntrega ? chipEntrega(ultEntrega.estado_entrega) + ' ' + C.fechaHoraTxt(ultEntrega.resultado_ms ?? ultEntrega.fecha_ms) : 'Sin dato')}
        ${fila('Disponibilidad del período', disp ? `<b>${pctFmt.format(disp.pct)}</b> <span class="muted">sin conexión ${C.duracionTxt(disp.fueraMs)}</span>` : 'Sin datos de conexión')}
        ${fila('Firmware, reinicios, Wi-Fi, temperatura', '<span class="muted">Sin dato: el equipo todavía no los informa</span>')}
        ${fila('Instalada', m.instalada_ms ? C.fechaTxt(m.instalada_ms) : 'Sin dato')}
      </dl>
      ${roi ? `<div class="roi"><b>Retorno de la inversión</b><br>Al ritmo de los últimos 30 días (${pesos(roi.mensual)} por mes)${ocultarPrecio ? '' : ', sobre ' + pesos(roi.precioArs)}, la máquina se paga en <b>${roi.meses == null ? 'Sin dato' : numFmt.format(roi.meses) + ' meses'}</b>. <span class="muted">Estimado sobre lo cobrado, sin descontar hielo, bolsas ni mantenimiento.</span></div>` : ''}
      <h3>Desconexiones del período</h3>
      ${tr.length ? `<table class="tabla"><thead><tr><th>Desde</th><th>Hasta</th><th class="num">Duración</th></tr></thead><tbody>${tr.slice(0, 15).map(x => `<tr><td>${C.fechaHoraTxt(x.desde_ms)}</td><td>${x.hasta_ms ? C.fechaHoraTxt(x.hasta_ms) : '<b>Sigue sin conexión</b>'}</td><td class="num">${C.duracionTxt(x.dur)}${x.nota ? `<br><span class="muted">${esc(x.nota)}</span>` : ''}</td></tr>`).join('')}</tbody></table>`
        : `<div class="ok-txt">${t.ultimo_contacto_ms ? '✓ Sin desconexiones en el período' : 'Sin datos de conexión'}</div>`}
      <h3>Catálogo vigente</h3>
      ${(t.productos || []).length ? `<table class="tabla"><thead><tr><th>Producto</th><th class="num">Precio</th><th class="num">Kg</th><th class="num">Bolsas</th></tr></thead><tbody>${t.productos.map(p => `<tr><td>${esc(p.nombre)} <span class="muted">${esc(p.detalle || '')}</span></td><td class="num">${pesos(p.precio)}</td><td class="num">${p.kg ?? 'Sin dato'}</td><td class="num">${p.bolsas ?? 'Sin dato'}</td></tr>`).join('')}</tbody></table><p class="ayuda">Cada venta guarda el precio, los kilos y las bolsas que correspondían cuando se cobró.</p>` : '<div class="vacio">Sin dato</div>'}
      ${S.rol === 'admin' ? `<button class="btn" data-editar-maquina="${esc(m.id)}">Editar datos de la máquina</button>` : ''}`);
  }
  return h + '</div>';
}

// ---------- ACCESOS (admin) ----------
function vAccesos() {
  if (S.rol !== 'admin') return '';
  const maqs = Object.values(S.maquinas);
  return tarjeta('Accesos de clientes', `<p class="ayuda">Cargá el email del cliente y elegí sus máquinas. El cliente entra con Google usando ese email (o con link al email si lo habilitás). Solo ve sus máquinas. Cada cambio queda registrado con tu usuario.</p>
    <button class="btn" data-editar-acceso="">+ Dar acceso</button>
    <div class="tabla-scroll"><table class="tabla"><thead><tr><th>Email</th><th>Nombre</th><th>Máquinas</th><th>Rol</th><th>Dinero</th><th>Ingreso</th><th></th></tr></thead><tbody>
    ${S.accesos.map(a => `<tr><td>${esc(a.email)}</td><td>${esc(a.nombre || '')}</td><td>${(a.maquinas || []).map(id => esc(nombreMaq(id))).join(', ')}</td><td>${esc(ROLES[a.rol] || a.rol)}</td><td>${a.ver_dinero === false ? 'Oculto' : 'Visible'}</td><td>${a.permitir_link ? 'Google o link al email' : 'Solo Google'}</td><td><button class="btn" data-editar-acceso="${esc(a.email)}">Editar</button></td></tr>`).join('') || '<tr><td colspan="7" class="vacio">Todavía no diste accesos</td></tr>'}
    </tbody></table></div>`, { ancha: true }) + (maqs.length ? '' : '<div class="nota">Primero cargá una máquina en «Máquinas».</div>');
}
const ROLES = { dueno: 'Dueño', empleado: 'Empleado', tecnico: 'Técnico', lectura: 'Solo lectura' };

// ======================= detalle y formularios =======================
function abrirModal(html) { const d = $('#modal'); $('#modal-cuerpo').innerHTML = html; d.showModal(); }
function detalleLista(titulo, lista) {
  const com = lista.filter(C.esComercial);
  abrirModal(`<h2>${esc(titulo)}</h2><p class="muted">${lista.length} registros · ${com.length} cobradas · ${pesos(com.reduce((s, v) => s + v.monto, 0))} · ${numFmt.format(com.reduce((s, v) => s + (v.kg || 0), 0))} kg</p>${tablaVentas(lista, { max: 300 })}`);
}
function detalleVenta(id) {
  const v = S.ventas.get(id); if (!v) return;
  const nombres = { orden_creada: 'Orden creada en Mercado Pago', en_terminal: 'Cobro visible en la Point', pagado: 'Pago aprobado', asignado: 'Entrega tomada por el ESP32',
    entregado: 'Pulsos confirmados por el ESP32', falla_entrega: 'Falla de entrega informada', rechazado: 'Pago rechazado', cancelado: 'Cobro cancelado', vencido: 'Cobro vencido', revision: 'Pago para revisar' };
  const pasos = [...(v.pasos || [])];
  if (!pasos.length) { if (v.creado_ms) pasos.push({ tipo: 'orden_creada', ms: v.creado_ms }); if (v.pagado_ms) pasos.push({ tipo: 'pagado', ms: v.pagado_ms }); }
  for (const d of v.devoluciones || []) pasos.push({ tipo: 'devolucion', ms: d.ms, txt: 'Devolución de ' + pesos(d.monto) });
  pasos.sort((a, b) => (a.ms ?? 0) - (b.ms ?? 0));
  const at = C.atencion(v, ahora());
  const fila = (k, x) => `<dt>${k}</dt><dd>${x}</dd>`;
  abrirModal(`<h2>${esc(v.producto)} ${esc(v.producto_detalle || '')} · ${pesos(v.monto)}</h2>
    <p>${chipPago(v.estado_pago)} ${chipEntrega(v.estado_entrega)} ${v.prueba ? '<span class="chip prueba">Cobro de prueba</span>' : ''}</p>
    ${at ? `<div class="nota alerta">⚠ ${esc(at)}. El pago entró: revisar la máquina y, si no se entregó, gestionar la devolución desde Mercado Pago.</div>` : ''}
    <h3>Cronología</h3><ol class="crono">${pasos.map(p => `<li><b>${C.fechaHoraTxt(p.ms, true)}</b> ${esc(p.txt || nombres[p.tipo] || p.tipo)}</li>`).join('')}</ol>
    <h3>Datos</h3><dl class="dl">
      ${fila('Máquina', esc(nombreMaq(v.maquina_id)))}${fila('Venta', esc(v.venta_id))}${fila('Orden Mercado Pago', esc(v.order_id || 'Sin dato'))}${fila('Pago', esc(v.pago_id || 'Sin dato'))}
      ${fila('Medio', esc(C.MEDIOS[v.medio] || 'Sin dato') + (v.cuotas ? ' · ' + v.cuotas + ' cuota' + (v.cuotas > 1 ? 's' : '') : ''))}
      ${fila('Precio al momento', pesos(v.precio))}${fila('Kilos previstos', v.kg == null ? 'Sin dato' : numFmt.format(v.kg) + ' kg' + (v.kg_origen !== 'catalogo' ? ' <span class="muted">(inferido del nombre)</span>' : ''))}
      ${fila('Bolsas previstas', v.bolsas == null ? 'Sin dato' : v.bolsas + (v.bolsas_origen !== 'catalogo' ? ' <span class="muted">(inferido)</span>' : ''))}
      ${fila('Devuelto', v.devuelto ? pesos(v.devuelto) : '—')}${fila('Comisión / neto', v.comision != null ? pesos(v.comision) + ' / ' + pesos(v.neto) : 'Sin dato (falta la liquidación)')}
      ${fila('Equipo', esc(v.equipo || 'Sin dato'))}${v.motivo_falla ? fila('Motivo de la falla', esc(v.motivo_falla)) : ''}
      ${fila('Origen del registro', v.origen === 'importado' ? 'Historial importado (algunos pasos sin hora)' : v.origen === 'demo' ? 'Datos de muestra' : 'Servidor de vending')}
      ${(v.sin_dato || []).length ? fila('Campos sin dato', esc(v.sin_dato.join(', ').replace(/_/g, ' '))) : ''}
    </dl>`);
}
function formMaquina(id) {
  const m = S.maquinas[id] || {};
  const campo = (k, t, tipo = 'text', extra = '') => `<label>${t}<input name="${k}" type="${tipo}" value="${esc(m[k] ?? '')}" ${extra}></label>`;
  abrirModal(`<h2>${id ? 'Editar ' + esc(m.nombre || id) : 'Agregar máquina'}</h2>
    <form id="form-maquina" class="form" data-id="${esc(id)}">
      ${id ? '' : campo('id', 'Identificador (el mismo MAQUINA_ID del servidor, ej. POLAIR-01)', 'text', 'required pattern="[A-Za-z0-9_-]{3,40}"')}
      ${campo('nombre', 'Nombre visible', 'text', 'required')}${campo('cliente', 'Cliente')}${campo('sede', 'Sede')}${campo('direccion', 'Dirección')}${campo('ciudad', 'Ciudad')}
      ${campo('lat', 'Latitud (para el clima)', 'number', 'step="any"')}${campo('lon', 'Longitud', 'number', 'step="any"')}
      ${campo('precio_usd', 'Precio de compra (USD, para el retorno)', 'number', 'step="1"')}${campo('tipo_cambio', 'Tipo de cambio ($ por USD)', 'number', 'step="1"')}
      <label>Fecha de instalación<input name="instalada" type="date" value="${m.instalada_ms ? C.claveDia(m.instalada_ms) : ''}"></label>
      <label class="check"><input name="ocultar_precio" type="checkbox" ${m.ocultar_precio ? 'checked' : ''}> No mostrar el precio de compra al cliente</label>
      <div class="acc"><button class="btn primario">Guardar</button></div><p class="form-msg"></p></form>`);
}
function formAcceso(email) {
  const a = S.accesos.find(x => x.email === email) || { maquinas: [], rol: 'dueno', ver_dinero: true };
  abrirModal(`<h2>${email ? 'Acceso de ' + esc(email) : 'Dar acceso'}</h2>
    <form id="form-acceso" class="form" data-email="${esc(email)}">
      <label>Email del cliente<input name="email" type="email" required value="${esc(email)}" ${email ? 'readonly' : ''}></label>
      <label>Nombre<input name="nombre" value="${esc(a.nombre || '')}"></label>
      <fieldset><legend>Máquinas que puede ver</legend>${Object.values(S.maquinas).map(m => `<label class="check"><input type="checkbox" name="maq" value="${esc(m.id)}" ${(a.maquinas || []).includes(m.id) ? 'checked' : ''}> ${esc(m.nombre || m.id)}</label>`).join('') || '<span class="muted">No hay máquinas cargadas</span>'}</fieldset>
      <label>Rol<select name="rol">${Object.entries(ROLES).map(([k, t]) => `<option value="${k}" ${a.rol === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" name="ver_dinero" ${a.ver_dinero !== false ? 'checked' : ''}> Puede ver importes</label>
      <label class="check"><input type="checkbox" name="permitir_link" ${a.permitir_link ? 'checked' : ''}> Permitir ingreso con link al email (para emails que no son de Google)</label>
      <div class="acc"><button class="btn primario">Guardar</button>${email ? ' <button type="button" class="btn peligro" data-quitar-acceso="' + esc(email) + '">Quitar acceso</button>' : ''}</div><p class="form-msg"></p></form>`);
}
document.addEventListener('submit', async e => {
  const f = e.target;
  if (f.id !== 'form-maquina' && f.id !== 'form-acceso') return;
  e.preventDefault();
  const msg = f.querySelector('.form-msg'), fd = new FormData(f);
  try {
    if (DEMO) throw new Error('En la demo no se guardan cambios');
    if (f.id === 'form-maquina') {
      const id = f.dataset.id || String(fd.get('id')).trim();
      const num = k => fd.get(k) === '' ? null : Number(fd.get(k));
      await guardarMaquina(id, { nombre: fd.get('nombre'), cliente: fd.get('cliente'), sede: fd.get('sede'), direccion: fd.get('direccion'), ciudad: fd.get('ciudad'),
        lat: num('lat'), lon: num('lon'), precio_usd: num('precio_usd'), tipo_cambio: num('tipo_cambio'),
        instalada_ms: fd.get('instalada') ? C.diaDesdeTxt(fd.get('instalada')) : null, ocultar_precio: fd.get('ocultar_precio') === 'on' });
    } else {
      const email = String(fd.get('email')).trim().toLowerCase();
      const maquinas = fd.getAll('maq');
      if (!maquinas.length) throw new Error('Elegí al menos una máquina');
      await guardarAcceso(email, { nombre: fd.get('nombre') || '', maquinas, rol: fd.get('rol'), ver_dinero: fd.get('ver_dinero') === 'on', permitir_link: fd.get('permitir_link') === 'on' });
    }
    $('#modal').close(); avisar('Guardado. El cambio quedó registrado con tu usuario.');
  } catch (er) { msg.textContent = er.message || String(er); }
});

// ======================= exportar =======================
function filasExport() {
  const r = periodoActual(), vs = ventasFiltradas(), ci = C.cierre(vs, devFiltradas(), r.desde, r.hasta);
  const filtros = [['Período', C.PERIODOS[S.periodo] + ' (' + C.fechaTxt(r.desde) + ' al ' + C.fechaTxt(r.hasta - 1) + ', hora de Argentina)'],
    ['Sede', S.f.sede || 'Todas'], ['Máquina', S.f.maquina ? nombreMaq(S.f.maquina) : 'Todas'], ['Producto', S.f.producto ? S.f.producto.split('|')[1] : 'Todos'],
    ['Medio', S.f.medio ? C.MEDIOS[S.f.medio] : 'Todos'], ['Generado', C.fechaHoraTxt(ahora()) + ' por ' + (S.email || 'demo')]];
  const t = ci.total;
  const resumen = [['Crystal Ice Cube Polair · cierre'], ...filtros, [], ['Concepto', 'Valor'], ['Ventas cobradas', t.ventas], ['Bruto cobrado', t.bruto],
    ['Devoluciones', t.devuelto], ['Neto de devoluciones', t.neto], ['Comisiones informadas', t.conComision ? t.comision : 'Sin dato'],
    ['Acreditado informado', t.conNeto ? t.acreditado : 'Sin dato'], ...ci.faltan.map(x => ['Falta', x])];
  const dias = [['Día', 'Ventas', 'Bruto', 'Devoluciones', 'Neto', 'Comisiones', 'Acreditado'],
    ...ci.filas.map(f => [f.dia, f.ventas, f.bruto, f.devuelto, f.neto, f.conComision ? f.comision : 'Sin dato', f.conNeto ? f.acreditado : 'Sin dato']),
    ['Total', t.ventas, t.bruto, t.devuelto, t.neto, t.conComision ? t.comision : 'Sin dato', t.conNeto ? t.acreditado : 'Sin dato']];
  const det = [['Fecha', 'Hora', 'Máquina', 'Venta', 'Orden MP', 'Pago MP', 'Producto', 'Detalle', 'Precio', 'Importe', 'Devuelto', 'Kg', 'Bolsas', 'Medio', 'Estado pago', 'Estado entrega', 'Comisión', 'Neto MP', 'Prueba', 'Sin dato'],
    ...vs.filter(v => C.enRango(v.fecha_ms, r.desde, r.hasta)).sort((a, b) => a.fecha_ms - b.fecha_ms).map(v => [C.fechaTxt(v.fecha_ms), C.horaTxt(v.fecha_ms, true), nombreMaq(v.maquina_id), v.venta_id, v.order_id || 'Sin dato', v.pago_id || 'Sin dato',
      v.producto, v.producto_detalle || '', v.precio, v.monto, v.devuelto || 0, v.kg ?? 'Sin dato', v.bolsas ?? 'Sin dato', C.MEDIOS[v.medio] || 'Sin dato',
      C.ESTADO_PAGO[v.estado_pago] || v.estado_pago, C.ESTADO_ENTREGA[v.estado_entrega] || v.estado_entrega, v.comision ?? 'Sin dato', v.neto ?? 'Sin dato', v.prueba ? 'Sí' : 'No', (v.sin_dato || []).join(' ')])];
  const devs = [['Fecha devolución', 'Máquina', 'Venta', 'Monto', 'Tipo'], ...ci.devoluciones.map(d => [C.fechaHoraTxt(d.ms), nombreMaq(d.maquina_id), d.venta_id, d.monto, d.total ? 'Total' : 'Parcial'])];
  return { Resumen: resumen, 'Cierre por día': dias, Ventas: det, Devoluciones: devs };
}
function descargar(nombre, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
async function exportar(tipo) {
  if (!S.verDinero) return avisar('Tu acceso no incluye importes.');
  const hojas = filasExport(), base = 'cierre-vending-' + C.claveDia(periodoActual().desde);
  if (tipo === 'csv') {
    const celda = x => { const s = x == null ? '' : typeof x === 'number' ? String(x).replace('.', ',') : String(x); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const txt = Object.entries(hojas).map(([n, filas]) => '# ' + n + '\n' + filas.map(f => f.map(celda).join(';')).join('\n')).join('\n\n');
    return descargar(base + '.csv', new Blob(['﻿' + txt], { type: 'text/csv;charset=utf-8' }));
  }
  try {
    const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
    const wb = XLSX.utils.book_new();
    for (const [n, filas] of Object.entries(hojas)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), n.slice(0, 31));
    descargar(base + '.xlsx', new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  } catch { avisar('No se pudo generar el Excel. Probá con CSV.'); }
}

// ======================= eventos de la interfaz =======================
function alHacerClick(e) {
  const t = e.target;
  const b = t.closest('button, [data-venta], [data-det]'); if (!b) return;
  if (b.closest('#modal') && b.matches('[data-cerrar]')) return $('#modal').close();
  if (b.dataset.tab) { S.tab = b.dataset.tab; render(); window.scrollTo({ top: 0 }); return; }
  if (b.dataset.p) { S.periodo = b.dataset.p; if (S.periodo === 'custom' && !S.desdeTxt) { S.desdeTxt = S.hastaTxt = C.claveDia(ahora()); $('#c-desde').value = S.desdeTxt; $('#c-hasta').value = S.hastaTxt; } suscribirPeriodo(); render(); return; }
  if (b.dataset.serie) { S.serieVal = b.dataset.serie; render(); return; }
  if (b.dataset.exportar) return exportar(b.dataset.exportar);
  if (b.dataset.irMaquina) { S.tab = 'maquinas'; S.f.maquina = b.dataset.irMaquina; $('#f-maquina').value = S.f.maquina; render(); return; }
  if (b.dataset.editarMaquina !== undefined) return formMaquina(b.dataset.editarMaquina);
  if (b.dataset.editarAcceso !== undefined) return formAcceso(b.dataset.editarAcceso);
  if (b.dataset.quitarAcceso) { if (confirm('¿Quitar el acceso de ' + b.dataset.quitarAcceso + '? Deja de ver el panel.')) borrarAcceso(b.dataset.quitarAcceso).then(() => { $('#modal').close(); avisar('Acceso quitado'); }).catch(er => avisar(er.message)); return; }
  if (b.dataset.venta) return detalleVenta(b.dataset.venta);
  if (b.dataset.det) { const d = S.detalles.get(b.dataset.det); if (d) detalleLista(d.titulo, d.lista); }
}
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset?.venta) detalleVenta(e.target.dataset.venta); });
document.addEventListener('change', e => {
  const id = e.target.id;
  if (id.startsWith('f-')) { S.f[id.slice(2)] = e.target.value; render(); }
  if (id === 'filtro-lista') { S.filtroLista = e.target.value; render(); }
  if (id === 'c-desde' || id === 'c-hasta') { S.desdeTxt = $('#c-desde').value; S.hastaTxt = $('#c-hasta').value || S.desdeTxt; suscribirPeriodo(); render(); }
});
$('#btn-quiero').href = 'https://wa.me/' + WHATSAPP_BOT + '?text=' + encodeURIComponent('Hola, vi el panel de ventas de la máquina vending de hielo y quiero información de la máquina autoexpendedora');
