// Vending Ice Cube Polair · panel de ventas y mantenimiento de las máquinas vending.
// Lee Firestore (proyecto de la calculadora). Admin Polair ve todas las máquinas; cada persona con acceso, solo las suyas.
// El panel solo consulta y gestiona registros: el cobro, la cancelación y los pulsos siguen en el sistema de vending.
import * as C from './calculos.js';
import { barras, ranking, proporcion, calor, dispersion, activarTooltips, esc } from './graficos.js';

export const VERSION_PANEL = '2.2';
export const FECHA_PANEL = '30/11/2026';
const DEMO = new URLSearchParams(location.search).has('demo');
const WHATSAPP_BOT = '5493412426568';
const $ = s => document.querySelector(s);
const pesosFmt = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const numFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
const pctFmt = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1 });
const ROLES = { dueno: 'Dueño', empleado: 'Empleado', tecnico: 'Técnico', lectura: 'Solo lectura' };
const ROLES_CIERRE = ['dueno', 'empleado', 'tecnico'];

const S = {
  rol: null, email: null, uid: null, acceso: null, verDinero: true,
  maquinas: {}, ventas: new Map(), devoluciones: new Map(), tramos: new Map(), cierres: new Map(), accesos: [], temps: {},
  periodo: 'hoy', desdeTxt: '', hastaTxt: '', f: { sede: '', maquina: '', producto: '', medio: '' },
  elegida: null,            // null = todavía no eligió; '' = todas; id = una máquina
  tab: 'inicio', serieVal: 'ventas', filtroLista: '',
  ultimaAct: null, sinConexion: false, desuscribir: [], detalles: new Map(),
};
let fb = null;  // módulos de Firebase (solo fuera de la demo)
const pesos = n => S.verDinero ? pesosFmt.format(Math.round(n || 0)) : '—';
const ahora = () => Date.now();
const verTxt = v => !v ? '' : (/^\d/.test(String(v)) ? 'v' : '') + v;
const puedeCargarCierre = () => S.rol === 'admin' || S.rol === 'demo' || ROLES_CIERRE.includes(S.rol);

// ======================= arranque =======================
activarTooltips(document.body);
document.addEventListener('click', alHacerClick);
$('#pie-version').textContent = 'Panel v' + VERSION_PANEL + ' · actualizado el ' + FECHA_PANEL;
if (DEMO) iniciarDemo(); else iniciarFirebase();
setInterval(() => { if (S.rol) render(); }, 30000);   // refresca tiempos relativos

async function iniciarDemo() {
  const { generarDemo } = await import('./demo.js');
  const d = generarDemo();
  S.rol = 'demo'; S.maquinas = d.maquinas; S.temps = d.temps;
  d.ventas.forEach(v => S.ventas.set(v.id, v));
  d.devoluciones.forEach(v => S.devoluciones.set(v.id, v));
  d.tramos.forEach(v => S.tramos.set(v.id, v));
  d.cierres.forEach(v => S.cierres.set(v.id, v));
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
    const email = localStorage.getItem('panelVendingEmail') || prompt('Confirmá tu email para ingresar');
    try { await auth.signInWithEmailLink(fb.auth, email, location.href); history.replaceState(null, '', location.pathname); }
    catch { mensajeLogin('El link venció o ya se usó. Pedí uno nuevo.'); }
  }
  auth.onAuthStateChanged(fb.auth, u => u ? entrar(u) : mostrarLogin());
}

// ======================= ingreso =======================
function mostrarLogin() {
  pararSuscripciones(); S.rol = null; $('#estado-act').textContent = '';
  $('#login').hidden = false; $('#panel').hidden = true; $('#selector').hidden = true; $('#sin-acceso').hidden = true;
  $('#btn-salir').hidden = true; $('#btn-cambiar').hidden = true; $('#nombre-maq').textContent = '';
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
function sinAcceso(t) { $('#sin-acceso').hidden = false; $('#sin-acceso-txt').textContent = t; $('#panel').hidden = true; }

// ======================= datos en vivo =======================
function pararSuscripciones() { S.desuscribir.forEach(f => { try { f(); } catch {} }); S.desuscribir = []; subsPeriodo.forEach(f => f()); subsPeriodo = []; }
function misMaquinas() { return S.rol === 'admin' || S.rol === 'demo' ? null : (S.acceso?.maquinas || []); }

function arrancarDatos() {
  const pedida = new URLSearchParams(location.search).get('m') ?? localStorage.getItem('panelVendingMaquina');
  const ids = misMaquinas();
  if (ids && ids.length === 1) S.elegida = ids[0];
  else if (pedida != null && (pedida === '' || !ids || ids.includes(pedida))) S.elegida = pedida;
  suscribirMaquinas();
  if (S.rol === 'admin') suscribirAccesos();
  suscribirPeriodo();
  mostrarPanel();
}
function marcarSnapshot(snap) {
  const cache = snap.metadata.fromCache;
  if (!cache) S.ultimaAct = ahora();
  S.sinConexion = (cache && !navigator.onLine) || (cache && S.ultimaAct == null);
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
  S.ventas.clear(); S.devoluciones.clear(); S.tramos.clear(); S.cierres.clear();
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
  escuchar('vending_cierres', 'ms', desde - 120 * C.DIA, null, S.cierres);   // incluye el cierre anterior para el formulario
}

// Temperatura máxima diaria de la sede (Open-Meteo, sin clave) para cruzar con las ventas.
let tempsPedidas = '';
async function cargarTemperaturas() {
  if (DEMO) return;
  const m = Object.values(S.maquinas).find(x => Number.isFinite(Number(x.lat)) && Number.isFinite(Number(x.lon)) && x.lat !== '' && x.lat != null);
  if (!m) return;
  const clave = m.lat + ',' + m.lon; if (tempsPedidas === clave) return; tempsPedidas = clave;
  const fin = C.claveDia(ahora()), ini = C.claveDia(ahora() - 90 * C.DIA);
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${m.lat}&longitude=${m.lon}&daily=temperature_2m_max&timezone=America%2FArgentina%2FBuenos_Aires&start_date=${ini}&end_date=${fin}`);
    const j = await r.json();
    (j.daily?.time || []).forEach((t, i) => { const d = C.diaDesdeTxt(t); if (d != null && j.daily.temperature_2m_max[i] != null) S.temps[d] = j.daily.temperature_2m_max[i]; });
    pedirRender();
  } catch { /* sin clima: la tarjeta lo indica */ }
}

// ======================= escrituras (con auditoría) =======================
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
async function guardarCierre(datos) {
  const { collection, addDoc } = fb.fs;
  await addDoc(collection(fb.db, 'vending_cierres'), { ...datos, quien: S.email, uid: S.uid, cargado_ms: ahora() });
}

// ======================= estado derivado =======================
function periodoActual() { return C.periodo(S.periodo, ahora(), S.desdeTxt, S.hastaTxt); }
function filtros() { return { ...S.f, maquina: S.elegida || '' }; }
function ventasFiltradas() { const f = filtros(); return [...S.ventas.values()].filter(v => C.pasaFiltros(v, f, S.maquinas)); }
function enSeleccion(maqId) {
  if (S.elegida && maqId !== S.elegida) return false;
  if (!S.elegida && S.f.sede && (S.maquinas[maqId]?.sede || 'Sin sede') !== S.f.sede) return false;
  return true;
}
function devFiltradas() {
  const vend = new Map([...S.ventas.values()].map(v => [v.venta_id + '|' + v.maquina_id, v]));
  return [...S.devoluciones.values()].filter(d => {
    if (!enSeleccion(d.maquina_id)) return false;
    const v = vend.get(d.venta_id + '|' + d.maquina_id);
    if ((S.f.producto || S.f.medio) && (!v || !C.pasaFiltros(v, { producto: S.f.producto, medio: S.f.medio }, S.maquinas))) return false;
    return true;
  });
}
// El efectivo no tiene producto ni medio electrónico: se suma solo sin esos filtros.
function cierresFiltrados() { return S.f.producto || S.f.medio ? [] : [...S.cierres.values()].filter(c => enSeleccion(c.maquina_id)); }
function maquinasVisibles() { return Object.values(S.maquinas).filter(m => enSeleccion(m.id)).sort((a, b) => (a.nombre || a.id).localeCompare(b.nombre || b.id)); }
const nombreMaq = id => S.maquinas[id]?.nombre || id;
function tramosDe(id) { return [...S.tramos.values()].filter(t => t.maquina_id === id); }
function det(titulo, lista) { const k = 'd' + S.detalles.size; S.detalles.set(k, { titulo, lista }); return k; }
function monitoreoDesde(m) { return m.tec?.monitoreo_desde_ms ?? m.instalada_ms ?? null; }

// ======================= render =======================
let renderPendiente = false;
function pedirRender() { if (!renderPendiente) { renderPendiente = true; requestAnimationFrame(() => { renderPendiente = false; render(); }); } }
function mostrarPanel() { $('#login').hidden = true; render(); }
function avisar(t) { const a = $('#aviso'); a.textContent = t; a.hidden = false; clearTimeout(avisar.t); avisar.t = setTimeout(() => { a.hidden = true; }, 8000); }

function render() {
  if (!S.rol) return;
  S.detalles.clear();
  renderConexion();
  const varias = Object.keys(S.maquinas).length > 1 || S.rol === 'admin';
  $('#btn-cambiar').hidden = !varias || S.elegida === null;
  if (S.elegida === null && !(misMaquinas()?.length === 1)) {
    $('#selector').hidden = false; $('#panel').hidden = true; $('#nombre-maq').textContent = '';
    $('#selector').innerHTML = vSelector();
    return;
  }
  $('#selector').hidden = true; $('#panel').hidden = false;
  $('#nombre-maq').textContent = S.elegida ? 'Panel ' + nombreMaq(S.elegida) : 'Panel · todas las máquinas';
  $('#tab-accesos').hidden = S.rol !== 'admin';
  renderFiltros();
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  const vistas = { inicio: vInicio, ventas: vVentas, horarios: vHorarios, cierres: vCierres, maquinas: vMaquinas, accesos: vAccesos };
  $('#contenido').innerHTML = (vistas[S.tab] || vInicio)();
}

function renderConexion() {
  const t = S.ultimaAct ? 'Datos al ' + C.horaTxt(S.ultimaAct, true) : 'Conectando…';
  $('#estado-act').textContent = DEMO ? 'Datos de muestra' : t;
  $('#pie-datos').textContent = DEMO ? 'Datos de muestra' : S.ultimaAct ? 'Última actualización de datos: ' + C.fechaHoraTxt(S.ultimaAct, true) : '';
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
  opciones('#f-sede', [...new Set(maqs.map(m => m.sede || 'Sin sede'))].sort().map(s => [s, s]), 'Todas las ubicaciones');
  const prods = new Map(); for (const v of S.ventas.values()) if (!S.elegida || v.maquina_id === S.elegida) prods.set(v.producto_id + '|' + v.producto, v.producto + (v.producto_detalle ? ' · ' + v.producto_detalle.toLowerCase() : ''));
  opciones('#f-producto', [...prods].sort((a, b) => a[0].localeCompare(b[0])), 'Todos los productos');
  opciones('#f-medio', Object.entries(C.MEDIOS), 'Todos los medios');
  $('#f-sede').hidden = !!S.elegida || maqs.length < 2;
}

// ---------- piezas comunes ----------
function kpi(titulo, valor, actual, anterior, k, nota) {
  const vr = anterior === undefined ? null : C.variacion(actual, anterior);
  return `<button class="kpi" ${k ? `data-det="${k}"` : ''}>
    <span class="kpi-l">${esc(titulo)}</span><span class="kpi-n">${valor}</span>
    ${vr ? `<span class="kpi-d ${vr.dir}">${vr.dir === 'up' ? '▲' : vr.dir === 'down' ? '▼' : '='} ${esc(vr.txt)} <span class="muted">${esc(periodoActual().compTxt)}</span></span>` : ''}
    ${nota ? `<span class="kpi-x muted">${nota}</span>` : ''}</button>`;
}
function chipPago(v) { const p = C.pagoSimple(v); return `<span class="chip pg-${p.clave}">${p.txt}</span>`; }
function chipConexion(m) {
  const c = C.estadoConexion(m, ahora());
  return `<span class="chip c-${c.clave}">${c.clave === 'en_linea' ? '●' : c.clave === 'fuera' ? '○' : '–'} ${esc(c.txt)}</span>`;
}
function textoPulsos(v) { return v.estado_entrega === 'no_corresponde' ? '<span class="muted">—</span>' : `<span class="muted">${esc(C.ESTADO_ENTREGA[v.estado_entrega] || 'Sin dato')}</span>`; }
function tablaVentas(lista, { max = 50, conMaquina = !S.elegida && Object.keys(S.maquinas).length > 1 } = {}) {
  if (!lista.length) return '<div class="vacio">Sin ventas para mostrar</div>';
  const ord = [...lista].sort((a, b) => b.fecha_ms - a.fecha_ms);
  return `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Hora</th>${conMaquina ? '<th>Máquina</th>' : ''}<th>Producto</th><th class="num">Importe</th><th>Medio</th><th>Pago</th><th>Pulsos</th></tr></thead><tbody>
  ${ord.slice(0, max).map(v => {
    const noPago = C.pagoSimple(v).clave === 'no';
    return `<tr class="fila${noPago ? ' tenue' : ''}" data-venta="${esc(v.id)}" tabindex="0">
      <td>${C.fechaTxt(v.fecha_ms).slice(0, 5)} ${C.horaTxt(v.fecha_ms)}</td>${conMaquina ? `<td>${esc(nombreMaq(v.maquina_id))}</td>` : ''}
      <td>${esc(v.producto)} <span class="muted">${esc(v.producto_detalle || '')}</span>${v.prueba ? ' <span class="chip prueba">Prueba</span>' : ''}</td>
      <td class="num">${pesos(v.monto)}${v.devuelto ? `<br><span class="muted">− ${pesos(v.devuelto)} devuelto</span>` : ''}</td>
      <td>${esc(C.MEDIOS[v.medio] || 'Sin dato')}</td><td>${chipPago(v)}</td><td>${textoPulsos(v)}</td></tr>`;
  }).join('')}</tbody></table></div>${ord.length > max ? `<div class="muted pie">Mostrando ${max} de ${ord.length}. La exportación incluye todas.</div>` : ''}`;
}
function tarjeta(titulo, cuerpo, { ayuda = '', ancha = false, extra = '' } = {}) {
  return `<section class="card${ancha ? ' ancha' : ''}"><div class="card-h"><h2>${esc(titulo)}</h2>${extra}</div>${ayuda ? `<p class="ayuda">${ayuda}</p>` : ''}${cuerpo}</section>`;
}

// ---------- ELEGIR MÁQUINA ----------
function vSelector() {
  const t0 = ahora(), hoy = C.periodo('hoy', t0);
  const maqs = Object.values(S.maquinas).sort((a, b) => (a.nombre || a.id).localeCompare(b.nombre || b.id));
  const tarjetaMaq = m => {
    const vs = [...S.ventas.values()].filter(v => v.maquina_id === m.id);
    const tot = C.totales(vs, [], hoy.desde, hoy.hasta, t0);
    return `<div class="sel-item"><button class="sel-maq" data-elegir="${esc(m.id)}">
      <span class="sel-n">Panel ${esc(m.nombre || m.id)}</span>
      <span class="muted">${esc(m.modelo || '')}</span>
      <span>Ubicación: <b>${esc(m.sede || 'Sin cargar')}</b></span><span>Cliente: <b>${esc(m.cliente || 'Sin cargar')}</b></span>
      ${chipConexion(m)}
      <span>Hoy: <b>${pesos(tot.bruto)}</b> en ${tot.ventas} ventas</span>
      ${m.programa ? `<span class="muted">${esc(m.programa)} ${esc(verTxt(m.version) || 's/d')}</span>` : ''}</button>
      ${S.rol === 'admin' ? `<button class="btn btn-renombrar" data-renombrar="${esc(m.id)}">✎ Nombre, ubicación y cliente</button>` : ''}</div>`;
  };
  return `<h2>Elegí la máquina</h2>
    <div class="sel-grid">${maqs.map(tarjetaMaq).join('') || '<div class="vacio">Todavía no hay máquinas cargadas.</div>'}
    ${S.rol === 'admin' || S.rol === 'demo' ? `<button class="sel-maq sel-todas" data-elegir=""><span class="sel-n">Todas juntas</span><span class="muted">Ventas y cierres sumados de todas las máquinas</span></button>` : ''}</div>
    ${S.rol === 'admin' ? `<div class="sel-acc"><button class="btn primario" data-ir-accesos>Accesos: quién puede entrar</button> <span class="muted">Dale acceso a otras personas con su email y elegí qué máquinas ven.</span></div>` : ''}
    ${S.rol === 'admin' ? `<div class="sel-prueba"><h3>Panel de prueba</h3>
      <a class="sel-maq sel-demo" href="./?demo" target="_blank" rel="noopener"><span class="sel-n">Panel de prueba</span>
        <span class="muted">Dos máquinas con datos de muestra, para mostrar a interesados. No mezcla nada con las ventas reales.</span>
        <span class="chip prueba">Datos de muestra</span></a></div>` : ''}`;
}

// ---------- INICIO ----------
function vInicio() {
  const r = periodoActual(), t0 = ahora();
  const vs = ventasFiltradas(), devs = devFiltradas(), cs = cierresFiltrados();
  const a = C.totales(vs, devs, r.desde, r.hasta, t0), b = C.totales(vs, devs, r.prevDesde, r.prevHasta, t0);
  const efA = C.efectivoEn(cs, [...S.ventas.values()], r.desde, r.hasta), efB = C.efectivoEn(cs, [...S.ventas.values()], r.prevDesde, r.prevHasta);
  const factA = a.bruto + efA.total, factB = b.bruto + efB.total;
  const maqs = maquinasVisibles();
  const disp = dispGlobal(maqs, r.desde, r.hasta), dispPrev = dispGlobal(maqs, r.prevDesde, r.prevHasta);
  let h = `<div class="kpis">
    ${kpi('Facturación', pesos(factA), factA, factB, det('Ventas cobradas', a.lista), efA.total ? 'Electrónico ' + pesos(a.bruto) + ' · efectivo ' + pesos(efA.total) : 'Cobros electrónicos' + (cs.length ? '' : ' · sin cierres de efectivo'))}
    ${kpi('Ventas cobradas', numFmt.format(a.ventas), a.ventas, b.ventas, det('Ventas cobradas', a.lista), 'Electrónicas')}
    ${kpi('Ticket promedio', pesos(a.ticket), a.ticket, b.ticket, det('Ventas cobradas (ticket)', a.lista))}
    ${kpi('Kilos vendidos', numFmt.format(a.kg) + ' kg', a.kg, b.kg, det('Kilos vendidos según catálogo', a.lista), 'Según catálogo')}
    ${kpi('Bolsas previstas', numFmt.format(a.bolsas), a.bolsas, b.bolsas, det('Ventas en bolsa', a.lista.filter(v => v.bolsas > 0)), 'Una por venta de 2 y 4 kg')}
    ${kpi('Disponibilidad', disp ? pctFmt.format(disp.pct) : 'Sin datos', disp?.pct ?? 0, dispPrev ? dispPrev.pct : undefined, null, disp ? 'Sin conexión ' + C.duracionTxt(disp.fueraMs) : 'Sin datos de conexión')}
  </div>`;
  const rt = C.ritmo(vs, r, t0);
  const r30 = C.ritmo(vs, { desde: t0 - 30 * C.DIA, hasta: t0 }, t0);
  h += '<div class="grid">' + tarjeta('Cada cuánto factura', `<div class="ritmo">
      <div><span class="ritmo-n">${rt.ultima ? 'hace ' + C.duracionTxt(rt.haceMs) : '—'}</span><span class="muted">${rt.ultima ? 'Última venta: ' + esc(rt.ultima.producto) + ' · ' + pesos(rt.ultima.monto) + ' · ' + C.fechaHoraTxt(rt.ultima.fecha_ms) : 'Sin ventas en el período'}</span></div>
      <div><span class="ritmo-n">${rt.cadaMs ? 'cada ' + C.duracionTxt(rt.cadaMs) : '—'}</span><span class="muted">Una venta en promedio, contando de 7 a 24 h</span></div>
      <div><span class="ritmo-n">${pesos(r30.porDia)}</span><span class="muted">Promedio por día en los últimos 30 días (${numFmt.format(r30.ventasPorDia)} ventas por día)</span></div>
      <div><span class="ritmo-n">${pesos(r30.porDia * 30)}</span><span class="muted">Al mes, a ese ritmo (electrónico)</span></div>
    </div>`, { ayuda: 'Ritmo de las ventas cobradas por Mercado Pago. El efectivo se suma con los cierres de monedero y billetero.' });
  if (maqs.length > 1 || !S.elegida) h += tarjeta('Máquinas', maqs.length ? `<div class="maq-lista">${maqs.map(m => {
    const ult = [...S.ventas.values()].filter(v => v.maquina_id === m.id && C.esComercial(v)).sort((x, y) => y.fecha_ms - x.fecha_ms)[0];
    const tot = C.totales([...S.ventas.values()].filter(v => v.maquina_id === m.id), [], r.desde, r.hasta, t0);
    return `<button class="maq-f" data-elegir="${esc(m.id)}"><b>${esc(m.nombre || m.id)}</b>${chipConexion(m)}<span>${pesos(tot.bruto)} en ${tot.ventas} ventas</span><span class="muted">Última venta: ${ult ? C.fechaHoraTxt(ult.fecha_ms) : 'sin ventas recientes'}</span></button>`;
  }).join('')}</div>` : '<div class="vacio">Todavía no hay máquinas cargadas</div>');
  else { const m = maqs[0]; if (m) h += tarjeta(m.nombre || m.id, `${chipConexion(m)}<dl class="dl">${m.modelo ? `<dt>Cobro</dt><dd>${esc(m.modelo)}</dd>` : ''}<dt>Programa</dt><dd>${esc(m.programa || 'Sin dato')} ${esc(verTxt(m.version))}${m.version_fecha ? ' · ' + esc(m.version_fecha) : ''}</dd><dt>Último contacto</dt><dd>${m.tec?.ultimo_contacto_ms ? C.fechaHoraTxt(m.tec.ultimo_contacto_ms, true) : 'Sin datos de conexión'}</dd></dl>`); }
  h += '</div>';
  const enPeriodo = vs.filter(v => !v.prueba && C.enRango(v.fecha_ms, r.desde, r.hasta));
  h += tarjeta('Ventas en vivo', tablaVentas(enPeriodo, { max: 30 }), { ancha: true, ayuda: 'Se actualiza sola cuando el servidor confirma un pago. Tocá una fila para ver los pasos del pago y de los pulsos.' });
  return h;
}
function dispGlobal(maqs, a, b) {
  const xs = maqs.map(m => m.tec?.ultimo_contacto_ms != null ? C.disponibilidad(tramosDe(m.id), a, b, ahora(), monitoreoDesde(m)) : null).filter(Boolean);
  if (!xs.length) return null;
  const obs = xs.reduce((s, x) => s + x.observadoMs, 0), fuera = xs.reduce((s, x) => s + x.fueraMs, 0);
  return { pct: obs ? 1 - fuera / obs : 1, fueraMs: fuera };
}

// ---------- VENTAS ----------
function vVentas() {
  const r = periodoActual();
  const vs = ventasFiltradas();
  const com = vs.filter(v => C.esComercial(v) && C.enRango(v.fecha_ms, r.desde, r.hasta));
  const gran = C.granularidad(r), ser = C.serie(com, r, gran);
  const val = S.serieVal;
  const nomGran = { hora: 'hora', dia: 'día', semana: 'semana' }[gran];
  const sel = `<div class="seg-ctrl">${[['ventas', 'Ventas'], ['monto', 'Facturación'], ['kg', 'Kilos']].filter(([k]) => k !== 'monto' || S.verDinero).map(([k, t]) => `<button data-serie="${k}" class="${val === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  let h = '<div class="grid">';
  h += tarjeta('Ventas por ' + nomGran, barras(ser.map(c => ({ et: c.et, valor: c[val], tip: c.et + ': ' + c.ventas + ' ventas · ' + pesos(c.monto) + ' · ' + numFmt.format(c.kg) + ' kg', det: det('Ventas ' + c.et, c.lista) })), { fmt: v => val === 'monto' ? (S.verDinero ? '$' + numFmt.format(v / 1000) + 'k' : '') : numFmt.format(v) }), { ancha: true, extra: sel });
  const intentos = vs.filter(v => !v.prueba && C.enRango(v.fecha_ms, r.desde, r.hasta));
  const grupos = { pagado: [], espera: [], no: [] };
  intentos.forEach(v => grupos[C.pagoSimple(v).clave].push(v));
  h += tarjeta('Cobros del período', `<div class="estados">
      <button class="estado-f" data-det="${det('Pagados', grupos.pagado)}"><span class="chip pg-pagado">Pagado</span><b>${grupos.pagado.length}</b></button>
      <button class="estado-f" data-det="${det('Esperando pago', grupos.espera)}"><span class="chip pg-espera">Esperando pago</span><b>${grupos.espera.length}</b></button>
      <button class="estado-f" data-det="${det('No se pagaron', grupos.no)}"><span class="chip pg-no">No se pagó</span><b>${grupos.no.length}</b></button></div>
    <p class="ayuda">«No se pagó» son cobros que la persona canceló, dejó vencer o que la tarjeta rechazó. No entra dinero ni se entrega hielo.</p>`);
  const medios = C.agrupar(com, v => v.medio, v => C.MEDIOS[v.medio] || 'Sin dato');
  h += tarjeta('Medio de pago', ranking(medios.map(m => ({ nombre: m.nombre, valor: m.ventas, txt: m.ventas + ' · ' + pesos(m.monto), det: det('Pagos con ' + m.nombre, m.lista) }))),
    { ayuda: 'En la Vending 1 todo se cobra con el QR de la pantalla. En la Vending 2, si Mercado Pago no informa el medio real se muestra «Point Smart · medio sin dato».' });
  const prods = C.agrupar(com, v => v.producto_id + '|' + v.producto, v => v.producto + ' ' + (v.producto_detalle || '').toLowerCase());
  h += tarjeta('Ranking de productos', ranking(prods.map(p => ({ nombre: p.nombre, valor: p.ventas, txt: p.ventas + ' u · ' + pesos(p.monto) + ' · ' + numFmt.format(p.kg) + ' kg', det: det('Ventas de ' + p.nombre, p.lista) }))));
  if (!S.elegida && Object.keys(S.maquinas).length > 1) {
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
      <dt>Desde el pago hasta que el ESP32 confirma los pulsos</dt><dd>${C.duracionTxt(tm.pulsosMed)} <span class="muted">mediana · el 90 % en menos de ${C.duracionTxt(tm.pulsosP90)} (${tm.nPulsos} ventas)</span></dd></dl>`,
    { ayuda: 'Solo ventas con las dos marcas de tiempo.' });
  h += '</div>';
  const filtradas = S.filtroLista ? intentos.filter(v => C.pagoSimple(v).clave === S.filtroLista) : intentos;
  const filtroSel = `<select id="filtro-lista"><option value="">Todos</option><option value="pagado"${S.filtroLista === 'pagado' ? ' selected' : ''}>Pagados</option><option value="espera"${S.filtroLista === 'espera' ? ' selected' : ''}>Esperando pago</option><option value="no"${S.filtroLista === 'no' ? ' selected' : ''}>No se pagaron</option></select>`;
  h += tarjeta('Todas las ventas del período', tablaVentas(filtradas, { max: 200 }), { ancha: true, extra: filtroSel + ' <button class="btn" data-exportar="csv">CSV</button> <button class="btn" data-exportar="xlsx">Excel</button>' });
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
  const porDia = new Map();
  for (const v of com) { const d = C.inicioDia(v.fecha_ms); const x = porDia.get(d) || { y: 0, lista: [] }; x.y++; x.lista.push(v); porDia.set(d, x); }
  const puntos = [];
  for (let d = C.inicioDia(r.desde); d < r.finVisto; d += C.DIA) if (S.temps[d] != null) { const x = porDia.get(d) || { y: 0, lista: [] }; puntos.push({ x: S.temps[d], y: x.y, dia: d, det: x.lista.length ? det('Ventas del ' + C.fechaTxt(d), x.lista) : null }); }
  const sinCoord = !DEMO && !Object.values(S.maquinas).some(m => m.lat != null && m.lat !== '');
  h += tarjeta('Ventas según la temperatura', sinCoord ? '<div class="vacio">Cargá la ubicación (latitud y longitud) de la máquina en «Máquinas» para cruzar las ventas con el clima.</div>'
    : dispersion(puntos, { fmtTip: p => C.fechaTxt(p.dia) + ': ' + p.y + ' ventas con ' + p.x + ' °C' }),
    { ancha: true, ayuda: 'Cada punto es un día del período. La línea muestra la tendencia. Clima de Open-Meteo para la ubicación de la máquina.' });
  const maqs = maquinasVisibles(), diasHist = 30;
  const hist = vs.filter(v => C.esComercial(v) && C.enRango(v.fecha_ms, ahora() - diasHist * C.DIA, ahora()));
  const filas = maqs.map(m => {
    const tr = C.tramosEn(tramosDe(m.id), r.desde, r.hasta, ahora());
    return { m, pe: C.ventasPerdidas(tr, hist.filter(v => v.maquina_id === m.id), diasHist), fuera: tr.reduce((s, t) => s + t.dur, 0) };
  });
  h += tarjeta('Ventas que se pudieron perder por desconexión', `<table class="tabla"><thead><tr><th>Máquina</th><th class="num">Tiempo sin conexión</th><th class="num">Ventas estimadas</th><th class="num">Importe estimado</th></tr></thead><tbody>
    ${filas.map(f => `<tr><td>${esc(f.m.nombre || f.m.id)}</td><td class="num">${f.m.tec ? C.duracionTxt(f.fuera) : 'Sin datos de conexión'}</td><td class="num">${f.pe && f.m.tec ? numFmt.format(f.pe.ventas) : '—'}</td><td class="num">${f.pe && f.m.tec ? pesos(f.pe.monto) : '—'}</td></tr>`).join('')}</tbody></table>`,
    { ancha: true, ayuda: 'Estimado: ritmo promedio de ventas de los últimos 30 días en esa misma hora, multiplicado por el tiempo sin conexión.' });
  return h + '</div>';
}

// ---------- CIERRES ----------
function vCierres() {
  const r = periodoActual();
  const cs = cierresFiltrados();
  const ci = C.cierre(ventasFiltradas(), devFiltradas(), r.desde, r.hasta, cs);
  const t = ci.total;
  let h = `<div class="kpis">
    ${kpi('Total facturado', pesos(t.total), t.total, undefined, det('Ventas del cierre', ci.ventas), 'Electrónico neto + efectivo')}
    ${kpi('Cobrado electrónico', pesos(t.bruto), t.bruto, undefined, det('Ventas del cierre', ci.ventas), t.ventas + ' ventas')}
    ${kpi('Efectivo (monedero y billetero)', cs.length ? pesos(t.efectivo) : 'Sin cierres', t.efectivo, undefined, null, 'Repartido desde el cierre anterior')}
    ${kpi('Devoluciones', pesos(t.devuelto), t.devuelto, undefined, null, ci.devoluciones.length + ' registradas el día en que ocurrieron')}
    ${kpi('Comisiones informadas', t.conComision ? pesos(t.comision) : 'Sin dato', 0, undefined, null, t.conComision + ' de ' + t.ventas + ' ventas con comisión informada')}
  </div>`;
  if (ci.faltan.length) h += `<div class="nota">Falta información de liquidación: ${ci.faltan.map(esc).join('. ')}. El bruto, las devoluciones y el neto sí cuadran venta por venta.</div>`;
  h += tarjeta('Cierre por día', `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Día</th><th class="num">Ventas</th><th class="num">Electrónico</th><th class="num">Devoluciones</th><th class="num">Efectivo</th><th class="num">Total</th><th class="num">Comisiones</th><th class="num">Acreditado</th></tr></thead><tbody>
    ${ci.filas.map(f => `<tr class="fila" data-det="${det('Ventas del ' + f.dia.split('-').reverse().join('/'), ci.ventas.filter(v => C.claveDia(v.fecha_ms) === f.dia))}"><td>${f.dia.split('-').reverse().join('/')}</td><td class="num">${f.ventas}</td><td class="num">${pesos(f.bruto)}</td><td class="num">${f.devuelto ? '− ' + pesos(f.devuelto) : '—'}</td><td class="num">${f.efectivo ? pesos(f.efectivo) : '—'}</td><td class="num"><b>${pesos(f.total)}</b></td><td class="num">${f.conComision ? pesos(f.comision) : 'Sin dato'}</td><td class="num">${f.conNeto ? pesos(f.acreditado) : 'Sin dato'}</td></tr>`).join('') || '<tr><td colspan="8" class="vacio">Sin movimientos en el período</td></tr>'}
    </tbody><tfoot><tr><td>Total</td><td class="num">${t.ventas}</td><td class="num">${pesos(t.bruto)}</td><td class="num">${t.devuelto ? '− ' + pesos(t.devuelto) : '—'}</td><td class="num">${t.efectivo ? pesos(t.efectivo) : '—'}</td><td class="num"><b>${pesos(t.total)}</b></td><td class="num">${t.conComision ? pesos(t.comision) : 'Sin dato'}</td><td class="num">${t.conNeto ? pesos(t.acreditado) : 'Sin dato'}</td></tr></tfoot></table></div>`,
    { ancha: true, extra: '<button class="btn" data-exportar="csv">Exportar CSV</button> <button class="btn" data-exportar="xlsx">Exportar Excel</button>',
      ayuda: 'La venta electrónica se registra el día del cobro y la devolución el día en que ocurrió. El efectivo de cada cierre se reparte en los días desde el cierre anterior, según las ventas electrónicas de cada día. Tocá un día para ver sus ventas.' });
  // cierres de efectivo
  const lista = [...S.cierres.values()].filter(c => enSeleccion(c.maquina_id)).sort((a, b) => b.ms - a.ms);
  h += tarjeta('Cierres de monedero y billetero', `${puedeCargarCierre() ? '<button class="btn primario" data-nuevo-cierre>+ Registrar cierre</button>' : ''}
    ${lista.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Fecha del cierre</th>${!S.elegida ? '<th>Máquina</th>' : ''}<th>Desde</th><th class="num">Billetes</th><th class="num">Monedas</th><th class="num">Total</th><th>Cargó</th></tr></thead><tbody>
      ${lista.map(c => `<tr><td>${C.fechaHoraTxt(c.ms)}</td>${!S.elegida ? `<td>${esc(nombreMaq(c.maquina_id))}</td>` : ''}<td>${C.fechaHoraTxt(c.desde_ms)}</td><td class="num">${pesos(c.billetes)}</td><td class="num">${pesos(c.monedas)}</td><td class="num"><b>${pesos((c.billetes || 0) + (c.monedas || 0))}</b></td><td>${esc(c.quien || '')}${c.nota ? `<br><span class="muted">${esc(c.nota)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="vacio">Todavía no hay cierres cargados.</div>'}`,
    { ancha: true, ayuda: 'Cuando vaciás la máquina, cargá cuánto había en el billetero y en el monedero. Ese efectivo se suma a la facturación del plazo desde el cierre anterior.' });
  const ventasPorId = new Map([...S.ventas.values()].map(v => [v.venta_id + '|' + v.maquina_id, v]));
  h += tarjeta('Devoluciones del período', ci.devoluciones.length ? `<table class="tabla"><thead><tr><th>Fecha de la devolución</th><th>Venta original</th><th class="num">Monto</th><th>Tipo</th></tr></thead><tbody>${ci.devoluciones.sort((a, b) => b.ms - a.ms).map(d => {
    const v = ventasPorId.get(d.venta_id + '|' + d.maquina_id);
    return `<tr class="fila"${v ? ` data-venta="${esc(v.id)}"` : ''}><td>${C.fechaHoraTxt(d.ms)}</td><td>${v ? esc(v.producto) + ' · ' + C.fechaHoraTxt(v.fecha_ms) + ' · ' + pesos(v.monto) : esc(d.venta_id) + ' (fuera del período cargado)'}</td><td class="num">− ${pesos(d.monto)}</td><td>${d.total ? 'Total' : 'Parcial'}</td></tr>`;
  }).join('')}</tbody></table>` : '<div class="vacio">Sin devoluciones en el período</div>', { ancha: true });
  h += tarjeta('Comprobantes fiscales', '<div class="vacio">Todavía no hay una fuente fiscal conectada. Los comprobantes se van a llevar aparte del registro de cobros.</div>');
  h += tarjeta('Contracargos y conciliación', '<div class="vacio">Mercado Pago todavía no informa contracargos ni liquidaciones a este panel.</div>');
  return h;
}

// ---------- MÁQUINAS ----------
function vMaquinas() {
  const r = periodoActual(), t0 = ahora();
  const maqs = maquinasVisibles();
  if (!maqs.length) return tarjeta('Máquinas', '<div class="vacio">Todavía no hay máquinas cargadas.</div>' + (S.rol === 'admin' ? '<button class="btn" data-editar-maquina="">Agregar máquina</button>' : ''), { ancha: true });
  let h = S.rol === 'admin' && !S.elegida ? '<div class="barra-acc"><button class="btn" data-editar-maquina="">+ Agregar máquina</button></div>' : '';
  h += '<div class="grid">';
  for (const m of maqs) {
    const t = m.tec || {};
    const suyas = [...S.ventas.values()].filter(v => v.maquina_id === m.id && !v.prueba).sort((a, b) => b.fecha_ms - a.fecha_ms);
    const ultCobrada = suyas.find(C.esComercial), ultEntrega = suyas.find(v => ['pulsos_confirmados', 'falla'].includes(v.estado_entrega));
    const disp = t.ultimo_contacto_ms != null ? C.disponibilidad(tramosDe(m.id), r.desde, r.hasta, t0, monitoreoDesde(m)) : null;
    const tr = C.tramosEn(tramosDe(m.id), r.desde, r.hasta, t0);
    const roi = C.retorno(m, suyas.filter(v => C.esComercial(v) && v.fecha_ms >= t0 - 30 * C.DIA));
    const mostrarRoi = roi && roi.meses != null && (DEMO || roi.meses < C.RETORNO_MAX_MESES);
    const fila = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    h += tarjeta(m.nombre || m.id, `${chipConexion(m)}
      <dl class="dl ficha">
        ${fila('Cobro', esc(m.modelo || 'Sin dato'))}
        ${fila('Programa de la máquina', `<b>${esc(m.programa || 'Sin dato')}</b>${m.version ? ' ' + esc(verTxt(m.version)) : ''}${m.version_fecha ? ' <span class="muted">(' + esc(m.version_fecha) + ')</span>' : ''}`)}
        ${m.valor_pulso ? fila('Valor por pulso', pesos(m.valor_pulso)) : ''}
        ${fila('Cliente', esc(m.cliente || 'Sin dato'))}${fila('Ubicación', esc([m.sede, m.direccion, m.ciudad].filter(Boolean).join(' · ') || 'Sin dato'))}
        ${fila('Identificador', esc(m.id))}${fila('ESP32', esc(t.equipo || m.equipo || 'Sin dato'))}${t.terminal_id || m.terminal_id ? fila('Terminal Point', esc(t.terminal_id || m.terminal_id)) : ''}
        ${fila('Último contacto', t.ultimo_contacto_ms ? C.fechaHoraTxt(t.ultimo_contacto_ms, true) : 'Sin datos de conexión')}
        ${fila('Última venta cobrada', ultCobrada ? C.fechaHoraTxt(ultCobrada.fecha_ms) + ' · ' + esc(ultCobrada.producto) + ' · ' + pesos(ultCobrada.monto) : 'Sin ventas en los datos cargados')}
        ${fila('Últimos pulsos', ultEntrega ? esc(C.ESTADO_ENTREGA[ultEntrega.estado_entrega]) + ' · ' + C.fechaHoraTxt(ultEntrega.resultado_ms ?? ultEntrega.fecha_ms) : 'Sin dato')}
        ${fila('Entrega física de hielo', '<span class="muted">Sin medición (la máquina todavía no tiene sensor)</span>')}
        ${fila('Disponibilidad del período', disp ? `<b>${pctFmt.format(disp.pct)}</b> <span class="muted">sin conexión ${C.duracionTxt(disp.fueraMs)}</span>` : 'Sin datos de conexión')}
        ${fila('Instalada', m.instalada_ms ? C.fechaTxt(m.instalada_ms) : 'Sin dato')}
      </dl>
      ${mostrarRoi ? `<div class="roi"><b>Retorno de la inversión</b><br>Al ritmo de los últimos 30 días (${pesos(roi.mensual)} por mes)${DEMO || m.ocultar_precio ? '' : ', sobre ' + pesos(roi.precioArs)}, la máquina se paga en <b>${numFmt.format(roi.meses)} meses</b>. <span class="muted">Estimado sobre lo cobrado, sin descontar hielo, bolsas ni mantenimiento.</span></div>` : ''}
      <h3>Desconexiones del período</h3>
      ${tr.length ? `<table class="tabla"><thead><tr><th>Desde</th><th>Hasta</th><th class="num">Duración</th></tr></thead><tbody>${tr.slice(0, 15).map(x => `<tr><td>${C.fechaHoraTxt(x.desde_ms)}</td><td>${x.hasta_ms ? C.fechaHoraTxt(x.hasta_ms) : 'Sigue sin conexión'}</td><td class="num">${C.duracionTxt(x.dur)}${x.nota ? `<br><span class="muted">${esc(x.nota)}</span>` : ''}</td></tr>`).join('')}</tbody></table>`
        : `<div class="muted">${t.ultimo_contacto_ms ? 'Sin desconexiones en el período' : 'Sin datos de conexión: esta máquina todavía no informa su conexión al panel.'}</div>`}
      <h3>Catálogo vigente</h3>
      ${(t.productos || m.productos || []).length ? `<table class="tabla"><thead><tr><th>Producto</th><th class="num">Precio</th><th class="num">Kg</th><th class="num">Bolsas</th></tr></thead><tbody>${(t.productos || m.productos).map(p => `<tr><td>${esc(p.nombre)} <span class="muted">${esc(p.detalle || '')}</span></td><td class="num">${pesos(p.precio)}</td><td class="num">${p.kg ?? 'Sin dato'}</td><td class="num">${p.bolsas ?? 'Sin dato'}</td></tr>`).join('')}</tbody></table><p class="ayuda">Cada venta guarda el precio, los kilos y las bolsas que correspondían cuando se cobró.</p>` : '<div class="vacio">Sin dato</div>'}
      ${S.rol === 'admin' ? `<div class="acc-maq"><button class="btn primario" data-renombrar="${esc(m.id)}">✎ Nombre, ubicación y cliente</button> <button class="btn" data-editar-maquina="${esc(m.id)}">Todos los datos de la máquina</button></div>` : ''}`);
  }
  return h + '</div>';
}

// ---------- ACCESOS (admin) ----------
function vAccesos() {
  if (S.rol !== 'admin') return '';
  return tarjeta('Accesos: quién puede entrar', `<p class="ayuda">Cargá el email de la persona y elegí qué máquinas ve. Entra con Google usando ese email (o con un link al email si lo habilitás). Cada cambio queda registrado con tu usuario.</p>
    <button class="btn primario" data-editar-acceso="">+ Dar acceso</button>
    <div class="tabla-scroll"><table class="tabla"><thead><tr><th>Email</th><th>Nombre</th><th>Máquinas</th><th>Rol</th><th>Importes</th><th>Ingreso</th><th></th></tr></thead><tbody>
    ${S.accesos.map(a => `<tr><td>${esc(a.email)}</td><td>${esc(a.nombre || '')}</td><td>${(a.maquinas || []).map(id => esc(nombreMaq(id))).join(', ')}</td><td>${esc(ROLES[a.rol] || a.rol)}</td><td>${a.ver_dinero === false ? 'Ocultos' : 'Visibles'}</td><td>${a.permitir_link ? 'Google o link al email' : 'Solo Google'}</td><td><button class="btn" data-editar-acceso="${esc(a.email)}">Editar</button></td></tr>`).join('') || '<tr><td colspan="7" class="vacio">Todavía no diste accesos</td></tr>'}
    </tbody></table></div>
    <p class="ayuda">Roles: <b>Dueño</b>, <b>Empleado</b> y <b>Técnico</b> pueden registrar cierres de monedero y billetero. <b>Solo lectura</b> mira y no carga nada.</p>`, { ancha: true });
}

// ======================= detalle y formularios =======================
function abrirModal(html) { $('#modal-cuerpo').innerHTML = html; $('#modal').showModal(); }
function detalleLista(titulo, lista) {
  const com = lista.filter(C.esComercial);
  abrirModal(`<h2>${esc(titulo)}</h2><p class="muted">${lista.length} registros · ${com.length} pagados · ${pesos(com.reduce((s, v) => s + v.monto, 0))} · ${numFmt.format(com.reduce((s, v) => s + (v.kg || 0), 0))} kg</p>${tablaVentas(lista, { max: 300 })}`);
}
function detalleVenta(id) {
  const v = S.ventas.get(id); if (!v) return;
  const nombres = { orden_creada: 'Orden creada en Mercado Pago', en_terminal: 'Cobro visible en la Point', pagado: 'Pago confirmado', asignado: 'El ESP32 empezó a enviar los pulsos',
    entregado: 'Pulsos confirmados por el ESP32', falla_entrega: 'Tanda de pulsos incompleta', rechazado: 'Pago rechazado', cancelado: 'Cobro cancelado', vencido: 'El cobro venció sin pagarse', revision: 'Pago por confirmar' };
  const pasos = [...(v.pasos || [])];
  if (!pasos.length) { if (v.creado_ms) pasos.push({ tipo: 'orden_creada', ms: v.creado_ms }); if (v.pagado_ms) pasos.push({ tipo: 'pagado', ms: v.pagado_ms }); }
  for (const d of v.devoluciones || []) pasos.push({ tipo: 'devolucion', ms: d.ms, txt: 'Devolución de ' + pesos(d.monto) });
  pasos.sort((a, b) => (a.ms ?? 0) - (b.ms ?? 0));
  const fila = (k, x) => `<dt>${k}</dt><dd>${x}</dd>`;
  abrirModal(`<h2>${esc(v.producto)} ${esc(v.producto_detalle || '')} · ${pesos(v.monto)}</h2>
    <p>${chipPago(v)} ${v.prueba ? '<span class="chip prueba">Cobro de prueba</span>' : ''}</p>
    <h3>Pasos</h3><ol class="crono">${pasos.map(p => `<li><b>${C.fechaHoraTxt(p.ms, true)}</b> ${esc(p.txt || nombres[p.tipo] || p.tipo)}</li>`).join('')}</ol>
    <h3>Registro separado</h3><dl class="dl">
      ${fila('Pago', esc(C.ESTADO_PAGO[v.estado_pago] || 'Sin dato'))}
      ${fila('Pulsos del ESP32', esc(C.ESTADO_ENTREGA[v.estado_entrega] || 'Sin dato') + (v.pulsos_enviados != null ? ' · ' + v.pulsos_enviados + ' pulsos' : ''))}
      ${fila('Entrega física de hielo', esc(C.ENTREGA_FISICA[v.entrega_fisica] || 'Sin medición'))}
    </dl>
    <h3>Datos</h3><dl class="dl">
      ${fila('Máquina', esc(nombreMaq(v.maquina_id)))}${fila('Venta', esc(v.venta_id))}${fila('Orden Mercado Pago', esc(v.order_id || 'Sin dato'))}${fila('Pago Mercado Pago', esc(v.pago_id || 'Sin dato'))}
      ${fila('Medio', esc(C.MEDIOS[v.medio] || 'Sin dato') + (v.cuotas ? ' · ' + v.cuotas + ' cuota' + (v.cuotas > 1 ? 's' : '') : ''))}
      ${fila('Precio al momento', pesos(v.precio))}${fila('Kilos previstos', v.kg == null ? 'Sin dato' : numFmt.format(v.kg) + ' kg' + (v.kg_origen !== 'catalogo' ? ' <span class="muted">(inferido del nombre)</span>' : ''))}
      ${fila('Bolsas previstas', v.bolsas == null ? 'Sin dato' : v.bolsas + (v.bolsas_origen !== 'catalogo' ? ' <span class="muted">(inferido)</span>' : ''))}
      ${fila('Devuelto', v.devuelto ? pesos(v.devuelto) : '—')}${fila('Comisión / neto', v.comision != null ? pesos(v.comision) + ' / ' + pesos(v.neto) : 'Sin dato (falta la liquidación)')}
      ${v.motivo_falla ? fila('Detalle de la tanda', esc(v.motivo_falla)) : ''}
      ${fila('Origen del registro', { importado: 'Historial importado (algunos pasos sin hora)', demo: 'Datos de muestra', firebase_qr: 'Firebase QR (Vending 1)', servidor: 'Servidor Point Smart' }[v.origen] || 'Servidor de vending')}
      ${(v.sin_dato || []).length ? fila('Campos sin dato', esc(v.sin_dato.join(', ').replace(/_/g, ' '))) : ''}
    </dl>`);
}
function formRenombrar(id) {
  const m = S.maquinas[id] || {};
  abrirModal(`<h2>Nombre, ubicación y cliente</h2>
    <form id="form-renombrar" class="form" data-id="${esc(id)}">
      <label>Nombre de la máquina<input name="nombre" required maxlength="60" value="${esc(m.nombre || '')}" placeholder="Ej. Vending 1"></label>
      <label>Ubicación<input name="sede" maxlength="120" value="${esc(m.sede || '')}" placeholder="Ej. Estación de servicio, Ruta 9 km 300, Funes"></label>
      <label>Cliente<input name="cliente" maxlength="120" value="${esc(m.cliente || '')}" placeholder="Ej. Juan Pérez"></label>
      <p class="ayuda" style="grid-column:1/-1">El panel se va a llamar «Panel ${esc(m.nombre || id)}» con el nombre nuevo. El identificador interno (${esc(id)}) no cambia, así que las ventas siguen asociadas.</p>
      <div class="acc"><button class="btn primario">Guardar</button></div><p class="form-msg"></p></form>`);
}
function formMaquina(id) {
  const m = S.maquinas[id] || {};
  const campo = (k, t, tipo = 'text', extra = '') => `<label>${t}<input name="${k}" type="${tipo}" value="${esc(m[k] ?? '')}" ${extra}></label>`;
  abrirModal(`<h2>${id ? 'Editar ' + esc(m.nombre || id) : 'Agregar máquina'}</h2>
    <form id="form-maquina" class="form" data-id="${esc(id)}">
      ${id ? '' : campo('id', 'Identificador (ej. VENDING-3)', 'text', 'required pattern="[A-Za-z0-9_-]{3,40}"')}
      ${campo('nombre', 'Nombre visible (ej. Vending 1)', 'text', 'required')}${campo('modelo', 'Cómo cobra (ej. QR en la pantalla del ESP32)')}
      ${campo('programa', 'Programa de la máquina')}${campo('version', 'Versión del programa')}${campo('version_fecha', 'Fecha de esa versión')}
      ${campo('valor_pulso', 'Valor por pulso ($)', 'number', 'step="1"')}
      ${campo('cliente', 'Cliente')}${campo('sede', 'Ubicación')}${campo('direccion', 'Dirección')}${campo('ciudad', 'Ciudad')}
      ${campo('lat', 'Latitud (para el clima)', 'number', 'step="any"')}${campo('lon', 'Longitud', 'number', 'step="any"')}
      ${campo('precio_usd', 'Precio de compra (USD, para el retorno)', 'number', 'step="1"')}${campo('tipo_cambio', 'Tipo de cambio ($ por USD)', 'number', 'step="1"')}
      <label>Fecha de instalación<input name="instalada" type="date" value="${m.instalada_ms ? C.claveDia(m.instalada_ms) : ''}"></label>
      <label class="check"><input name="ocultar_precio" type="checkbox" ${m.ocultar_precio ? 'checked' : ''}> No mostrar el precio de compra</label>
      <p class="ayuda" style="grid-column:1/-1">El retorno de la inversión solo se muestra si la máquina se paga en menos de un año.</p>
      <div class="acc"><button class="btn primario">Guardar</button></div><p class="form-msg"></p></form>`);
}
function formAcceso(email) {
  const a = S.accesos.find(x => x.email === email) || { maquinas: [], rol: 'dueno', ver_dinero: true };
  abrirModal(`<h2>${email ? 'Acceso de ' + esc(email) : 'Dar acceso'}</h2>
    <form id="form-acceso" class="form" data-email="${esc(email)}">
      <label>Email<input name="email" type="email" required value="${esc(email)}" ${email ? 'readonly' : ''}></label>
      <label>Nombre<input name="nombre" value="${esc(a.nombre || '')}"></label>
      <fieldset><legend>Máquinas que puede ver</legend>${Object.values(S.maquinas).map(m => `<label class="check"><input type="checkbox" name="maq" value="${esc(m.id)}" ${(a.maquinas || []).includes(m.id) ? 'checked' : ''}> ${esc(m.nombre || m.id)}</label>`).join('') || '<span class="muted">No hay máquinas cargadas</span>'}</fieldset>
      <label>Rol<select name="rol">${Object.entries(ROLES).map(([k, t]) => `<option value="${k}" ${a.rol === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" name="ver_dinero" ${a.ver_dinero !== false ? 'checked' : ''}> Puede ver importes</label>
      <label class="check"><input type="checkbox" name="permitir_link" ${a.permitir_link ? 'checked' : ''}> Permitir ingreso con link al email (para emails que no son de Google)</label>
      <div class="acc"><button class="btn primario">Guardar</button>${email ? ' <button type="button" class="btn peligro" data-quitar-acceso="' + esc(email) + '">Quitar acceso</button>' : ''}</div><p class="form-msg"></p></form>`);
}
const aLocal = ms => { const p = C.partesAR(ms), z = n => String(n).padStart(2, '0'); return p.y + '-' + z(p.m) + '-' + z(p.d) + 'T' + z(p.h) + ':' + z(p.mi); };
const deLocal = txt => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(txt || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + 3 * 3600000 : null; };
function ultimoCierre(maqId, antesDe = Infinity) { return [...S.cierres.values()].filter(c => c.maquina_id === maqId && c.ms < antesDe).sort((a, b) => b.ms - a.ms)[0]; }
function formCierre() {
  const ids = (misMaquinas() || Object.keys(S.maquinas)).filter(id => !S.elegida || id === S.elegida);
  const id0 = S.elegida || ids[0], ult = ultimoCierre(id0);
  abrirModal(`<h2>Registrar cierre de monedero y billetero</h2>
    <form id="form-cierre" class="form">
      <label>Máquina<select name="maquina" id="cierre-maq">${ids.map(id => `<option value="${esc(id)}" ${id === id0 ? 'selected' : ''}>${esc(nombreMaq(id))}</option>`).join('')}</select></label>
      <label>Fecha y hora del cierre<input name="ms" type="datetime-local" required value="${aLocal(ahora())}"></label>
      <label>Plazo desde (cierre anterior)<input name="desde" id="cierre-desde" type="datetime-local" required value="${ult ? aLocal(ult.ms) : ''}"></label>
      <label>Billetes (billetero) $<input name="billetes" type="number" min="0" step="10" required inputmode="numeric"></label>
      <label>Monedas (monedero) $<input name="monedas" type="number" min="0" step="1" required inputmode="numeric" value="0"></label>
      <label style="grid-column:1/-1">Nota (opcional)<input name="nota" maxlength="200"></label>
      <p class="ayuda" style="grid-column:1/-1">${ult ? 'El plazo arranca en el cierre anterior (' + C.fechaHoraTxt(ult.ms) + ').' : 'Es el primer cierre de esta máquina: indicá desde cuándo se juntó ese efectivo (el último vaciado).'} El total se suma como ventas en efectivo repartidas en esos días.</p>
      <div class="acc"><button class="btn primario">Guardar cierre</button></div><p class="form-msg"></p></form>`);
}
document.addEventListener('change', e => {
  if (e.target.id === 'cierre-maq') { const u = ultimoCierre(e.target.value); $('#cierre-desde').value = u ? aLocal(u.ms) : ''; }
});
document.addEventListener('submit', async e => {
  const f = e.target;
  if (!['form-maquina', 'form-acceso', 'form-cierre', 'form-renombrar'].includes(f.id)) return;
  e.preventDefault();
  const msg = f.querySelector('.form-msg'), fd = new FormData(f);
  try {
    if (DEMO) throw new Error('En la demo no se guardan cambios');
    if (f.id === 'form-renombrar') {
      const nombre = String(fd.get('nombre') || '').trim();
      if (!nombre) throw new Error('Poné un nombre');
      await guardarMaquina(f.dataset.id, { nombre, sede: String(fd.get('sede') || '').trim(), cliente: String(fd.get('cliente') || '').trim() });
    } else if (f.id === 'form-maquina') {
      const id = f.dataset.id || String(fd.get('id')).trim();
      const num = k => fd.get(k) === '' ? null : Number(fd.get(k));
      await guardarMaquina(id, { nombre: fd.get('nombre'), modelo: fd.get('modelo'), programa: fd.get('programa'), version: fd.get('version'), version_fecha: fd.get('version_fecha'),
        valor_pulso: num('valor_pulso'), cliente: fd.get('cliente'), sede: fd.get('sede'), direccion: fd.get('direccion'), ciudad: fd.get('ciudad'),
        lat: num('lat'), lon: num('lon'), precio_usd: num('precio_usd'), tipo_cambio: num('tipo_cambio'),
        instalada_ms: fd.get('instalada') ? C.diaDesdeTxt(fd.get('instalada')) : null, ocultar_precio: fd.get('ocultar_precio') === 'on' });
    } else if (f.id === 'form-acceso') {
      const email = String(fd.get('email')).trim().toLowerCase();
      const maquinas = fd.getAll('maq');
      if (!maquinas.length) throw new Error('Elegí al menos una máquina');
      await guardarAcceso(email, { nombre: fd.get('nombre') || '', maquinas, rol: fd.get('rol'), ver_dinero: fd.get('ver_dinero') === 'on', permitir_link: fd.get('permitir_link') === 'on' });
    } else {
      const ms = deLocal(fd.get('ms')), desde = deLocal(fd.get('desde'));
      const billetes = Math.round(Number(fd.get('billetes')) || 0), monedas = Math.round(Number(fd.get('monedas')) || 0);
      if (ms == null || desde == null || desde >= ms) throw new Error('El plazo tiene que empezar antes de la fecha del cierre');
      if (ms > ahora() + 5 * 60000) throw new Error('La fecha del cierre no puede ser futura');
      if (billetes + monedas <= 0) throw new Error('Cargá el importe de billetes o de monedas');
      if (!confirm(`Cierre de ${nombreMaq(fd.get('maquina'))}: ${pesosFmt.format(billetes + monedas)} en efectivo, del ${C.fechaHoraTxt(desde)} al ${C.fechaHoraTxt(ms)}. ¿Guardar?`)) return;
      await guardarCierre({ maquina_id: fd.get('maquina'), ms, desde_ms: desde, billetes, monedas, nota: String(fd.get('nota') || '').slice(0, 200) });
    }
    $('#modal').close(); avisar('Guardado. Quedó registrado con tu usuario.');
  } catch (er) { msg.textContent = er.code === 'permission-denied' ? 'Tu acceso no permite guardar esto.' : (er.message || String(er)); }
});

// ======================= exportar =======================
function filasExport() {
  const r = periodoActual(), vs = ventasFiltradas(), ci = C.cierre(vs, devFiltradas(), r.desde, r.hasta, cierresFiltrados());
  const filtros = [['Período', C.PERIODOS[S.periodo] + ' (' + C.fechaTxt(r.desde) + ' al ' + C.fechaTxt(r.hasta - 1) + ', hora de Argentina)'],
    ['Máquina', S.elegida ? nombreMaq(S.elegida) : 'Todas' + (S.f.sede ? ' · sede ' + S.f.sede : '')], ['Producto', S.f.producto ? S.f.producto.split('|')[1] : 'Todos'],
    ['Medio', S.f.medio ? C.MEDIOS[S.f.medio] : 'Todos'], ['Generado', C.fechaHoraTxt(ahora()) + ' por ' + (S.email || 'demo') + ' · panel v' + VERSION_PANEL]];
  const t = ci.total;
  const resumen = [['Vending Ice Cube Polair · cierre'], ...filtros, [], ['Concepto', 'Valor'], ['Ventas electrónicas cobradas', t.ventas], ['Cobrado electrónico', t.bruto],
    ['Devoluciones', t.devuelto], ['Efectivo (cierres de monedero y billetero)', t.efectivo], ['Total facturado', t.total], ['Comisiones informadas', t.conComision ? t.comision : 'Sin dato'],
    ['Acreditado informado', t.conNeto ? t.acreditado : 'Sin dato'], ...ci.faltan.map(x => ['Falta', x])];
  const dias = [['Día', 'Ventas', 'Electrónico', 'Devoluciones', 'Efectivo', 'Total', 'Comisiones', 'Acreditado'],
    ...ci.filas.map(f => [f.dia, f.ventas, f.bruto, f.devuelto, f.efectivo, f.total, f.conComision ? f.comision : 'Sin dato', f.conNeto ? f.acreditado : 'Sin dato']),
    ['Total', t.ventas, t.bruto, t.devuelto, t.efectivo, t.total, t.conComision ? t.comision : 'Sin dato', t.conNeto ? t.acreditado : 'Sin dato']];
  const det = [['Fecha', 'Hora', 'Máquina', 'Venta', 'Orden MP', 'Pago MP', 'Producto', 'Detalle', 'Precio', 'Importe', 'Devuelto', 'Kg', 'Bolsas', 'Medio', 'Pago', 'Pulsos', 'Entrega física', 'Comisión', 'Neto MP', 'Prueba', 'Sin dato'],
    ...vs.filter(v => C.enRango(v.fecha_ms, r.desde, r.hasta)).sort((a, b) => a.fecha_ms - b.fecha_ms).map(v => [C.fechaTxt(v.fecha_ms), C.horaTxt(v.fecha_ms, true), nombreMaq(v.maquina_id), v.venta_id, v.order_id || 'Sin dato', v.pago_id || 'Sin dato',
      v.producto, v.producto_detalle || '', v.precio, v.monto, v.devuelto || 0, v.kg ?? 'Sin dato', v.bolsas ?? 'Sin dato', C.MEDIOS[v.medio] || 'Sin dato',
      C.ESTADO_PAGO[v.estado_pago] || v.estado_pago, C.ESTADO_ENTREGA[v.estado_entrega] || v.estado_entrega, C.ENTREGA_FISICA[v.entrega_fisica] || 'Sin medición', v.comision ?? 'Sin dato', v.neto ?? 'Sin dato', v.prueba ? 'Sí' : 'No', (v.sin_dato || []).join(' ')])];
  const devs = [['Fecha devolución', 'Máquina', 'Venta', 'Monto', 'Tipo'], ...ci.devoluciones.map(d => [C.fechaHoraTxt(d.ms), nombreMaq(d.maquina_id), d.venta_id, d.monto, d.total ? 'Total' : 'Parcial'])];
  const efe = [['Fecha del cierre', 'Máquina', 'Desde', 'Billetes', 'Monedas', 'Total del cierre', 'Parte en el período', 'Cargó'],
    ...ci.efectivo.cierres.map(({ cierre: c, enPeriodo }) => [C.fechaHoraTxt(c.ms), nombreMaq(c.maquina_id), C.fechaHoraTxt(c.desde_ms), c.billetes, c.monedas, (c.billetes || 0) + (c.monedas || 0), enPeriodo, c.quien || ''])];
  return { Resumen: resumen, 'Cierre por día': dias, Ventas: det, Devoluciones: devs, Efectivo: efe };
}
function descargar(nombre, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
async function exportar(tipo) {
  if (!S.verDinero) return avisar('Tu acceso no incluye importes.');
  const hojas = filasExport(), base = 'cierre-' + (S.elegida ? nombreMaq(S.elegida).toLowerCase().replace(/\W+/g, '-') : 'vending') + '-' + C.claveDia(periodoActual().desde);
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
function elegir(id) {
  S.elegida = id; localStorage.setItem('panelVendingMaquina', id);
  const u = new URL(location.href); u.searchParams.set('m', id); history.replaceState(null, '', u);
  S.tab = 'inicio'; render(); window.scrollTo({ top: 0 });
}
function alHacerClick(e) {
  const b = e.target.closest('button, [data-venta], [data-det]'); if (!b) return;
  if (b.closest('#modal') && b.matches('[data-cerrar]')) return $('#modal').close();
  if (b.id === 'btn-cambiar') { S.elegida = null; render(); return; }
  if (b.dataset.elegir !== undefined) return elegir(b.dataset.elegir);
  if (b.dataset.irAccesos !== undefined) { S.elegida = ''; S.tab = 'accesos'; render(); return; }
  if (b.dataset.tab) { S.tab = b.dataset.tab; render(); window.scrollTo({ top: 0 }); return; }
  if (b.dataset.p) { S.periodo = b.dataset.p; if (S.periodo === 'custom' && !S.desdeTxt) { S.desdeTxt = S.hastaTxt = C.claveDia(ahora()); $('#c-desde').value = S.desdeTxt; $('#c-hasta').value = S.hastaTxt; } suscribirPeriodo(); render(); return; }
  if (b.dataset.serie) { S.serieVal = b.dataset.serie; render(); return; }
  if (b.dataset.exportar) return exportar(b.dataset.exportar);
  if (b.dataset.nuevoCierre !== undefined) return formCierre();
  if (b.dataset.renombrar) return formRenombrar(b.dataset.renombrar);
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
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').close(); });
$('#btn-quiero').href = 'https://wa.me/' + WHATSAPP_BOT + '?text=' + encodeURIComponent('Hola, vi el panel de ventas de la máquina vending de hielo y quiero información de la máquina autoexpendedora');
