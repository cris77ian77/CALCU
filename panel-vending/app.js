// Vending Ice Cube Polair · panel de ventas y mantenimiento de las máquinas vending.
// Lee Firestore (proyecto de la calculadora). Admin Polair ve todas las máquinas; cada persona con acceso, solo las suyas.
// El panel solo consulta y gestiona registros: el cobro, la cancelación y los pulsos siguen en el sistema de vending.
import * as C from './calculos.js';
import * as V from './vista.js';
import * as Ui from './ui-estado.js';
import { barras, ranking, proporcion, torta, calor, dispersion, tendencia, nubeFallos, linea, activarTooltips, esc } from './graficos.js';
import { nombreCanal, nombreProducto, tipoCanal } from './nombre-canal.js';
import * as Fa from './facturas.js';
import { ACTUALIZACIONES } from './actualizaciones.js';
import * as Fw from './firmware.js';
import * as Hb from './historia-bolsas.js';
import * as Kf from './clave-fabricante.js';
import { compactar } from './compacto.js';
import * as Hab from './habituales.js';

export const VERSION_PANEL = '3.38.0';
export const FECHA_PANEL = '30/12/2026';
const paramsUrl = new URLSearchParams(location.search);
const DEMO = paramsUrl.has('demo');
const DEMO_SIMPLE = V.demoEsSimple(location.search);
const DEMO_DUENO = paramsUrl.get('demo') === 'dueno';
const WHATSAPP_BOT = '5493412426568';
const $ = s => document.querySelector(s);
const pesosFmt = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const numFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
const usdFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const pctFmt = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1 });
const ROLES = { dueno: 'Dueño', empleado: 'Empleado', tecnico: 'Técnico', lectura: 'Solo lectura' };
const ROLES_CIERRE = ['dueno', 'empleado', 'tecnico'];

const S = {
  rol: null, email: null, uid: null, acceso: null, verDinero: true,
  maquinas: {}, ventas: new Map(), devoluciones: new Map(), tramos: new Map(), cierres: new Map(), accesos: [], temps: {}, tempHora: {}, tempHoraDemo: null,
  eventos: new Map(), comandos: new Map(),   // máquinas de hielo: historial de la máquina y comandos enviados desde el panel
  estados: new Map(),                        // máquinas de hielo: cambios de estado que guarda el servidor (vending_estados)
  bolsas: new Map(),                         // máquinas de hielo: historia del contador de bolsas, un doc por día (vending_bolsas)
  comandosQr: new Map(),                     // órdenes al QR: cambios de precios y pausar/reanudar ventas (solo admin)
  notasMaq: {},                              // notas y contactos internos por máquina (vending_maquinas_notas, solo admin)
  periodo: 'hoy', desdeTxt: '', hastaTxt: '', f: { sede: '', maquina: '', producto: '', medio: '' },
  elegida: null,            // null = todavía no eligió; '' = todas; id = una máquina
  tab: 'inicio', serieVal: 'ventas', filtroLista: '', tipoFalla: '',
  calorVista: localStorage.getItem('panelVendingCalor') === 'dias' ? 'dias' : 'semana',   // Horarios: por día de la semana o día por día
  verTempStock: localStorage.getItem('panelVendingTempStock') !== '0',   // gráfica de stock: temperatura ambiente, arranca visible
  ultimaAct: null, sinConexion: false, desuscribir: [], detalles: new Map(),
  notif: new Map(), notifUsuario: '',   // preferencias de avisos por email (vending_notif); el admin elige de quién
  notifBorr: new Map(),                 // cambios sin guardar de la solapa Notificaciones (el panel se redibuja con cada dato nuevo)
  fw: { catalogo: new Map(), equipos: new Map(), ordenes: new Map(), altas: new Map(), anteriores: new Map() },   // OTA: el catálogo lo ve el admin; la ficha (conexión y versión confirmada) la leen todos los roles
  facturas: new Map(), pedidosMail: new Map(), visitasFactura: new Map(), facturasPrueba: false,   // solapa Facturas: Factura C de las ventas por QR (vista completa); prueba = homologación (solo admin)
};
let fb = null;  // módulos de Firebase (solo fuera de la demo)
const pesos = n => S.verDinero ? pesosFmt.format(Math.round(n || 0)) : '—';
const ahora = () => Date.now();
function esSimple() { return V.esVistaSimple({ rol: S.rol, acceso: S.acceso, demoSimple: DEMO_SIMPLE }); }
function exigirNoSimple(accion) {
  if (V.puedeEscribir(accion, esSimple())) return;
  const err = new Error('Esta vista no permite cambiar la configuración ni los accesos.');
  err.code = 'permission-denied';
  throw err;
}
const puedeCargarCierre = () => !esSimple() && (S.rol === 'admin' || S.rol === 'demo' || ROLES_CIERRE.includes(S.rol));
// Comandos a las máquinas de hielo: admin y técnico, y nunca en la vista simple. Pedir "actualizar ahora" lo puede cualquiera que vea la máquina en la vista completa.
// Catálogo de programas y OTA de las pantallas: admin (y la demo, salvo la del dueño).
const verFirmware = () => !esSimple() && (S.rol === 'admin' || (DEMO && !DEMO_DUENO));
// Programa y versión de la máquina: solo el fabricante (rol admin). esFabricante() es más estrecho
// (el email del dueño) y solo habilita la clave de fabricante y el simulador.
const vePrograma = () => Fw.veProgramaMaquina({ rol: S.rol, simple: esSimple(), demo: DEMO, demoDueno: DEMO_DUENO });
// Clientes habituales: solo administradores de Polair (y la demo completa, con gente inventada). El servicio lo vuelve a verificar en cada pedido.
const veHabituales = () => !esSimple() && (S.rol === 'admin' || (S.rol === 'demo' && !DEMO_DUENO));
const puedeControlar = () => !esSimple() && (S.rol === 'admin' || S.rol === 'demo' || S.rol === 'tecnico');

// ======================= arranque =======================
activarTooltips(document.body);
document.addEventListener('click', alHacerClick);
let habDemo = null;
const habituales = Hab.montarHabituales({
  tarjeta, avisar, descargar, render: () => { if (S.rol) render(); }, puede: veHabituales, visible: () => S.tab === 'habituales' && !document.hidden, periodo: () => periodoActual(), maquina: () => S.elegida || '', filtrado: () => !!(S.f.producto || S.f.medio || S.f.sede), enVentas: () => S.tab === 'ventas',
  abrirModal: html => { if ($('#modal').open) $('#modal').close(); abrirModal(html); }, cerrarModal: () => $('#modal').close(),
  fechaHora: ms => C.fechaHoraTxt(ms), fecha: ms => C.fechaTxt(ms), hora: ms => C.horaTxt(ms, true),
  // En la demo publicada no sale ningún pedido: todo es en memoria. En esta PC, ?demo=1&habituales=local usa el servicio de prueba.
  api: (ruta, cuerpo) => {
    if (!DEMO) return Hab.crearApi({ token: () => fb.auth.currentUser.getIdToken() })(ruta, cuerpo);
    if (location.hostname === 'localhost' && paramsUrl.get('habituales') === 'local') return Hab.crearApi({ base: 'http://localhost:8798', token: async () => 'demo' })(ruta, cuerpo);
    return (habDemo ||= Hab.apiDemo(ahora()))(ruta, cuerpo);
  },
});
habituales.escuchar(document);
$('#pie-version').textContent = 'Panel v' + VERSION_PANEL + ' · actualizado el ' + FECHA_PANEL;
if (DEMO) iniciarDemo(); else iniciarFirebase();
setInterval(() => { if (S.rol) render(); }, 30000);   // refresca tiempos relativos

async function iniciarDemo() {
  const { generarDemo } = await import('./demo.js');
  const d = generarDemo();
  S.rol = 'demo'; S.email = DEMO_DUENO ? V.EMAIL_DUENO : ''; S.maquinas = d.maquinas; S.temps = d.temps; S.tempHoraDemo = d.tempHora || null;
  S.notasMaq = d.notasMaq || {};
  d.ventas.forEach(v => S.ventas.set(v.id, v));
  d.devoluciones.forEach(v => S.devoluciones.set(v.id, v));
  d.tramos.forEach(v => S.tramos.set(v.id, v));
  for (const m of Object.values(d.maquinas).filter(C.esHielo)) {
    const corte = { id: m.id + '_demo_corte_bolsas', maquina_id: m.id, sistema: 'maquina', desde_ms: ahora() - 3.6 * C.DIA, hasta_ms: ahora() - 2.3 * C.DIA };
    S.tramos.set(corte.id, corte);
    Hb.demoBolsas(d.ventas, m.id, ahora() - 75 * C.DIA, ahora(), corte).forEach(x => S.bolsas.set(x.id, x));
  }
  d.cierres.forEach(v => S.cierres.set(v.id, v));
  (d.eventos || []).forEach(v => S.eventos.set(v.id, v));
  (d.estados || []).forEach(v => S.estados.set(v.id, v));
  (d.comandos || []).forEach(v => S.comandos.set(v.id, v));
  Fa.facturasDemo(d.ventas, ahora()).forEach(f => S.facturas.set(f.id, f));
  { const w = Fw.demoFirmware(ahora()); w.catalogo.forEach(x => S.fw.catalogo.set(x.id, x)); w.equipos.forEach(x => S.fw.equipos.set(x.id, x)); w.ordenes.forEach(x => S.fw.ordenes.set(x.id, x)); w.anteriores.forEach(x => S.fw.anteriores.set(x.id, x)); }
  Fa.visitasDemo([...S.facturas.values()]).forEach(v => S.visitasFactura.set(v.id, v));
  { const f = [...S.facturas.values()].at(-1); if (f) S.pedidosMail.set('demo-mail', { id: 'demo-mail', orden: f.order_id || f.id, email: 'cliente@ejemplo.com', ms: ahora() - 40 * 60000, estado: 'error', error: 'Connection closed unexpectedly' }); }
  S.ultimaAct = ahora();
  $('#demo-banda').hidden = false;
  if (DEMO_SIMPLE) {
    const s = $('#demo-banda span');
    if (s) s.innerHTML = '<b>Vista simple de muestra.</b> Así ve alguien con acceso Simple: cómo está la máquina, el hielo, las ventas y los avisos. No son ventas reales.';
  } else if (DEMO_DUENO) {
    const s = $('#demo-banda span');
    if (s) s.innerHTML = '<b>Vista del dueño, con datos de muestra.</b> Los números arrancan en la fecha de instalación. Lo anterior está en «Puesta en marcha», en Inicio, y no se suma.';
  }
  const pedida = new URLSearchParams(location.search).get('m');
  if (pedida != null) S.elegida = pedida;
  mostrarPanel();
}

async function iniciarFirebase() {
  const [{ firebaseConfig }, app, auth, fs] = await Promise.all([
    import('./firebase-config.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js'),
  ]);
  const a = app.initializeApp(firebaseConfig);
  let db;
  try { db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
  catch { db = fs.getFirestore(a); }
  fb = { auth: auth.getAuth(a), A: auth, fs, db, config: firebaseConfig, App: app };
  fb.auth.languageCode = 'es';                                   // los mails de Firebase (clave, link, confirmar email) en castellano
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
// Crear la clave (o cambiarla si se olvidó): la persona recibe un mail de Firebase y elige la clave ella misma; nadie más la ve.
// Si todavía no tiene cuenta, se la crea con una clave al azar desde una instancia aparte (no toca la sesión de esta pestaña)
// y enseguida se manda el mail para que ponga la suya. Con la clave entra solo si el acceso lo permite (permitir_link en las reglas).
$('#btn-crear-clave').addEventListener('click', async () => {
  const email = $('#pass-email').value.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { mensajeLogin('Escribí tu email arriba y tocá de nuevo «Crear mi clave».'); $('#pass-email').focus(); return; }
  const boton = $('#btn-crear-clave'); boton.disabled = true;
  try {
    const app2 = fb.App.getApps().find(x => x.name === 'alta-clave') || fb.App.initializeApp(fb.config, 'alta-clave');
    const auth2 = fb.A.getAuth(app2);
    try {
      const azar = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('') + 'Aa1!';
      await fb.A.createUserWithEmailAndPassword(auth2, email, azar);
    } catch (er) { if (er.code !== 'auth/email-already-in-use') throw er; }
    finally { try { await fb.A.signOut(auth2); } catch {} }
    await fb.A.sendPasswordResetEmail(fb.auth, email, { url: location.origin + location.pathname });
    mensajeLogin('Te mandamos un mail a ' + email + ' para elegir tu clave. Si no llega en unos minutos, revisá en spam.');
  } catch (er) { mensajeLogin(errorTxt(er)); }
  finally { boton.disabled = false; }
});
$('#btn-salir').addEventListener('click', () => fb && fb.A.signOut(fb.auth));
function errorTxt(e) {
  return ({ 'auth/invalid-credential': 'Email o clave incorrectos. Si no tenés clave o no te acordás, tocá «Crear mi clave».', 'auth/invalid-email': 'El email no es válido.',
    'auth/too-many-requests': 'Demasiados intentos. Probá en unos minutos.', 'auth/operation-not-allowed': 'Ese método de ingreso todavía no está habilitado.',
    'auth/popup-closed-by-user': 'Se cerró la ventana de Google antes de terminar.', 'auth/missing-password': 'Escribí tu clave.',
    'auth/user-disabled': 'Esa cuenta está deshabilitada. Consultá con Polair.', 'auth/network-request-failed': 'Sin conexión a internet. Probá de nuevo.' })[e.code] || 'No se pudo ingresar (' + (e.code || e.message) + ').';
}

async function entrar(u) {
  const { doc, getDoc } = fb.fs;
  S.uid = u.uid; S.email = (u.email || '').toLowerCase();
  $('#login').hidden = true; $('#btn-salir').hidden = false; $('#usuario').textContent = S.email;
  try {
    const us = await getDoc(doc(fb.db, 'usuarios', u.uid));
    if (us.exists() && us.data().rol === 'admin') { S.rol = 'admin'; S.verDinero = true; return arrancarDatos(); }
  } catch {}
  // Con clave o link, el email tiene que estar confirmado (lo exigen las reglas). Si recién lo confirmó, se refresca el permiso.
  const prov = await u.getIdTokenResult().then(t => t.signInProvider).catch(() => null);
  if (prov !== 'google.com' && !u.emailVerified) {
    try { await u.reload(); if (u.emailVerified) await u.getIdToken(true); } catch {}
    if (!u.emailVerified) {
      const clave = 'panelVerif_' + S.email;
      if (!sessionStorage.getItem(clave)) {
        try { await fb.A.sendEmailVerification(u, { url: location.origin + location.pathname }); sessionStorage.setItem(clave, '1'); } catch {}
      }
      return sinAcceso('Falta confirmar tu email: te mandamos un mail a ' + S.email + '. Abrí el link que trae y después recargá esta página.');
    }
  }
  try {
    const ac = await getDoc(doc(fb.db, 'vending_accesos', S.email));
    if (ac.exists() && (ac.data().maquinas || []).length && prov !== 'google.com' && !ac.data().permitir_link)
      return sinAcceso('Tu acceso todavía no permite entrar con email y clave. Pedíselo a Polair, o ingresá con Google.');
    if (ac.exists() && (ac.data().maquinas || []).length) {
      S.acceso = ac.data(); S.rol = ac.data().rol || 'dueno'; S.verDinero = ac.data().ver_dinero !== false;
      return arrancarDatos();
    }
  } catch (e) {
    if (e.code === 'permission-denied') return sinAcceso('Para ver el panel ingresá con el email que le diste a Polair (con Google o con tu clave).');
  }
  sinAcceso('Tu cuenta (' + S.email + ') todavía no tiene máquinas asignadas.');
}
function sinAcceso(t) { $('#sin-acceso').hidden = false; $('#sin-acceso-txt').textContent = t; $('#panel').hidden = true; }

// ======================= datos en vivo =======================
const equiposEscuchados = new Set();
function pararSuscripciones() { S.desuscribir.forEach(f => { try { f(); } catch {} }); S.desuscribir = []; equiposEscuchados.clear(); subsPeriodo.forEach(f => f()); subsPeriodo = []; subsFacturas.forEach(f => f()); subsFacturas = []; S.facturas.clear(); }
function misMaquinas() { return S.rol === 'admin' || S.rol === 'demo' ? null : (S.acceso?.maquinas || []); }

function arrancarDatos() {
  const pedida = new URLSearchParams(location.search).get('m') ?? localStorage.getItem('panelVendingMaquina');
  const ids = misMaquinas();
  if (ids && ids.length === 1) S.elegida = ids[0];
  else if (pedida != null && (pedida === '' || !ids || ids.includes(pedida))) S.elegida = pedida;
  suscribirMaquinas();
  if (S.rol === 'admin') { suscribirAccesos(); suscribirComandosQr(); suscribirNotasMaq(); suscribirFirmware(); if (esFabricante()) suscribirClaveFabricante(); }
  else suscribirEquiposPantalla();
  suscribirPeriodo();
  suscribirFacturas();
  mostrarPanel();
}
// Facturas de las ventas por QR: el admin ve todas; un acceso con vista completa, las de sus máquinas (así lo piden las reglas).
let subsFacturas = [];
function suscribirFacturas() {
  subsFacturas.forEach(f => f()); subsFacturas = []; S.facturas.clear(); S.pedidosMail.clear(); S.visitasFactura.clear();
  if (DEMO || esSimple() || !S.verDinero) return;
  if (S.rol === 'admin') {   // pedidos de mail de los últimos 30 días, para ver los que no salieron y reenviarlos
    const { collection: c, query: qq, where: w, onSnapshot: on } = fb.fs;
    subsFacturas.push(on(qq(c(fb.db, S.facturasPrueba ? 'vending_facturas_pedidos_prueba' : 'vending_facturas_pedidos'), w('ms', '>=', ahora() - 30 * C.DIA)), snap => {
      snap.docChanges().forEach(ch => { if (ch.type === 'removed') S.pedidosMail.delete(ch.doc.id); else S.pedidosMail.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() }); });
      pedirRender();
    }, e => console.warn('pedidos de mail', e.code)));
    // visitas a la página de la factura y clics en «más información» (3.26.0): solo producción, últimos 120 días
    if (!S.facturasPrueba) subsFacturas.push(on(qq(c(fb.db, 'vending_facturas_visitas'), w('ms', '>=', ahora() - 120 * C.DIA)), snap => {
      snap.docChanges().forEach(ch => { if (ch.type === 'removed') S.visitasFactura.delete(ch.doc.id); else S.visitasFactura.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() }); });
      pedirRender();
    }, e => console.warn('visitas de factura', e.code)));
  }
  const { collection, query, where, onSnapshot } = fb.fs;
  const col = collection(fb.db, S.facturasPrueba ? 'vending_facturas_prueba' : 'vending_facturas');
  const ids = misMaquinas();
  for (const q of ids ? ids.map(id => query(col, where('maquina_id', '==', id))) : [col]) {
    subsFacturas.push(onSnapshot(q, snap => {
      snap.docChanges().forEach(ch => { if (ch.type === 'removed') S.facturas.delete(ch.doc.id); else S.facturas.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() }); });
      pedirRender();
    }, e => console.warn('facturas', e.code)));
  }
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
      // una HIELO-<MCN> cuya MCN el admin cargó en otra máquina queda oculta (movida_a)
      S.maquinas = {}; snap.forEach(d => { if (!d.data().movida_a) S.maquinas[d.id] = { id: d.id, ...d.data() }; }); engancharEquiposVisibles(); asegurarRango(); marcarSnapshot(snap); cargarTemperaturas();
    }, alError));
  } else for (const id of ids) {
    S.desuscribir.push(onSnapshot(doc(fb.db, 'vending_maquinas', id), { includeMetadataChanges: true }, d => {
      if (d.exists() && d.data().movida_a) delete S.maquinas[id];
      else S.maquinas[id] = d.exists() ? { id, ...d.data() } : { id, nombre: id };
      engancharEquipoDe(S.maquinas[id]); asegurarRango(); marcarSnapshot(d); cargarTemperaturas();
    }, alError));
  }
}
function suscribirAccesos() {
  const { collection, onSnapshot } = fb.fs;
  S.desuscribir.push(onSnapshot(collection(fb.db, 'vending_accesos'), snap => {
    S.accesos = []; snap.forEach(d => S.accesos.push({ email: d.id, ...d.data() })); pedirRender();
  }, e => console.warn('accesos', e.code)));
}
// Notas y contactos internos de cada máquina (13/12/2026): van en una colección aparte porque vending_maquinas la leen
// también los clientes con acceso a esa máquina; esta la lee y la escribe solo el admin (Polair).
function suscribirNotasMaq() {
  const { collection, onSnapshot } = fb.fs;
  S.desuscribir.push(onSnapshot(collection(fb.db, 'vending_maquinas_notas'), snap => {
    S.notasMaq = {}; snap.forEach(d => { S.notasMaq[d.id] = d.data(); }); pedirRender();
  }, e => console.warn('notas de máquinas', e.code)));
}
// Órdenes de precios del QR (Vending 1) de los últimos 30 días, con el resultado que anota el servidor.
function suscribirComandosQr() {
  const { collection, query, where, onSnapshot } = fb.fs;
  for (const col of ['vending_comandos_qr', 'vending_comandos_point']) S.desuscribir.push(onSnapshot(query(collection(fb.db, col), where('ms', '>=', ahora() - 30 * C.DIA)), snap => {
    snap.docChanges().forEach(ch => { if (ch.type === 'removed') S.comandosQr.delete(ch.doc.id); else S.comandosQr.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() }); });
    pedirRender();
  }, e => console.warn(col, e.code)));
}
// OTA de las pantallas (17/12/2026): catálogo, fichas y órdenes los escribe el servidor polair_firmware;
// el admin solo crea o cancela órdenes y pide altas o retiros. La hora de cada orden la pone Firestore (request.time).
// La ficha (vending_firmware_equipos: última conexión y programa confirmado) la leen todos los roles.
// Si las reglas todavía la dejan solo para el admin, el error se ignora y el panel sigue con la última actividad.
const msDe = C.msDe;
function errorEquipos(e) { if (e && e.code === 'permission-denied') return; console.warn(Fw.COL.equipos, e && e.code); }
function guardarEquipo(id, d) {
  const c = d.confirmado;
  S.fw.equipos.set(id, {
    id, ...d, equipo: d.equipo || id,
    ultima_conexion_ms: msDe(d.ultima_conexion_ms),
    creado_ms: msDe(d.creado),
    cancelada_ms: msDe(d.cancelada),
    confirmado: c && typeof c === 'object' ? { ...c, ms: c.ms != null ? msDe(c.ms) : null } : (c ?? null),
  });
}
function escucharDocEquipo(equipo) {
  if (!equipo || equiposEscuchados.has(equipo) || !fb) return;
  equiposEscuchados.add(equipo);
  const { doc, onSnapshot } = fb.fs;
  S.desuscribir.push(onSnapshot(doc(fb.db, Fw.COL.equipos, equipo), d => {
    if (!d.exists()) S.fw.equipos.delete(equipo);
    else guardarEquipo(d.id, d.data());
    pedirRender();
  }, errorEquipos));
}
// Dueño, técnico y vista simple: una consulta por máquina (así puede permitirlo la regla) y el documento
// de la pantalla conocida. El admin escucha la colección entera.
function suscribirEquiposPantalla() {
  if (!fb) return;
  const { collection, query, where, onSnapshot } = fb.fs;
  const tomar = snap => {
    snap.docChanges().forEach(ch => { if (ch.type === 'removed') S.fw.equipos.delete(ch.doc.id); else guardarEquipo(ch.doc.id, ch.doc.data()); });
    pedirRender();
  };
  const ids = misMaquinas();
  if (!ids) { S.desuscribir.push(onSnapshot(collection(fb.db, Fw.COL.equipos), tomar, errorEquipos)); return; }
  for (const id of ids) {
    S.desuscribir.push(onSnapshot(query(collection(fb.db, Fw.COL.equipos), where('maquina_id', '==', id)), tomar, errorEquipos));
    for (const p of Fw.PANTALLAS) if (p.maquina_id === id) escucharDocEquipo(p.equipo);
  }
}
function engancharEquipoDe(m) {
  if (!m || S.rol === 'admin' || S.rol === 'demo' || !fb) return;
  const eq = (m.cobro && m.cobro.equipo) || Fw.PANTALLAS.find(p => p.maquina_id === m.id)?.equipo;
  if (eq) escucharDocEquipo(eq);
}
function engancharEquiposVisibles() { for (const m of Object.values(S.maquinas)) engancharEquipoDe(m); }
function suscribirFirmware() {
  const { collection, query, where, onSnapshot } = fb.fs;
  const mapa = (col, destino, q) => S.desuscribir.push(onSnapshot(q || collection(fb.db, col), snap => {
    snap.docChanges().forEach(ch => {
      if (ch.type === 'removed') return destino.delete(ch.doc.id);
      const d = ch.doc.data();
      destino.set(ch.doc.id, { id: ch.doc.id, ...d, creado_ms: msDe(d.creado), cancelada_ms: msDe(d.cancelada) });
    });
    pedirRender();
  }, e => console.warn(col, e.code)));
  mapa(Fw.COL.catalogo, S.fw.catalogo);
  suscribirEquiposPantalla();
  mapa(Fw.COL.anteriores, S.fw.anteriores);
  mapa(Fw.COL.ordenes, S.fw.ordenes, query(collection(fb.db, Fw.COL.ordenes), where('creado', '>=', new Date(ahora() - 90 * C.DIA))));
  mapa(Fw.COL.altas, S.fw.altas, query(collection(fb.db, Fw.COL.altas), where('creado', '>=', new Date(ahora() - 30 * C.DIA))));
}
let subsPeriodo = [];
function rangoCarga() {
  const r = periodoActual();
  let desde = Math.min(r.prevDesde, ahora() - 31 * C.DIA);
  // El dueño también trae lo anterior a la instalación (hasta 60 días antes) para verlo aparte.
  // El resto de los accesos no lo pide: si igual entra en la ventana del período, el panel lo aparta.
  if (V.vePuestaEnMarcha({ rol: S.rol, email: S.email, simple: esSimple() })) {
    for (const m of Object.values(S.maquinas)) {
      const inst = C.instalacionDe(m);
      if (inst != null) desde = Math.min(desde, inst - 60 * C.DIA);
    }
  }
  return { r, desde, hasta: r.hasta };
}
let desdeSuscrito = null;
function asegurarRango() {
  if (DEMO || !S.rol || desdeSuscrito == null) return;
  const { desde } = rangoCarga();
  if (desde < desdeSuscrito - 1000) suscribirPeriodo();
}
function suscribirPeriodo() {
  subsPeriodo.forEach(f => f()); subsPeriodo = [];
  if (DEMO) return;
  const { collection, query, where, onSnapshot } = fb.fs;
  const { desde, hasta } = rangoCarga();
  desdeSuscrito = desde;
  S.ventas.clear(); S.devoluciones.clear(); S.tramos.clear(); S.cierres.clear(); S.eventos.clear(); S.estados.clear(); S.comandos.clear(); S.bolsas.clear();
  const ids = misMaquinas();
  const grupos = ids ? ids.map(id => [where('maquina_id', '==', id)]) : [[]];
  // eventos y comandos solo existen en las máquinas de hielo (HIELO-<MCN> o una máquina a la que se le cargó la MCN);
  // a un cliente se le consultan todas las suyas, porque al suscribir todavía no se sabe cuáles son de hielo
  const escuchar = (col, campo, a, b, destino, { soloHielo = false } = {}) => grupos.forEach(g => {
    const q = query(collection(fb.db, col), ...g, where(campo, '>=', a), ...(b != null ? [where(campo, '<', b)] : []));
    subsPeriodo.push(onSnapshot(q, { includeMetadataChanges: true }, snap => {
      snap.docChanges().forEach(ch => { if (ch.type === 'removed') destino.delete(ch.doc.id); else destino.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() }); });
      marcarSnapshot(snap);
    }, e => { console.warn(col, e.code, e.message); if (!soloHielo) avisar('No se pudo leer ' + col + ' (' + e.code + ').'); }));
  });
  escuchar('vending_ventas', 'fecha_ms', desde, hasta, S.ventas);
  escuchar('vending_devoluciones', 'ms', desde, hasta, S.devoluciones);
  escuchar('vending_conexion', 'desde_ms', desde - 30 * C.DIA, null, S.tramos);
  escuchar('vending_cierres', 'ms', desde - 120 * C.DIA, null, S.cierres);   // incluye el cierre anterior para el formulario
  escuchar('vending_eventos', 'ms', desde, null, S.eventos, { soloHielo: true });
  escuchar('vending_estados', 'ms', desde, null, S.estados, { soloHielo: true });
  escuchar('vending_bolsas', 'ms', desde - 2 * C.DIA, null, S.bolsas, { soloHielo: true });   // con el día anterior, para saber con cuántas arrancó   // cambios de estado (fabricando, lleno, falta hielo)
  escuchar('vending_comandos', 'ms', ahora() - 7 * C.DIA, null, S.comandos, { soloHielo: true });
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

// Temperatura hora por hora en la ciudad de una máquina de hielo (Open-Meteo, sin clave).
// El pronóstico trae los últimos 92 días; si el período cargado arranca antes, se completa con el archivo histórico.
// Sirve para el derretimiento por grado y para la tabla de producción. Devuelve temp(ms) → °C, o null mientras no llegó.
// Se vuelve a pedir cada hora; si falla, se reintenta a los 10 minutos.
function tempDe(par) {
  if (!par.ubicacion) return null;
  if (DEMO) return S.tempHoraDemo;
  const { lat, lon } = par.ubicacion;
  const desdeNec = rangoCarga().desde, limite = ahora() - 92 * C.DIA;
  const archivo = desdeNec < limite - C.DIA;
  const clave = lat.toFixed(3) + ',' + lon.toFixed(3) + (archivo ? '|' + C.claveDia(desdeNec) : '');
  const x = S.tempHora[clave];
  const espera = x ? (x.temp ? 60 : 10) * 60000 : 0;
  if (x && ahora() - x.pedido < espera) return x.temp;
  S.tempHora[clave] = { pedido: ahora(), temp: x?.temp || null, desde: x?.desde ?? null };
  const urlFore = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m&past_days=92&forecast_days=3&timeformat=unixtime&timezone=GMT`;
  const urlArch = archivo
    ? `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${C.claveDia(desdeNec)}&end_date=${C.claveDia(limite)}&hourly=temperature_2m&timeformat=unixtime&timezone=GMT`
    : null;
  Promise.all([
    urlArch ? fetch(urlArch).then(r => r.json()).catch(() => null) : null,
    fetch(urlFore).then(r => r.json()).catch(() => null),
  ]).then(([ja, jf]) => {
    const partes = [ja, jf].filter(Boolean).map(j => C.tempHoraDesdeOpenMeteo(j)).filter(t => t.mapa.size);
    if (!partes.length || !S.tempHora[clave]) return;
    const t = C.combinarTemps(partes);
    S.tempHora[clave].temp = t.temp; S.tempHora[clave].desde = t.desde; S.tempHora[clave].pedido = ahora();
    pedirRender();
  }).catch(() => { /* sin temperatura: producción cargada y derretimiento fijo */ });
  return x?.temp || null;
}

// ======================= escrituras (con auditoría) =======================
async function auditar(accion, detalle) {
  const { collection, addDoc } = fb.fs;
  await addDoc(collection(fb.db, 'vending_auditoria'), { quien: S.email, uid: S.uid, ms: ahora(), accion, detalle: JSON.stringify(detalle).slice(0, 1500) });
}
async function guardarMaquina(id, datos) {
  exigirNoSimple('maquina');
  const { doc, setDoc } = fb.fs;
  await setDoc(doc(fb.db, 'vending_maquinas', id), { ...datos, editado_por: S.email, editado_ms: ahora() }, { merge: true });
  await auditar('maquina_editada', { id, ...datos });
}
// Máquinas ya cargadas: si tienen fecha de instalación y el dólar oficial guardado no es de ese día
// (ni de hasta 7 días antes), se lee una sola vez por visita y se guarda con el mismo guardado del formulario.
const tipoCambioPedido = new Set();
function asegurarTipoCambio(m) {
  if (DEMO || S.rol !== 'admin' || !fb) return;
  const inst = C.instalacionDe(m);
  if (inst == null || C.tipoCambioOficial(m)) return;
  if (tipoCambioPedido.has(m.id)) return;
  tipoCambioPedido.add(m.id);
  C.dolarOficial(inst).then(cot => {
    const act = S.maquinas[m.id];
    if (!cot.ok || !act || C.instalacionDe(act) !== inst || C.tipoCambioOficial(act)) return;
    return guardarMaquina(m.id, { tipo_cambio: cot.tipo_cambio, tipo_cambio_fecha: cot.tipo_cambio_fecha, tipo_cambio_fuente: cot.tipo_cambio_fuente });
  }).catch(e => console.warn('tipo de cambio', m.id, e));
}
async function guardarAcceso(email, datos) {
  exigirNoSimple('acceso');
  const { doc, setDoc } = fb.fs;
  await setDoc(doc(fb.db, 'vending_accesos', email), { ...datos, editado_por: S.email, editado_ms: ahora() });
  await auditar('acceso_guardado', { email, ...datos });
}
async function cargarNotif(email) {
  if (DEMO) { S.notif.set(email, {}); return pedirRender(); }
  const { doc, getDoc } = fb.fs;
  try { const d = await getDoc(doc(fb.db, 'vending_notif', email)); S.notif.set(email, d.exists() ? d.data() : {}); }
  catch (e) { console.warn('notif', e.code); S.notif.set(email, { error: e.code || String(e) }); }
  pedirRender();
}
async function guardarNotif(email, datos) {
  exigirNoSimple('notif');
  const { doc, setDoc } = fb.fs;
  const d = { ...datos, editado_por: S.email, editado_ms: ahora() };
  await setDoc(doc(fb.db, 'vending_notif', email), d);
  S.notif.set(email, d);
  if (S.rol === 'admin') await auditar('notificaciones_guardadas', { email, whatsapp: datos.whatsapp, maquinas: Object.keys(datos.reglas || {}) });
}
async function borrarAcceso(email) {
  exigirNoSimple('acceso');
  const { doc, deleteDoc } = fb.fs;
  await deleteDoc(doc(fb.db, 'vending_accesos', email));
  await auditar('acceso_quitado', { email });
}
async function guardarCierre(datos) {
  exigirNoSimple('cierre');
  const { collection, addDoc } = fb.fs;
  await addDoc(collection(fb.db, 'vending_cierres'), { ...datos, quien: S.email, uid: S.uid, cargado_ms: ahora() });
}
// El comando queda en vending_comandos como "pendiente"; el servidor polair-hielo lo envía a la máquina y anota el resultado.
async function enviarComando(maquina_id, datos) {
  exigirNoSimple('comando');
  if (DEMO) return avisar('En la demo no se envían comandos a ninguna máquina.');
  const { collection, addDoc } = fb.fs;
  await addDoc(collection(fb.db, 'vending_comandos'), { maquina_id, ...datos, quien: S.email, uid: S.uid, ms: ahora(), estado: 'pendiente' });
  if (S.rol === 'admin') auditar('comando_hielo', { maquina_id, ...datos }).catch(() => {});
  avisar(datos.accion === 'actualizar' ? 'Pedido enviado: los datos se actualizan en unos segundos.'
    : datos.accion === 'ajustes' ? 'Ajustes enviados. En unos segundos el resultado aparece en «Últimos comandos» y los ajustes se vuelven a leer.'
    : 'Comando enviado. El resultado aparece en «Últimos comandos».');
}

// ---------- clave de fabricante (17/12/2026) ----------
// Bloquear y desbloquear piden la clave. La clave no sale del navegador: se calcula su huella con la sal que publica
// el servidor y se firma esta orden puntual. El servidor polair-hielo compara con la huella guardada en el servidor.
async function leerDatosClave() {
  if (DEMO) return { v: 1, sal: '00112233445566778899aabbccddeeff', iter: Kf.ITER, cambiado_ms: ahora() - 2 * C.DIA, cambiado_por: V.EMAIL_DUENO };
  const { doc, getDoc } = fb.fs;
  const d = await getDoc(doc(fb.db, Kf.COL.publica, Kf.DOC_PUBLICO));
  if (!d.exists() || !Kf.esHex(d.data().sal, 32)) throw new Error('La clave de fabricante todavía no está configurada en el servidor.');
  return d.data();
}
function pedirClaveOrden(maq, c) {
  abrirModal(`<h2>${esc(c.txt)}</h2><p>${esc(nombreMaq(maq))}</p>
    <p class="muted">${c.dato === '4' ? 'La máquina deja de vender en el momento, aunque haya alguien comprando.' : 'La máquina vuelve a vender.'} Esta orden pide la clave de fabricante.</p>
    <form id="form-clave-orden" class="form" data-maq="${esc(maq)}" data-dato="${esc(c.dato)}" autocomplete="off">
      <label>Clave de fabricante<input name="clave" type="password" required autocomplete="off" autofocus></label>
      <p class="form-msg"></p>
      <div class="acc"><button type="submit" class="btn ${c.rojo ? 'peligro' : 'primario'}">${esc(c.txt)}</button></div>
    </form>`);
}
async function enviarOrdenConClave(maq, dato, clave) {
  if (!clave) throw new Error('Escribí la clave de fabricante.');
  const dc = await leerDatosClave();
  const datos = { accion: 'control', dato, clave_v: dc.v };
  const h = await Kf.huella(clave, dc.sal, dc.iter);
  if (DEMO) return avisar('En la demo no se envían comandos a ninguna máquina (la clave no se verifica).');
  const ms = ahora();
  datos.firma = await Kf.firmarOrden(h, { maquina_id: maq, ...datos, uid: S.uid, ms });
  exigirNoSimple('comando');
  const { collection, addDoc } = fb.fs;
  const ref = await addDoc(collection(fb.db, 'vending_comandos'), { maquina_id: maq, ...datos, quien: S.email, uid: S.uid, ms, estado: 'pendiente' });
  if (S.rol === 'admin') auditar('comando_hielo', { maquina_id: maq, accion: 'control', dato }).catch(() => {});
  seguirResultado(ref, CONTROLES_HIELO.find(x => x.dato === dato)?.txt || 'La orden');
  avisar('Orden enviada con la clave. En unos segundos te aviso si el servidor la aceptó.');
}
// Mira la orden hasta que el servidor anota el resultado y lo avisa (sobre todo «clave incorrecta»).
function seguirResultado(ref, que) {
  const { onSnapshot } = fb.fs;
  let listo = false;
  const fin = onSnapshot(ref, d => {
    const c = d.data(); if (!c || listo || ['pendiente', 'enviando', 'procesando'].includes(c.estado)) return;
    listo = true; setTimeout(() => fin(), 0);
    avisar(c.estado === 'ok' ? `${que}: ${c.detalle || 'listo'}.` : `${que}: ${ESTADO_COMANDO[c.estado] || c.estado}${c.detalle ? ' · ' + c.detalle : ''}`);
  }, () => {});
  setTimeout(() => { if (!listo) { listo = true; fin(); } }, 5 * 60000);
}
async function cambiarClaveFabricante(actual, nueva, repetida) {
  if (!esFabricante() && !DEMO) throw new Error('Solo el fabricante cambia la clave.');
  if (!actual) throw new Error('Escribí la clave actual.');
  const e = Kf.validarNueva(nueva, repetida); if (e) throw new Error(e);
  const dc = await leerDatosClave();
  const c = { uid: S.uid, ms: ahora(), nueva_sal: Kf.nuevaSal() };
  const [hv, hn] = await Promise.all([Kf.huella(actual, dc.sal, dc.iter), Kf.huella(nueva, c.nueva_sal, Kf.ITER)]);
  const { firma, nueva: cifrada } = await Kf.armarCambio(hv, hn, c);
  if (DEMO) return avisar('En la demo la clave no se cambia.');
  const { collection, addDoc } = fb.fs;
  const ref = await addDoc(collection(fb.db, Kf.COL.cambios), { ...c, clave_v: dc.v, firma, nueva: cifrada, quien: S.email, estado: 'pendiente' });
  seguirResultado(ref, 'Cambio de clave');
  avisar('Pedido enviado. En unos segundos te aviso si la clave quedó cambiada.');
}
function suscribirClaveFabricante() {
  const { doc, onSnapshot } = fb.fs;
  S.desuscribir.push(onSnapshot(doc(fb.db, Kf.COL.publica, Kf.DOC_PUBLICO), d => { S.claveFab = d.exists() ? d.data() : null; pedirRender(); }, e => console.warn('clave de fabricante', e.code)));
}
function vDatosFabricante() {
  const k = DEMO ? { v: 1, cambiado_ms: ahora() - 2 * C.DIA, cambiado_por: V.EMAIL_DUENO } : S.claveFab;
  const estado = k ? `Configurada · versión ${k.v}${k.cambiado_ms ? ' · cambiada el ' + C.fechaHoraTxt(k.cambiado_ms) : ''}` : 'No configurada: bloquear y desbloquear quedan rechazados';
  return tarjeta('Datos del fabricante', `<p class="ayuda">La clave de fabricante la piden «Bloquear la máquina» y «Desbloquear la máquina», con cualquier usuario (admin o técnico). La valida el servidor, no esta página: sin la clave correcta la orden no llega a la máquina. Se guarda solo su huella cifrada, nunca el texto. Cada intento equivocado queda en la auditoría y después de ${Kf.MAX_FALLOS} seguidos las órdenes con clave de ese usuario se frenan 15 minutos.</p>
    <div class="app-filas"><div class="app-fila ${k ? 'verde' : 'rojo'}"><span class="et">Clave de fabricante</span><span class="val">${esc(estado)}</span></div></div>
    <h3>Cambiar la clave</h3>
    <form id="form-clave-cambio" class="form" autocomplete="off">
      <label>Clave actual<input name="actual" type="password" required autocomplete="off"></label>
      <label>Clave nueva (${Kf.LARGO_MIN} o más caracteres)<input name="nueva" type="password" required minlength="${Kf.LARGO_MIN}" autocomplete="new-password"></label>
      <label>Repetí la clave nueva<input name="repetida" type="password" required minlength="${Kf.LARGO_MIN}" autocomplete="new-password"></label>
      <p class="form-msg"></p>
      <div class="acc"><button type="submit" class="btn primario">Cambiar la clave</button></div>
    </form>`, { ancha: true, ayuda: 'Solo lo ve el fabricante. La clave nueva viaja cifrada con la actual: nadie que lea la orden puede sacarla.' });
}

// ======================= estado derivado =======================
function periodoActual() { return C.periodo(S.periodo, ahora(), S.desdeTxt, S.hastaTxt); }
function filtros() { return { ...S.f, maquina: S.elegida || '' }; }
// Máquina con MCN (PukuiCloud) y cobro por Mercado Pago: para la máquina el QR entra como monedas.
// Cada cobro aprobado se empareja con una venta en monedas del mismo importe y se cuenta una sola vez.
let cachePartidas = null;
function ventasPartidas() {
  return cachePartidas ??= C.partirPorInstalacion(C.consolidarMaquinas([...S.ventas.values()].map(C.ventaPoint), ahora()).ventas.map(v => ({ ...v, producto_nombre: nombreProducto(S.maquinas[v.maquina_id], v) })), S.maquinas, v => v.fecha_ms);
}
// «Monedas» en una máquina que cobra con QR = crédito por pulsos sin ningún pago QR cerca: se aclara para no confundirlo con un QR.
const medioTxt = v => (C.MEDIOS[v.medio] || 'Sin dato') + (v.medio === 'monedas' && v.origen === 'pukuicloud' && C.cobraConQr(S.maquinas[v.maquina_id]) ? ' (sin pago QR)' : '');
// Nombre único del producto («4 kg embolsado»), venga del QR o del registro de la máquina.
const nomProd = v => v.producto_nombre || nombreProducto(S.maquinas[v.maquina_id], v);
function todasVentas() { return ventasPartidas().operacion; }
function ventasPuesta() { return ventasPartidas().puesta; }
function ventaPorId(id) { return todasVentas().find(v => v.id === id) || ventasPuesta().find(v => v.id === id) || S.ventas.get(id); }
function ventasFiltradas() { const f = filtros(); return todasVentas().filter(v => C.pasaFiltros(v, f, S.maquinas)); }
function corteDe(maqId) { return C.instalacionDe(S.maquinas[maqId]); }
function esPuesta(ms, maqId) { return C.esPuestaEnMarcha(ms, corteDe(maqId)); }
function enSeleccion(maqId) {
  if (S.elegida && maqId !== S.elegida) return false;
  if (!S.elegida && S.f.sede && (S.maquinas[maqId]?.sede || 'Sin sede') !== S.f.sede) return false;
  return true;
}
function devFiltradas() {
  const vend = new Map(todasVentas().map(v => [v.venta_id + '|' + v.maquina_id, v]));
  return [...S.devoluciones.values()].filter(d => {
    if (!enSeleccion(d.maquina_id) || esPuesta(d.ms, d.maquina_id)) return false;
    const v = vend.get(d.venta_id + '|' + d.maquina_id);
    if ((S.f.producto || S.f.medio) && (!v || !C.pasaFiltros(v, { producto: S.f.producto, medio: S.f.medio }, S.maquinas))) return false;
    return true;
  });
}
// El efectivo no tiene producto ni medio electrónico: se suma solo sin esos filtros.
function cierresEnSeleccion(puesta) {
  return [...S.cierres.values()].filter(c => enSeleccion(c.maquina_id) && esPuesta(c.ms, c.maquina_id) === puesta).sort((a, b) => b.ms - a.ms);
}
function cierresFiltrados() { return S.f.producto || S.f.medio ? [] : cierresEnSeleccion(false); }
function eventosDe(id) { return [...S.eventos.values()].filter(e => e.maquina_id === id && !esPuesta(e.ms, id)); }
function estadosDe(id) { return [...S.estados.values()].filter(e => e.maquina_id === id && !esPuesta(e.ms, id)); }
function tramosOperacion(id, pred) {
  const m = S.maquinas[id] || { id };
  // con cobro Point Smart propio, los cortes del kiosco anterior no son de esta máquina
  return [...S.tramos.values()].filter(t => t.maquina_id === id && pred(m, t) && (!C.cobroPoint(m) || C.tramoDeMaquina(m, t))).map(t => C.tramoEnOperacion(t, corteDe(id))).filter(Boolean);
}
function maquinasVisibles() { return Object.values(S.maquinas).filter(m => enSeleccion(m.id)).sort((a, b) => (a.nombre || a.id).localeCompare(b.nombre || b.id)); }
const nombreMaq = id => S.maquinas[id]?.nombre || id;
// cortes del sistema de cobro (en una HIELO-<MCN>, los de la placa, que es la que cobra)
// Producción y stock de una máquina de hielo: cambios de estado guardados y cortes de conexión de la placa
// (desenchufada o sin internet no se cuenta como fabricando).
// Un corte en el que la máquina siguió mandando eventos o ventas no cuenta: estaba prendida, solo no contestaba al servidor.
function extraHielo(m) {
  const cortes = tramosOperacion(m.id, (mm, t) => C.tramoDeMaquina(mm, t));
  const hl = m.hielo || {};
  return { estados: estadosDe(m.id).filter(e => !C.esReconexion(e)),
    cortes: C.cortesSinActividad(cortes, eventosDe(m.id), todasVentas().filter(v => v.maquina_id === m.id), ahora()),
    estadoActual: hl.estado_ms || hl.valores ? { ms: hl.estado_ms || ahora(), valores: hl.valores || {} } : null };
}
function tramosVentaDe(m, desde, hasta, t0 = ahora()) {
  return C.tramosFallaVenta(eventosDe(m.id), desde, hasta, t0, extraHielo(m));
}
// Cada tipo de falla tiene su color (el punto) y siempre va con el nombre al lado.
const puntoFalla = k => `<i class="pf f-${k}"></i>`;
function chipEvento(e) {
  if (C.esFallaVenta(e)) return `<span class="chip h-venta">${puntoFalla(C.tipoFalla(e))}${esc(C.NIVEL_EVENTO.venta)}</span>`;
  if (e.nivel === 'falla') return `<span class="chip h-falla">${puntoFalla(C.tipoFalla(e))}${esc(C.NIVEL_EVENTO.falla)}</span>`;
  return `<span class="chip h-${e.nivel === 'aviso' ? 'aviso' : 'info'}">${esc(C.NIVEL_EVENTO[e.nivel] || e.nivel)}</span>`;
}
// Tabla de producción por temperatura (aprendida con todos los avisos) y las variables con el derretimiento que salió de los datos.
function modeloStock(m, evs, vs, t0, estado, temp, ex) {
  const par = C.parametrosStock(m);
  // el aprendizaje no depende del período del gráfico: 30 días, o desde la instalación
  const desdeApr = C.ventanaAprendizaje(t0, corteDe(m.id));
  const evsA = evs.filter(e => e.ms >= desdeApr), vsA = vs.filter(v => v.fecha_ms >= desdeApr);
  const estadosPrev = (ex.estados || []).filter(e => e.ms < desdeApr).slice(-1);
  const estadosA = [...estadosPrev, ...(ex.estados || []).filter(e => e.ms >= desdeApr)];
  const tablaP = C.tablaProduccion(par, evsA, vsA, t0, temp, { ...ex, estados: estadosA, estado });
  return { par, parM: C.parametrosConTabla(par, tablaP), tablaP };
}
function tramosDe(id) { return tramosOperacion(id, (m, t) => C.esHieloPropia(m) || t.sistema !== 'maquina'); }
function tramosTodosDe(id) { return tramosOperacion(id, () => true); }
function det(titulo, lista) { const k = 'd' + S.detalles.size; S.detalles.set(k, { titulo, lista }); return k; }
function monitoreoDesde(m) {
  const base = C.tecCobro(m)?.monitoreo_desde_ms ?? null;
  const inst = C.instalacionDe(m);
  if (base == null) return inst;
  if (inst == null) return base;
  return Math.max(base, inst);
}

// ======================= render =======================
let renderPendiente = false;
function pedirRender() { if (!renderPendiente) { renderPendiente = true; requestAnimationFrame(() => { renderPendiente = false; render(); }); } }
function mostrarPanel() { $('#login').hidden = true; render(); }
function avisar(t) { const a = $('#aviso'); a.textContent = t; a.hidden = false; clearTimeout(avisar.t); avisar.t = setTimeout(() => { a.hidden = true; }, 8000); }

let uiAbiertos = new Set();
let uiScrolls = new Map();
const listasAbiertas = new Set();                       // listas largas desplegadas («Ver N más»)
// Vista compacta: solo el panel del fabricante (y la demo con &compacto, para probarla)
function vistaCompacta() { return esFabricante() || (DEMO && paramsUrl.has('compacto')); }
function compactarVista(root) { if (vistaCompacta()) compactar(root, listasAbiertas); }
function leerUi(root) {
  if (!root) return { detalles: [], scrolls: [] };
  const detalles = [...root.querySelectorAll('details')].map(el => ({
    clave: Ui.claveDetalle({ persist: el.dataset.persist || '', resumen: el.querySelector('summary')?.textContent || '', tarjeta: el.closest('.card')?.querySelector('h2')?.textContent || '' }),
    abierto: !!el.open,
  }));
  const scrolls = [...root.querySelectorAll('.tabla-scroll')].map(el => {
    const card = el.closest('.card') || root;
    return {
      clave: Ui.claveScroll({ persist: el.dataset.persist || '', tarjeta: card.querySelector('h2')?.textContent || '', encabezado: el.querySelector('thead')?.textContent || '', indice: [...card.querySelectorAll('.tabla-scroll')].indexOf(el) }),
      scrollLeft: el.scrollLeft || 0,
    };
  });
  return { detalles, scrolls };
}
function capturarUi() {
  const partes = ['#contenido', '#selector', '#modal-cuerpo'].map(s => leerUi(document.querySelector(s)));
  uiAbiertos = Ui.fusionarAbiertos(uiAbiertos, partes.flatMap(p => p.detalles));
  uiScrolls = Ui.fusionarScrolls(uiScrolls, partes.flatMap(p => p.scrolls));
}
function restaurarUi(root) {
  if (!root) return;
  root.querySelectorAll('details').forEach(el => {
    const clave = Ui.claveDetalle({ persist: el.dataset.persist || '', resumen: el.querySelector('summary')?.textContent || '', tarjeta: el.closest('.card')?.querySelector('h2')?.textContent || '' });
    if (Ui.debeEstarAbierto(uiAbiertos, clave)) el.open = true;
  });
  const pendientes = [];
  root.querySelectorAll('.tabla-scroll').forEach(el => {
    const card = el.closest('.card') || root;
    const clave = Ui.claveScroll({ persist: el.dataset.persist || '', tarjeta: card.querySelector('h2')?.textContent || '', encabezado: el.querySelector('thead')?.textContent || '', indice: [...card.querySelectorAll('.tabla-scroll')].indexOf(el) });
    const x = Ui.scrollDe(uiScrolls, clave);
    if (x) pendientes.push([el, x]);
  });
  const aplicar = () => pendientes.forEach(([el, x]) => { el.scrollLeft = x; });
  aplicar();
  if (pendientes.length) requestAnimationFrame(aplicar);
}
function aplicarTabs() {
  const simple = esSimple();
  const conHielo = maquinasVisibles().some(C.esHielo);
  const ocultar = {
    estado: simple || !conHielo, eventos: simple || !conHielo, stock: simple || !conHielo,
    costos: simple || !conHielo || !S.verDinero, cierres: true /* sacada por ahora (28/12/2026) */, maquinas: simple, notificaciones: simple,
    accesos: simple || S.rol !== 'admin', actualizaciones: simple || (S.rol !== 'admin' && !verFirmware()), simulador: simple || !esFabricante(), avisos: !simple, facturas: simple || !S.verDinero, habituales: !veHabituales(),
  };
  for (const [k, hidden] of Object.entries(ocultar)) {
    const b = document.querySelector(`.tabs [data-tab="${k}"]`);
    if (b) b.hidden = hidden;
  }
  if (simple && !V.TABS_SIMPLE.includes(S.tab)) S.tab = 'inicio';
  else if (['estado', 'eventos', 'stock'].includes(S.tab) && !conHielo) S.tab = 'inicio';
  else if (S.tab === 'costos' && (!conHielo || !S.verDinero)) S.tab = 'inicio';
  else if (S.tab === 'cierres' || (S.tab === 'facturas' && !S.verDinero)) S.tab = 'inicio';
  else if (S.tab === 'simulador' && !esFabricante()) S.tab = 'inicio';
  else if (S.tab === 'habituales' && !veHabituales()) S.tab = 'inicio';
}
function render() {
  if (!S.rol) return;
  capturarUi();
  const buscando = document.activeElement?.id === 'hab-buscar' ? document.activeElement.selectionStart : null;   // el redibujo no corta lo que se está escribiendo
  S.detalles.clear(); cachePartidas = null;
  renderConexion();
  document.body.classList.toggle('vista-simple', esSimple());
  const varias = Object.keys(S.maquinas).length > 1 || S.rol === 'admin';
  $('#btn-cambiar').hidden = !varias || S.elegida === null;
  aplicarTabs();
  if (S.elegida === null && !(misMaquinas()?.length === 1)) {
    $('#selector').hidden = false; $('#panel').hidden = true; $('#nombre-maq').textContent = '';
    $('#selector').innerHTML = vSelector();
    compactarVista($('#selector'));
    restaurarUi($('#selector'));
    return;
  }
  $('#selector').hidden = true; $('#panel').hidden = false;
  $('#nombre-maq').textContent = S.elegida ? 'Panel ' + nombreMaq(S.elegida) : 'Panel · todas las máquinas';
  renderFiltros();
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  const vistas = esSimple()
    ? { inicio: vInicioSimple, ventas: vVentasSimple, horarios: vHorarios, avisos: vAvisos }
    : { inicio: vInicio, estado: vEstado, eventos: vEventos, stock: vStock, costos: vCostos, ventas: vVentas, horarios: vHorarios, cierres: vCierres, facturas: vFacturas, habituales: habituales.vista, maquinas: vMaquinas, notificaciones: vNotificaciones, accesos: vAccesos, actualizaciones: vActualizaciones };
  const enSim = S.tab === 'simulador' && esFabricante();
  if (S.tab === 'habituales') for (const f of ['#f-sede', '#f-producto', '#f-medio']) $(f).hidden = true; else { $('#f-producto').hidden = false; $('#f-medio').hidden = false; }
  $('.filtros').hidden = enSim; $('#simulador').hidden = !enSim;
  $('#contenido').innerHTML = enSim ? vSimulador() : (vistas[S.tab] || (esSimple() ? vInicioSimple : vInicio))();
  if (enSim) abrirSimulador(false);
  compactarVista($('#contenido'));
  restaurarUi($('#contenido'));
  if (buscando != null) { const c = $('#hab-buscar'); c?.focus(); c?.setSelectionRange(buscando, buscando); }
}

// ---------- simulador de la pantalla del ESP32 (solo el fabricante, 15/12/2026) ----------
// El simulador corre en el servidor (Hetzner) detrás de una puerta que verifica la sesión de Google del panel y el email.
// El iframe vive fuera de #contenido para que el redibujo del panel (cada 30 s o con cada dato) no lo recargue.
const SIM_URL = 'https://simulador-178-104-6-115.nip.io';
function esFabricante() { return S.rol === 'admin' && String(S.email || '').toLowerCase() === V.EMAIL_DUENO; }
let simEstado = '';                                   // '' | 'abriendo' | 'abierto' | 'error: …'
function vSimulador() {
  const est = simEstado.startsWith('error') ? `<p style="color:var(--critico)">${esc(simEstado.slice(7))}</p>` : simEstado === 'abriendo' ? '<p class="muted">Abriendo el simulador…</p>' : '';
  return tarjeta('Simulador de la pantalla · ICE-450-03 (fire-001)', `
    <p>Reproduce la pantalla del ESP32 de la 03 sin la máquina conectada. <b>Simulado</b>: QR de prueba y factura de muestra NO FISCAL, no cobra nada.
    <b>Real</b>: crea un cobro real de Mercado Pago en la caja de la 03 y la factura real; la máquina no recibe pulsos ni entrega hielo.</p>
    ${est}
    <div class="acc-maq"><button class="btn" data-sim-recargar>Volver a abrir</button> <button class="btn" data-sim-ventana>Abrir en otra ventana</button></div>`,
    { ancha: true, ayuda: 'Solo lo ve el fabricante. El simulador corre en el servidor de Polair y pide tu sesión del panel cada vez que se abre (la entrada dura 8 horas). Si el navegador bloquea la entrada dentro del panel, usá «Abrir en otra ventana».' });
}
async function ticketSimulador() {
  const u = fb?.auth?.currentUser;
  if (!u) throw new Error('Tu sesión del panel venció: volvé a entrar.');
  const r = await fetch(SIM_URL + '/puerta/ticket', { method: 'POST', headers: { Authorization: 'Bearer ' + await u.getIdToken() } });
  if (r.status === 403) throw new Error('Tu usuario no tiene permiso para el simulador.');
  if (!r.ok) throw new Error('El simulador no responde (código ' + r.status + ').');
  return (await r.json()).ticket;
}
async function abrirSimulador(forzar) {
  const caja = $('#simulador');
  if (DEMO) { caja.innerHTML = '<div class="card"><p class="muted">En la demo no está el simulador: se abre en el panel real, con el usuario del fabricante.</p></div>'; return; }
  if (!forzar && (simEstado === 'abriendo' || simEstado === 'abierto')) return;
  simEstado = 'abriendo';
  try {
    const t = await ticketSimulador();
    caja.innerHTML = `<iframe id="sim-iframe" title="Simulador de la pantalla" src="${SIM_URL}/puerta/entrar?t=${encodeURIComponent(t)}" style="width:100%;height:860px;border:1px solid var(--borde);border-radius:12px;background:#fff" allow="clipboard-write"></iframe>`;
    simEstado = 'abierto';
  } catch (e) { simEstado = 'error: ' + (e.message || 'No se pudo abrir'); caja.innerHTML = ''; }
  if (S.tab === 'simulador') { capturarUi(); $('#contenido').innerHTML = vSimulador(); compactarVista($('#contenido')); restaurarUi($('#contenido')); }
}
async function simuladorEnVentana() {
  const w = window.open('', '_blank');           // se abre ya (si no, el navegador lo bloquea por venir después de esperar)
  if (w) w.opener = null;
  try { const t = await ticketSimulador(); if (w) w.location = SIM_URL + '/puerta/entrar?t=' + encodeURIComponent(t); }
  catch (e) { if (w) w.close(); avisar(e.message || 'No se pudo abrir el simulador'); }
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
  $('#rango-txt').textContent = C.fechaTxt(r.desde) + (r.hasta - r.desde > C.DIA ? ' al ' + C.fechaTxt(r.hasta - 1) : '') + ' · hora de Argentina' + textoCorteInstalacion();
  const opciones = (sel, items, todos) => {
    const el = $(sel), val = el.value;
    el.innerHTML = `<option value="">${todos}</option>` + items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    el.value = items.some(([v]) => v === val) ? val : '';
  };
  const maqs = Object.values(S.maquinas);
  opciones('#f-sede', [...new Set(maqs.map(m => m.sede || 'Sin sede'))].sort().map(s => [s, s]), 'Todas las ubicaciones');
  const prods = new Map(); for (const v of todasVentas()) if (!S.elegida || v.maquina_id === S.elegida) prods.set(C.claveProducto(v), nomProd(v));
  opciones('#f-producto', [...prods].sort((a, b) => a[1].localeCompare(b[1], 'es', { numeric: true })), 'Todos los productos');
  // solo los medios que aparecen en las ventas cargadas de la selección (más el elegido, para no perderlo)
  const usados = new Set(todasVentas().filter(v => !S.elegida || v.maquina_id === S.elegida).map(v => v.medio));
  opciones('#f-medio', Object.entries(C.MEDIOS).filter(([k]) => usados.has(k) || k === S.f.medio), 'Todos los medios');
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
// Ficha de la pantalla ESP32 de esta máquina (PANTALLAS + cobro.equipo + lo que informó la placa).
function fichaEsp32(m) {
  const f = Fw.pantallaDeMaquina(m, Fw.PANTALLAS, S.fw.equipos);
  if (!f) return null;
  const c = f.confirmado;
  return {
    ...f,
    ultima_conexion_ms: msDe(f.ultima_conexion_ms),
    confirmado: c && typeof c === 'object' ? { ...c, ms: c.ms != null ? msDe(c.ms) : null } : null,
  };
}
// Cómo cobra, sumando el QR de Mercado Pago si la máquina tiene pantalla QR y el texto cargado no lo dice.
const cobroTxt = m => C.textoCobro(m, !!fichaEsp32(m));
function conexionCobro(m, tec) {
  const f = fichaEsp32(m);
  return C.textoConexionCobro(f && f.ultima_conexion_ms, tec || null, ahora());
}
function chipConexion(m) {
  const r = conexionCobro(m, C.tecCobro(m));
  if (r.origen === 'actividad') return chipActividad(r);
  return chipEstadoCx(r);
}
const chipActividad = act => act ? `<span class="chip c-sin_datos" title="Este sistema no informa su conexión. Última vez que ${esc(act.que)}: ${esc(C.fechaHoraTxt(act.ms, true))}">– ${esc(act.txt)}</span>`
  : '<span class="chip c-sin_datos">– Sin actividad registrada</span>';
const chipEstadoCx = c => `<span class="chip c-${c.clave}">${c.clave === 'en_linea' ? '●' : c.clave === 'fuera' ? '○' : '–'} ${esc(c.txt)}</span>`;
// Venta por QR frenada (máquina con la venta detenida): fila de la tarjeta «Pantalla QR» y aviso en Inicio.
function filaPausaQr(m, fila) {
  const p = C.pausaQr(m), rotulo = C.ventaQr(m)?.todas ? 'Venta por QR y tarjeta' : 'Venta por QR';
  if (!p) return '';
  if (!p.activa) return fila(rotulo, p.clave === 'sin_dato' ? '<span class="muted">' + esc(p.txt) + '</span>' : '<span class="chip h-ok">Habilitada</span>');
  return fila(rotulo, '<span class="chip h-aviso">' + esc(p.txt) + '</span>'
    + (p.desde ? ' <span class="muted">desde ' + C.fechaHoraTxt(p.desde) + '</span>' : '')
    + (p.cartel ? '<br><span class="muted">La pantalla muestra: «' + esc(p.cartel) + '»</span>' : ''));
}
// Ventas por QR en la solapa Estado: estado efectivo, causas y pausa manual (22/12/2026).
// El panel solo deja la orden (vending_comandos_qr, accion pausa_qr); la aplica el servidor (polair_panel_sync, pausa_qr.cjs),
// que cambia únicamente la pausa manual. Las señales de la máquina se muestran pero no se pueden editar desde acá.
const puedePausarQr = () => !esSimple() && (S.rol === 'admin' || S.rol === 'demo');
const ordenesPausaQr = id => [...S.comandosQr.values()].filter(c => (c.accion === 'pausa_qr' || c.accion === 'pausa_ventas') && c.maquina_id === id).sort((a, b) => b.ms - a.ms);
const enCursoPausaQr = c => !!c && (c.estado === 'pendiente' || c.estado === 'aplicando') && ahora() - c.ms < 5 * 60000;
function tarjetaVentaQr(m, titulo) {
  const v = C.ventaQr(m);
  if (!v) return '';
  return tarjeta(v.titulo + titulo, contenidoVentaQr(m, v), { ayuda: !v.manualHabilitada ? '' : v.todas
    ? 'La venta se frena si hay pausa manual, si falta hielo, si la máquina tiene la venta detenida o si no está disponible (apagada, bloqueada o sin conexión). Son causas separadas: reanudar quita solo la pausa manual. Vale para compras nuevas; lo que ya empezó sigue igual.'
    : 'La venta se frena si hay pausa manual, si falta hielo o si la máquina tiene la venta detenida. Son causas separadas: reanudar quita solo la pausa manual. Vale para compras nuevas; lo que ya está pagado se entrega igual.' });
}
function contenidoVentaQr(m, v) {
  const fila = (k, x) => `<dt>${k}</dt><dd>${x}</dd>`;
  const ult = ordenesPausaQr(m.id)[0], enviando = enCursoPausaQr(ult), man = v.manual;
  const chips = v.causas.length ? v.causas.map(c => `<span class="chip h-aviso">${esc(C.CAUSA_QR[c])}</span>`).join(' ') : '<span class="chip h-ok">Ventas activas</span>';
  let h = `<dl class="dl">
    ${fila(v.titulo, chips + (v.bloqueada && v.desde ? ` <span class="muted">frenadas desde ${C.fechaHoraTxt(v.desde)}</span>` : ''))}
    ${v.manualHabilitada ? fila('Pausa manual', (man.activa ? '<b>Activa</b>' + (man.motivo ? ' · ' + esc(man.motivo) : '') : 'No')) : ''}
    ${fila('Máquina', v.hielo.clave === 'ok' || v.hielo.clave === 'falta' || v.hielo.clave === 'detenida' ? esc(v.hielo.txt) : `<span class="muted">${esc(v.hielo.txt)}</span>`)}
    ${v.manualHabilitada ? fila('Último cambio a mano', man.ms ? `${C.fechaHoraTxt(man.ms, true)} · ${man.activa ? 'pausó' : 'reanudó'} ${esc(man.por || 'sin dato')}` : '<span class="muted">Todavía ninguno</span>') : ''}
    ${v.bloqueada && v.cartel ? fila('La pantalla muestra', '«' + esc(v.cartel) + '»') : ''}
  </dl>`;
  if (v.hielo.clave === 'no_conectado' || v.hielo.clave === 'sin_dato') h += `<p class="muted">No se sabe si hay hielo.${v.manualHabilitada ? ' El botón solo controla la pausa manual.' : ''}</p>`;
  if (!v.manualHabilitada) return h + '<p class="muted">La pausa manual todavía no está habilitada en esta máquina.</p>';
  if (puedePausarQr()) {
    h += `<div class="acc-maq"><button class="btn${man.activa ? ' primario' : ''}" data-pausa-qr="${esc(m.id)}" data-activa="${man.activa ? '0' : '1'}" ${enviando ? 'disabled' : ''}>${man.activa ? 'Reanudar' : 'Pausar'} ${v.ventas}</button></div>`;
    if (enviando) h += `<p class="muted">${ult.activa ? 'Pausando' : 'Reanudando'}… ${ahora() - ult.ms > 2 * 60000 ? 'El servidor todavía no tomó la orden: el estado no cambió.' : 'El servidor lo aplica en unos 15 segundos.'}</p>`;
    else if (ult && ahora() - ult.ms < C.DIA && ult.estado !== 'ok') h += `<p class="muted">Última orden (${ult.activa ? 'pausar' : 'reanudar'}, ${C.fechaHoraTxt(ult.ms, true)}): ${esc(ult.detalle || 'el servidor no la tomó, no se cambió nada')}</p>`;
  }
  return h;
}
function formPausaQr(id, activa) {
  const m = S.maquinas[id], v = C.ventaQr(m);
  if (!v || !v.manualHabilitada || !puedePausarQr()) return;
  const deMaquina = v.causas.filter(c => c !== 'pausa_manual').map(c => C.CAUSA_QR[c].toLowerCase());
  const minus = t => t.charAt(0).toLowerCase() + t.slice(1);
  const textoTodas = activa ? '<p>Se van a impedir las compras nuevas desde la pantalla, por QR y con tarjeta, hasta que las reanudes. Lo que ya se empezó a cobrar o a entregar sigue igual. Monedas y billetes no cambian.</p>'
    : deMaquina.length ? `<p>Se quita solo la pausa manual. <b>La venta va a seguir frenada:</b> ${esc(minus(v.hielo.txt))}. Se habilita sola cuando la máquina vuelva a vender.</p>`
      : '<p>Se quita la pausa manual y se vuelve a vender desde la pantalla.</p>';
  const texto = v.todas ? textoTodas : activa ? '<p>Se van a impedir las compras nuevas por QR en esta máquina hasta que las reanudes. Las compras ya pagadas se entregan igual, y monedas, billetes y tarjeta no cambian.</p>'
    : deMaquina.length ? `<p>Se quita solo la pausa manual. <b>La venta por QR va a seguir frenada</b> porque la máquina informa: ${esc(deMaquina.join(' y '))}. Se habilita sola cuando la máquina vuelva a vender.</p>`
      : v.hielo.clave === 'ok' ? '<p>Se quita la pausa manual y las compras por QR vuelven a estar disponibles.</p>'
        : `<p>Se quita la pausa manual y se vuelve a vender por QR. <b>No se sabe si hay hielo</b> (${esc(v.hielo.txt.charAt(0).toLowerCase() + v.hielo.txt.slice(1))}).</p>`;
  abrirModal(`<h2>${activa ? 'Pausar' : 'Reanudar'} ${v.ventas} · ${esc(nombreMaq(id))}</h2>
    <form id="form-pausa-qr" class="form" data-id="${esc(id)}" data-activa="${activa ? '1' : '0'}">
      <div style="grid-column:1/-1">${texto}</div>
      ${activa ? '<label style="grid-column:1/-1">Motivo (opcional)<input name="motivo" maxlength="120" autocomplete="off" placeholder="Limpieza, service, sin bolsas…"></label>' : ''}
      <div class="acc"><button type="submit" class="btn primario">${activa ? 'Pausar' : 'Reanudar'} ${v.ventas}</button> <button type="button" class="btn" data-cerrar>Cancelar</button></div><p class="form-msg"></p></form>`);
}
async function enviarPausaQr(id, activa, motivo) {
  if (!puedePausarQr()) throw new Error('Tu acceso no permite pausar ni reanudar las ventas.');
  if (DEMO) {                                          // en la demo se ve el efecto, pero no se guarda nada
    const p = S.maquinas[id].qr_pausa; p.control.pausaManual = { activa, motivo, updatedAt: ahora(), updatedBy: 'demo' };
    if (!C.ventaQr(S.maquinas[id]).bloqueada) Object.assign(p, { titulo: '', detalle: '', desde_ms: null });
    else { p.desde_ms = p.desde_ms || ahora(); [p.titulo, p.detalle] = activa ? [C.ventaQr(S.maquinas[id]).todas ? 'Ventas pausadas' : 'Venta por QR pausada', 'Vuelva en otro momento'] : ['Falta hielo', 'Vuelva en 30 minutos']; }
    avisar('Demo: el cambio se ve acá pero no se guarda.'); pedirRender(); return;
  }
  exigirNoSimple('pausa_qr');
  const { collection, addDoc } = fb.fs;
  // la 06 (Point Smart) tiene su propia lista de órdenes: la atiende polair_point_06_panel, no el servicio de la 03 y la 07
  const point = C.ventaQr(S.maquinas[id])?.todas === true;
  await addDoc(collection(fb.db, point ? 'vending_comandos_point' : 'vending_comandos_qr'), { maquina_id: id, accion: point ? 'pausa_ventas' : 'pausa_qr', activa, motivo,
    quien: String(S.email || '').toLowerCase(), uid: S.uid, ms: ahora(), estado: 'pendiente' });
  auditar('pausa_qr', { maquina_id: id, activa, motivo }).catch(() => {});
  avisar((activa ? 'Pausa' : 'Reanudación') + ' enviada. Se aplica en unos 15 segundos.');
}
function chipPausaQr(m) {
  const p = C.pausaQr(m);
  return p && p.activa ? ` <span class="chip h-aviso">${C.ventaQr(m).todas ? 'Ventas frenadas' : 'QR frenado'}</span>` : '';
}
function chipCobroQr(m, qr) {
  const r = conexionCobro(m, qr);
  if (r.origen === 'esp32') return chipEstadoCx(r);
  if (r.origen === 'actividad') return chipActividad(r);
  return chipActividad(null);
}
function etiquetaCobro(m, qr) {
  if (qr) return qr.sistema || ('QR ' + qr.equipo);
  if (C.tieneCobroAparte(m)) return C.sistemaCobro(m);
  const f = fichaEsp32(m);
  return f && f.equipo ? 'QR ' + f.equipo : 'QR del ESP32';
}
function notaActividad(act) {
  if (!act || act.ms == null) return '';
  return `<br><span class="muted">Última actividad: ${C.fechaHoraTxt(act.ms, true)}${act.que ? ` (${esc(act.que)})` : ''}</span>`;
}
// Con el latido de la pantalla: fecha de la última conexión y el estado. La actividad de cobros queda como dato secundario.
function filaConexionEsp32(etiqueta, r, act) {
  const estado = r.clave === 'en_linea' ? 'En línea' : r.txt;
  return `<dt>${etiqueta}</dt><dd>${C.fechaHoraTxt(r.ms, true)} <span class="muted">· ${esc(estado)}</span>${notaActividad(act)}</dd>`;
}
// Una línea por sistema, con su nombre, para que se vea qué está conectado y qué no:
//  Cobro (QR del ESP32 / Point Smart) y Máquina (placa PukuiCloud: conexión y estado).
function lineasSistemas(m) {
  let h = '';
  if (C.tieneCobroAparte(m)) h += `<span class="sis"><span class="sis-n">Cobro <span class="muted">(${esc(C.sistemaCobro(m))})</span></span>${chipConexion(m)}${chipPausaQr(m)}</span>`;
  const qr = C.cobroQrHielo(m);
  const espSuelto = !qr && !C.tieneCobroAparte(m) && conexionCobro(m, null).origen === 'esp32';
  if (qr || espSuelto) h += `<span class="sis"><span class="sis-n">Cobro <span class="muted">(${esc(etiquetaCobro(m, qr))})</span></span>${chipCobroQr(m, qr)}${chipPausaQr(m)}</span>`;
  if (C.esHielo(m)) h += `<span class="sis"><span class="sis-n">Máquina <span class="muted">(placa PukuiCloud)</span></span>${chipEstadoCx(C.estadoConexionMaquina(m, ahora()))}${chipHielo(m)}</span>`;
  return h;
}
function filaContactoMaquina(m) {
  const t = C.datosConexionMaquina(m) || {};
  return `<dt>Último contacto de la máquina</dt><dd>${t.ultimo_contacto_ms ? C.fechaHoraTxt(t.ultimo_contacto_ms, true) : t.servidor_visto_ms ? 'Todavía no respondió al servidor' : 'Sin datos de conexión'}</dd>`;
}
function filaActividadCobro(etiqueta, act, aviso) {
  return `<dt>${etiqueta}</dt><dd>${act && act.ms != null ? C.fechaHoraTxt(act.ms, true) + (act.que ? ` <span class="muted">(${esc(act.que)})</span>` : '') : 'Sin actividad registrada'}<br><span class="muted">${aviso}</span></dd>`;
}
// fila "Última conexión" si la pantalla avisa, o "Última actividad" si todavía no informa su conexión
function filaContacto(m) {
  if (!C.tieneCobroAparte(m)) {
    const qr = C.cobroQrHielo(m);
    const r = conexionCobro(m, qr);
    const filaQr = r.origen === 'esp32'
      ? filaConexionEsp32(`Última conexión del cobro (${esc(etiquetaCobro(m, qr))})`, r, qr && C.ultimaActividadDe(qr, ahora()))
      : (qr ? filaActividadCobro(`Última actividad del cobro (${esc(etiquetaCobro(m, qr))})`, r.origen === 'actividad' ? r : null, 'La pantalla QR no informa su conexión: es la última vez que hizo algo.') : '');
    return filaQr + filaContactoMaquina(m);
  }
  const t = C.tecCobro(m) || {}, r = conexionCobro(m, t), q = C.esHielo(m) ? ' del cobro' : '';
  if (r.origen === 'esp32') return filaConexionEsp32('Última conexión' + q, r, C.ultimaActividad(m, ahora())) + (C.esHielo(m) ? filaContactoMaquina(m) : '');
  const fila = r.origen === 'actividad'
    ? filaActividadCobro('Última actividad' + q, r, 'El sistema de cobro no informa su conexión: es la última vez que hizo algo.')
    : `<dt>Último contacto${q}</dt><dd>${t.ultimo_contacto_ms ? C.fechaHoraTxt(t.ultimo_contacto_ms, true) : 'Sin datos de conexión'}</dd>`;
  return fila + (C.esHielo(m) ? filaContactoMaquina(m) : '');
}
// Programa de la máquina: solo el fabricante. La versión es la que confirmó la placa; si no hay, la cargada a mano.
function programaVisible(m) {
  if (!vePrograma()) return null;
  return Fw.textoProgramaVisible(m, fichaEsp32(m), ms => C.fechaTxt(msDe(ms)));
}
function htmlProgramaSelector(m) {
  const p = programaVisible(m);
  if (!p || !p.visible) return '';
  return `<span class="muted">${esc(p.programa)} ${esc(p.ver || (C.esHielo(m) ? '' : 's/d'))}</span>`;
}
function htmlProgramaInicio(m) {
  const p = programaVisible(m);
  if (!p) return '';
  return `<dt>Programa</dt><dd>${esc(p.programa || 'Sin dato')} ${esc(p.ver)}${p.nota ? ' · ' + esc(p.nota) : ''}</dd>`;
}
function htmlProgramaFicha(m) {
  const p = programaVisible(m);
  if (!p) return '';
  return `<dt>Programa de la máquina</dt><dd><b>${esc(p.programa || 'Sin dato')}</b>${p.ver ? ' ' + esc(p.ver) : ''}${p.nota ? ` <span class="muted">(${esc(p.nota)})</span>` : ''}</dd>`;
}
// Ficha de una máquina con cobro Point Smart propio (la 06): pantalla, OTA, pagos, disponibilidad, entregas y facturas.
function seccionPoint(m) {
  const c = C.cobroPoint(m);
  if (!c) return '';
  const fila = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`, t0 = ahora(), f = fichaEsp32(m), cx = C.estadoConexionEsp32(f && f.ultima_conexion_ms, t0), v = C.ventaQr(m);
  const chip = (cls, t) => `<span class="chip ${cls}">${esc(t)}</span>`;
  const viejo = !c.servidor_visto_ms || t0 - c.servidor_visto_ms > 12 * 60000;
  const venta = x => `<li>${C.fechaHoraTxt(x.ms)} · ${esc(x.producto || '')} · ${pesos(x.monto)} · ${x.medio === 'tarjeta' ? 'tarjeta' : 'QR'}`;
  const pend = c.entregas_pendientes || [], rev = c.para_revisar || [];
  let h = `<h3>Pantalla y cobro (Point Smart)</h3>${viejo ? `<p class="muted">El servidor de cobro no manda datos desde ${c.servidor_visto_ms ? C.fechaHoraTxt(c.servidor_visto_ms, true) : 'hace rato'}: lo de abajo puede estar viejo.</p>` : ''}<dl class="dl ficha">
    ${fila('Pantalla', esc(c.equipo))}
    ${vePrograma() ? fila('Versión confirmada', f?.confirmado?.version ? `<b>${esc(f.confirmado.version)}</b> <span class="muted">${esc(f.confirmado.programa || '')} · revisión ${esc(f.confirmado.release ?? '?')} · la informó la placa</span>` : '<span class="muted">La placa todavía no la informó</span>') : ''}
    ${fila('Última conexión', cx ? C.fechaHoraTxt(cx.ms, true) : 'Sin aviso todavía')}
    ${fila('Wi-Fi', cx ? chipEstadoCx({ ...cx, txt: cx.clave === 'en_linea' ? 'Conectada' : cx.txt }) + ' <span class="muted">según el aviso de cada 5 min; la pantalla no informa la señal</span>' : '<span class="muted">Sin dato</span>')}
    ${verFirmware() ? fila('Actualización a distancia', estadoOta(c.equipo)) : ''}
    ${C.estadoMedios(m).map(x => fila('Pagos · ' + x.nombre, chip(x.clave === 'ok' ? 'h-ok' : x.clave === 'falla' ? 'h-falla' : 'h-sin', x.txt) + (x.porque ? ' ' + esc(x.porque) : '')
      + `<br><span class="muted">${x.ultimo_ms ? 'último intento ' + C.fechaHoraTxt(x.ultimo_ms, true) : 'sin intentos'}${x.pago_ms ? ' · último pago ' + C.fechaHoraTxt(x.pago_ms, true) : ' · sin pagos'}</span>`)).join('')}
    ${v ? fila('Disponibilidad para vender', (v.bloqueada ? chip('h-aviso', 'Frenada') : chip('h-ok', 'Disponible')) + ` <span class="muted">${esc(v.hielo.txt)}</span>`) : ''}
    ${fila('Factura en la pantalla', c.factura_qr ? 'Activada' : 'Desactivada')}
    ${fila('Entregas pendientes', pend.length ? `<ul class="fw-hist">${pend.map(x => venta(x) + (x.demorada ? ' ' + chip('h-falla', 'Demorada') : '') + '</li>').join('')}</ul>` : 'Ninguna')}
    ${fila('Para revisar', rev.length ? `<ul class="fw-hist">${rev.map(x => venta(x) + `<br><b>${esc(C.ESTADO_REVISAR[x.estado] || x.estado)}</b>${x.order_id ? ` <span class="muted">${esc(x.order_id)}</span>` : ''}</li>`).join('')}</ul>` : 'Nada')}
  </dl>`;
  if (v) h += '<h3>Ventas desde la pantalla</h3>' + contenidoVentaQr(m, v);
  if (S.verDinero) {
    const fs = [...S.facturas.values()].filter(x => x.maquina_id === m.id).sort((a, b) => (b.venta_ms || b.emitida_ms || 0) - (a.venta_ms || a.emitida_ms || 0));
    h += '<h3>Facturas de sus ventas</h3>' + (fs.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Venta</th><th>Comprobante</th><th class="num">Total</th><th>Estado</th><th></th></tr></thead><tbody>${fs.slice(0, 5).map(x => `<tr><td>${x.venta_ms ? C.fechaHoraTxt(x.venta_ms) : esc(Fa.fechaFactura(x.fecha))}</td><td>${esc(Fa.tipoTxt(x))}<br><span class="muted">${esc(x.numero || '—')}</span></td><td class="num">${x.total == null ? '—' : (Fa.esNC(x) ? '− ' : '') + pesos(x.total)}</td><td>${esc(Fa.ESTADOS[x.estado] || x.estado || '')}</td>
      <td>${Fa.vigente(x) || x.estado === 'anulada' ? `<a href="${esc(DEMO ? origenPanel() + '/factura/?demo=1' : Fa.linkFactura(origenPanel(), x, S.facturasPrueba) + '&p=1')}" target="_blank" rel="noopener">Ver</a>` : ''}</td></tr>`).join('')}</tbody></table></div>${fs.length > 5 ? `<p class="muted">Se ven las últimas 5 de ${fs.length}. Todas están en <button class="btn-link" data-tab="facturas">Facturas</button>.</p>` : ''}` : '<p class="muted">Todavía no tiene facturas.</p>');
  }
  return h;
}
// Orden de actualización en curso, o la última, y si hay un programa nuevo para mandar.
function estadoOta(equipo) {
  const f = fichasFirmware().find(x => x.equipo === equipo);
  if (!f) return '<span class="muted">Sin dato</span>';
  const o = f.orden || f.ordenes[0], e = o && (Fw.ESTADOS_ORDEN[o.estado] || { txt: o.estado, cls: 'h-sin' });
  const nueva = !f.orden && Fw.compilacionesPara([...S.fw.catalogo.values()], equipo, f).find(x => !x.motivo);
  return (f.orden ? '' : nueva ? `Hay una versión para mandar: ${esc(nueva.paquete.version)}. ` : 'Sin actualizaciones pendientes. ')
    + (o ? `<br><span class="muted">${f.orden ? 'En curso' : 'Última orden'}: ${esc(nombrePaquete(S.fw.catalogo.get(o.paquete)))} · ${fechaHora(o.creado_ms)}</span> ${chipFw(e)}` : '')
    + ' <button class="btn-link" data-tab="actualizaciones">Ver pantallas y programas</button>';
}
function textoPulsos(v) {
  if (v.origen === 'pukuicloud') return `<span class="muted">${v.kg != null ? numFmt.format(v.kg) + ' kg pesados' : 'Sin dato'}</span>`;
  return v.estado_entrega === 'no_corresponde' ? '<span class="muted">—</span>' : `<span class="muted">${esc(C.ESTADO_ENTREGA[v.estado_entrega] || 'Sin dato')}</span>`;
}
function tablaVentas(lista, { max = 50, conMaquina = !S.elegida && Object.keys(S.maquinas).length > 1 } = {}) {
  if (!lista.length) return '<div class="vacio">Sin ventas para mostrar</div>';
  const ord = [...lista].sort((a, b) => b.fecha_ms - a.fecha_ms);
  const simple = esSimple();
  const hielo = ord.filter(v => v.origen === 'pukuicloud').length, colEntrega = !hielo ? 'Pulsos' : hielo === ord.length ? 'Entrega' : 'Pulsos / entrega';
  const pie = ord.length > max ? `<div class="muted pie">Mostrando ${max} de ${ord.length}${simple ? '' : '. La exportación incluye todas'}.</div>` : '';
  const filas = ord.slice(0, max).map(v => {
    const noPago = C.pagoSimple(v).clave === 'no';
    return `<tr class="fila${noPago ? ' tenue' : ''}" data-venta="${esc(v.id)}" tabindex="0">
      <td>${C.fechaTxt(v.fecha_ms).slice(0, 5)} ${C.horaTxt(v.fecha_ms)}</td>${conMaquina ? `<td>${esc(nombreMaq(v.maquina_id))}</td>` : ''}
      <td>${esc(nomProd(v))}${v.prueba ? ' <span class="chip prueba">Prueba</span>' : ''}</td>
      <td class="num">${pesos(v.monto)}${v.devuelto ? `<br><span class="muted">− ${pesos(v.devuelto)} devuelto</span>` : ''}</td>
      <td>${esc(medioTxt(v))}</td><td>${chipPago(v)}</td>${simple ? '' : `<td>${textoPulsos(v)}</td>`}</tr>`;
  }).join('');
  return `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Hora</th>${conMaquina ? '<th>Máquina</th>' : ''}<th>Producto</th><th class="num">Importe</th><th>Medio</th><th>Pago</th>${simple ? '' : `<th>${colEntrega}</th>`}</tr></thead><tbody>
  ${filas}</tbody></table></div>${pie}`;
}
// ---------- máquinas de hielo ----------
const ESTADO_HIELO_VIEJO_MS = 15 * 60000;
// Resumen del estado que informó la máquina: "Funcionando" o lo que le pasa, sin marcas de urgencia.
function resumenHielo(m) {
  const h = m.hielo;
  if (!h || !h.estado_valido) return { clave: 'sin', txt: 'Estado sin leer todavía', partes: [] };
  const fallas = (h.alertas || []).filter(a => a.tipo === 'falla'), avisos = (h.alertas || []).filter(a => a.tipo !== 'falla');
  const viejo = ahora() - (h.estado_ms || 0) > ESTADO_HIELO_VIEJO_MS;
  const partes = [...fallas, ...avisos].map(a => C.nombreClaro(a.label));
  return { clave: fallas.length ? 'falla' : avisos.length ? 'aviso' : 'ok', txt: partes.length ? partes.join(' · ') : 'Funcionando', partes, viejo };
}
function chipHielo(m) {
  const r = resumenHielo(m);
  return `<span class="chip h-${r.clave}">${esc(r.txt)}</span>${r.viejo ? ` <span class="muted">(leído el ${C.fechaHoraTxt(m.hielo.estado_ms)})</span>` : ''}`;
}
const CONFIG_HIELO = { p1: 'Fecha del sistema', p2: 'Hora del sistema', p3: 'Encendido del cartel', p4: 'Apagado del cartel', p5: 'Bolsas cargadas',
  p8: 'Retardo de caída de bolsa (s)', p9: 'Tiempo de sellado (s)', p11: 'Valor del pulso de moneda', p12: 'Valor del pulso de billete',
  p13: 'Descuento previo de tarjeta IC', p14: 'Valor del vuelto', p15: 'Canal / cantidad de hielo', p16: 'Precio / peso (AD)' };
// Mismo orden que la pantalla "Remote Control" de la app de la máquina (rojo = apagar y bloquear).
const CONTROLES_HIELO = [
  { dato: '1', txt: 'Encender' }, { dato: '2', txt: 'Apagar', pregunta: true, rojo: true },
  { dato: '3', txt: 'Reiniciar el sistema de venta', pregunta: true }, { dato: '4', txt: 'Bloquear la máquina', pregunta: true, rojo: true, clave: true },
  { dato: '5', txt: 'Desbloquear la máquina', clave: true }, { dato: '6', txt: 'Reiniciar la fabricación de hielo', pregunta: true },
  { dato: '7', txt: 'Abrir la puerta de carga de hielo', pregunta: true },
];
// Mismo orden que la pantalla "Device Status" de la app. Cada dígito: [texto si 1, clase si 1, texto si 0, clase si 0].
const SI = ['Sí', 'on', 'No', 'off'], FALLA = ['Falla', 'alarma', 'Normal', 'off'], AVISO = ['Sí', 'aviso', 'No', 'off'];
const ESTADO_APP_HIELO = [
  ['S1', 'Encendida', ['Encendida', 'on', 'Apagada', 'alarma']], ['S2', 'Venta detenida', ['Detenida', 'aviso', 'No', 'off']],
  ['S3', 'En uso (vendiendo)', SI], ['S4', 'Fabricando hielo', SI], ['S5', 'Depósito de hielo lleno', SI],
  ['S6', 'Falta hielo', AVISO], ['S7', 'Falta bolsa o error de bolsa', AVISO], ['S8', 'Presión de empaque', FALLA],
  ['S9', 'Error de fabricación de hielo', FALLA], ['S10', 'Demora en la carga de agua', FALLA], ['S11', 'Error de nivel de agua', FALLA],
  ['S12', 'Error de alta presión', FALLA], ['S13', 'Baja presión de agua', FALLA], ['S14', 'Bloqueo', ['Bloqueada', 'aviso', 'Desbloqueada', 'off']],
  ['S15', 'Rociado', SI], ['S16', 'Puerta', ['Cerrada', 'off', 'Abierta', 'aviso']], ['S17', 'Balanza', FALLA],
];
// ph0, ph1 y ph2 del bloque de ajustes: la app de Pukui no los muestra. Comparando con la pantalla Setting de la placa
// (planilla vending-cashier-parametros, 01/12/2026): ph0 = Weight(unit), ph1 = Selection type de cada canal, ph2 = Bags type.
// Los ajustes leídos antes del servidor del 03/12 traen solo ph0/ph1/ph2: acá se completan los nombres.
function cfAjustes(cf) {
  const ph1 = Array.isArray(cf.ph1) ? cf.ph1 : [];
  // tipo: 1 = bolsa, 2 = granel, 0 = sin uso. seleccion queda como la mandó la placa (es lo que se vuelve a escribir)
  return { ...cf, unidad_peso: cf.unidad_peso ?? cf.ph0, tipo_bolsa: cf.tipo_bolsa ?? cf.ph2,
    canales: (cf.canales || []).map((c, i) => { const x = { ...c, seleccion: c.seleccion ?? ph1[i] }; return { ...x, tipo: tipoCanal(x) }; }) };
}
const SELECCION_TXT = { 0: 'Granel o sin uso', 1: 'Bolsa', 2: 'Granel' };
const tipoCanalTxt = c => c.seleccion == null ? 'Sin dato' : ({ 0: 'Sin uso', 1: 'Bolsa', 2: 'Granel' }[c.tipo] || 'Código ' + c.seleccion);
const unidadTxt = v => v == null ? null : String(v) + (Number(v) === 1 ? ' (KG)' : '');
// Mismo orden que la pantalla "Function Settings" de la app, más lo que la app no muestra (tipo de bolsa y unidad).
function filasAjustesHielo(c) {
  return [['Encendido de la luz', c.luz_on], ['Apagado de la luz', c.luz_off], ['Pulso de moneda', c.pulso_moneda], ['Pulso de billete', c.pulso_billete],
    ['Descuento previo tarjeta IC', c.tarjeta_ic], ['Valor del vuelto', c.vuelto], ['Retardo de caída de bolsa', c.retardo_bolsa], ['Tiempo de sellado', c.sellado],
    ['Cantidad de bolsas', c.bolsas], ['Tipo de bolsa (Bags type)', c.tipo_bolsa], ['Unidad de peso (Weight unit)', unidadTxt(c.unidad_peso)]];
}
const ESTADO_PRECIOS_QR = { pendiente: 'Esperando al servidor', aplicando: 'Guardando', ok: 'Aplicado', rechazado: 'No se cambió', vencido: 'No se cambió (llegó tarde)', error: 'Error' };
// Cambio de precios del QR desde el panel: solo la máquina que cobra con el QR de Firebase (Vending 1) y solo el admin.
const esQrFirebase = m => !!m && (m.id === 'VENDING-1' || !!m.precios_qr);
function bloquePreciosQr(m) {
  const pq = m.precios_qr;
  let h = pq ? `<p class="muted">Precios guardados en Firebase QR · versión ${pq.version} · ${pesos(pq.valor_pulso)} por pulso. La pantalla los vuelve a leer antes de cada compra.</p>` : '';
  if (S.rol !== 'admin' && S.rol !== 'demo') return h;
  h += `<div class="acc-maq"><button class="btn primario" data-precios-qr="${esc(m.id)}" ${pq ? '' : 'disabled title="Todavía no se leyeron los precios de Firebase"'}>Cambiar precios del QR</button></div>`;
  const cmds = [...S.comandosQr.values()].filter(c => c.accion !== 'pausa_qr' && c.accion !== 'pausa_ventas' && c.maquina_id === m.id && !esPuesta(c.ms, m.id)).sort((a, b) => b.ms - a.ms).slice(0, 5);
  const txt = p => C.PRODUCTOS_QR.map(([k, t]) => t + ' ' + pesos(p?.[k])).join(' · ');
  if (cmds.length) h += `<h3>Últimos cambios de precios</h3><div class="tabla-scroll"><table class="tabla"><thead><tr><th>Cuándo</th><th>Precios pedidos</th><th>Quién</th><th>Resultado</th></tr></thead><tbody>${cmds.map(c => {
    const demorado = c.estado === 'pendiente' && ahora() - c.ms > 2 * 60000 ? ' · el servidor todavía no la tomó' : '';
    return `<tr><td>${C.fechaHoraTxt(c.ms, true)}</td><td>${esc(txt(c.precios))}</td><td>${esc(c.quien || '')}</td><td><span class="chip cmd-${esc(c.estado)}">${esc(ESTADO_PRECIOS_QR[c.estado] || c.estado)}</span>${c.detalle || demorado ? `<br><span class="muted">${esc((c.detalle || '') + demorado)}</span>` : ''}</td></tr>`;
  }).join('')}</tbody></table></div>`;
  return h;
}
function formPreciosQr(id) {
  const m = S.maquinas[id] || {}, pq = m.precios_qr;
  if (!pq) return avisar('Todavía no se leyeron los precios de Firebase para esta máquina.');
  abrirModal(`<h2>Precios del QR · ${esc(nombreMaq(id))}</h2>
    <form id="form-precios-qr" class="form" data-id="${esc(id)}" data-version="${pq.version}" data-vp="${pq.valor_pulso}">
      ${C.PRODUCTOS_QR.map(([k, t]) => `<label>${t}<input name="${k}" type="number" min="100" max="1000000" step="100" required value="${esc(pq[k] ?? '')}"><span class="muted pqr" data-pqr="${k}"></span></label>`).join('')}
      <p class="ayuda" style="grid-column:1/-1">Valor por pulso: ${pesos(pq.valor_pulso)} (se cambia en la pantalla de la máquina). Cada precio tiene que ser múltiplo de $100 y dar de 1 a 100 pulsos.
        El cambio vale desde la próxima compra; si en ese momento hay una compra en curso, no se cambia nada y lo volvés a enviar.</p>
      <div class="acc"><button class="btn primario">Enviar precios</button> <button type="button" class="btn" data-cerrar>Cancelar</button></div><p class="form-msg"></p></form>`);
  pulsosPreciosQr($('#form-precios-qr'));
}
const leerPreciosQr = f => Object.fromEntries(C.PRODUCTOS_QR.map(([k]) => { const v = String(f.elements[k].value).trim(); return [k, v === '' ? null : Number(v)]; }));
function pulsosPreciosQr(f) {
  const vp = Number(f.dataset.vp), p = leerPreciosQr(f);
  for (const [k] of C.PRODUCTOS_QR) {
    const a = p[k], n = Math.floor(a / vp), el = f.querySelector(`[data-pqr="${k}"]`);
    el.textContent = !Number.isFinite(a) || a <= 0 ? '' : n + (n === 1 ? ' pulso' : ' pulsos') + (a - n * vp ? ` · sobran ${pesosFmt.format(a - n * vp)}` : '');
  }
}
const ESTADO_COMANDO = { pendiente: 'Esperando al servidor', enviando: 'Enviado a la máquina', ok: 'Confirmado por la máquina', error: 'La máquina respondió con error',
  sin_respuesta: 'La máquina no confirmó', vencido: 'No se envió (llegó tarde)', rechazado: 'Rechazado por el servidor' };
// Un reinicio corta la placa y a veces no llega a contestar: si después se reconectó o volvió sin la falla, se hizo.
function resultadoComando(c) {
  const ef = C.efectoReinicio(c, estadosDe(c.maquina_id));
  if (ef) return `<span class="chip ${ef.sigue ? 'h-aviso' : 'cmd-ok'}">${ef.sigue ? 'Hecho, pero sigue la falla' : 'Confirmado por el resultado'}</span> <span class="muted">${esc(ef.txt)}</span>`;
  return `<span class="chip cmd-${esc(c.estado)}">${esc(ESTADO_COMANDO[c.estado] || c.estado)}</span>${c.detalle ? ` <span class="muted">${esc(c.detalle)}</span>` : ''}`;
}
const textoComando = c => c.accion === 'control' ? (CONTROLES_HIELO.find(x => x.dato === c.dato)?.txt || 'Control ' + c.dato)
  : c.accion === 'remoto' ? 'Entregar hielo sin cobro (' + nombreCanal(S.maquinas[c.maquina_id], c.canal) + ')' : c.accion === 'actualizar' ? 'Actualizar los datos'
  : c.accion === 'ajustes' ? 'Cambiar ajustes: ' + Object.keys(c.cambios || {}).map(k => etqAjuste(k, S.maquinas[c.maquina_id])).join(', ') : c.accion;

// Ajustes que se pueden cambiar desde el panel (mismas claves que el servidor polair-hielo, src/mapeo.js AJUSTES_HIELO).
const AJ_GENERALES = [['luz_on', 'Encendido de la luz', 'hora'], ['luz_off', 'Apagado de la luz', 'hora'],
  ['pulso_moneda', 'Pulso de moneda', 'cent'], ['pulso_billete', 'Pulso de billete', 'cent'], ['tarjeta_ic', 'Descuento previo tarjeta IC', 'cent'],
  ['vuelto', 'Valor del vuelto', 'cent'], ['retardo_bolsa', 'Retardo de caída de bolsa', 'entero'], ['sellado', 'Tiempo de sellado', 'entero'],
  ['bolsas', 'Cantidad de bolsas', 'entero'], ['tipo_bolsa', 'Tipo de bolsa (Bags type)', 'entero'], ['unidad_peso', 'Unidad de peso (Weight unit, 1 = KG)', 'entero']];
const AJ_CANAL = [['seleccion', 'tipo de venta', 'entero'], ['cantidad', 'cantidad (kg)', 'cent'], ['precio', 'precio', 'cent'], ['peso_ad', 'peso (AD)', 'entero']];
function etqAjuste(k, maquina) {
  const g = AJ_GENERALES.find(x => x[0] === k); if (g) return g[1];
  const m = k.match(/^c(\d+)_(.+)$/), c = m && AJ_CANAL.find(x => x[0] === m[2]);
  return c ? nombreCanal(maquina, m[1], 'tecnico') + ' ' + c[1] : k;
}
// Valor escrito -> forma normal ('07:05', '500.00', '42'); vacío = null. Lanza un error si no es válido.
function normAjuste(tipo, v, etq) {
  const s = String(v ?? '').trim().replace(',', '.');
  if (s === '') return null;
  if (tipo === 'hora') {
    const m = s.match(/^(\d{1,2}):(\d{2})$/);
    if (!m || +m[1] > 23 || +m[2] > 59) throw new Error(etq + ': poné la hora como HH:MM');
    return m[1].padStart(2, '0') + ':' + m[2];
  }
  if (tipo === 'entero') { if (!/^\d+$/.test(s)) throw new Error(etq + ': tiene que ser un número entero'); return String(Number(s)); }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error(etq + ': número con hasta 2 decimales'); return Number(s).toFixed(2);
}
function valoresAjustes(cf0) {                           // { clave: [tipo, etiqueta, valor actual normalizado] }
  const out = {}, cf = cfAjustes(cf0), maq = { hielo: { config: cf } };
  for (const [k, etq, tipo] of AJ_GENERALES) out[k] = [tipo, etq, normAjuste(tipo, cf[k], etq)];
  for (const c of cf.canales || []) for (const [k, etq, tipo] of AJ_CANAL) out[`c${c.canal}_${k}`] = [tipo, nombreCanal(maq, c.canal, 'tecnico') + ' ' + etq, normAjuste(tipo, c[k], etq)];
  return out;
}
// Igual, pero las bolsas salen del estado que la máquina manda cada minuto: los ajustes se releen cada 6 h y la máquina
// descuenta una bolsa por venta, así que el número de los ajustes puede estar muy atrasado (12/12/2026: mostraba 40 con 18 reales).
function valoresAjustesMaq(m) {
  const hl = m?.hielo || {}, val = valoresAjustes(hl.config || {});
  if (val.bolsas && bolsasEnVivo(m) != null) val.bolsas = [val.bolsas[0], val.bolsas[1], String(hl.bolsas)];
  return val;
}
function bolsasEnVivo(m) {
  const hl = m?.hielo || {};
  return hl.bolsas != null && Number.isFinite(Number(hl.bolsas)) && (hl.estado_ms || 0) >= (hl.config_ms || 0) ? Number(hl.bolsas) : null;
}

// Canales en uso arriba (con un producto cargado, en bolsa o a granel). Los que nadie cargó van en un desplegable cerrado, que el redibujado recuerda si se abrió.
function bloqueCanales(id, canales, fila, { form = false } = {}) {
  const uso = [], sin = [];
  for (const c of canales || []) (c.seleccion != null && c.tipo === 0 ? sin : uso).push(c);
  const cls = form ? 'tabla tabla-aj' : 'tabla tabla-canales';
  const head = `<thead><tr><th>Canal</th><th>Tipo de venta</th><th class="num">Cantidad (kg)</th><th class="num">Precio</th><th class="num">Peso (AD)</th></tr></thead>`;
  const tabla = lista => `<div class="tabla-scroll"><table class="${cls}">${head}<tbody>${lista.map(fila).join('')}</tbody></table></div>`;
  let h = uso.length ? tabla(uso) : '';
  if (sin.length) {
    const persist = (form ? 'canales-sin-uso-form-' : 'canales-sin-uso-') + id;
    h += `<details class="canales" data-persist="${esc(persist)}"><summary>Canales sin uso (${sin.length})</summary>${tabla(sin)}</details>`;
  }
  return h;
}
function htmlRemoto(m) {
  const canales = (cfAjustes(m.hielo?.config || {}).canales || []).filter(c => c.tipo > 0);
  if (!canales.length) return `<div class="app-fila verde remoto"><span class="et">Hielo remoto (sin cobro)</span><span class="val">Sin canales en uso</span></div>`;
  const opts = canales.map(c => `<option value="${c.canal}">${esc(nombreCanal(m, c.canal))}</option>`).join('');
  return `<div class="app-fila verde remoto"><span class="et">Hielo remoto (sin cobro)</span>
    <span class="val par"><select id="canal-${esc(m.id)}" aria-label="Producto a entregar">${opts}</select><button class="btn-app" data-remoto="${esc(m.id)}">▶</button></span></div>`;
}

function tarjeta(titulo, cuerpo, { ayuda = '', ancha = false, extra = '', clase = '' } = {}) {
  return `<section class="card${ancha ? ' ancha' : ''}${clase ? ' ' + clase : ''}"><div class="card-h"><h2>${esc(titulo)}</h2>${extra}</div>${ayuda ? `<p class="ayuda cab">${ayuda}</p>` : ''}${cuerpo}</section>`;
}
const COLOR_ESTADO_STOCK = { marcha: 'marcha', lleno: 'lleno', falla: 'falla', parada: 'parada', sin_conexion: 'sin_conexion', sin_dato: 'sin_dato' };
function tarjetaNubeFallos(m, r, varias) {
  const titulo = 'Fallos según horario y temperatura' + (varias ? ' · ' + (m.nombre || m.id) : '');
  const desde = C.desdeOperacion(r.desde, corteDe(m.id));
  const fallas = eventosDe(m.id).filter(e => (e.nivel === 'falla' || C.esFallaVenta(e)) && C.enRango(e.ms, desde, r.hasta));
  const ayuda = 'Cada punto es un fallo de la máquina, con el color de su tipo. Tocá un tipo para verlo solo, o «Todas» para verlas juntas. El eje horizontal es la hora del día (0 a 24) y el vertical, la temperatura ambiente de esa hora en la localidad. La máquina no informa su propia temperatura: se usa la misma serie horaria que la gráfica de stock.';
  if (!fallas.length) return tarjeta(titulo, '<div class="vacio">Esta máquina no tiene fallos registrados en el período.</div>', { ancha: true, ayuda });
  const ubi = C.ubicacionClimaStock(m);
  if (!ubi) return tarjeta(titulo, '<div class="vacio">Hay fallos, pero no se puede cruzar con la temperatura: esta máquina no tiene localidad cargada.</div>', { ancha: true, ayuda });
  const temp = tempDe({ ubicacion: ubi });
  if (typeof temp !== 'function') return tarjeta(titulo, `<div class="vacio">Esperando la temperatura de ${esc(ubi.ciudad || 'la localidad')} para ubicar los fallos.</div>`, { ancha: true, ayuda });
  const pts = C.puntosFallosHorario(fallas, temp);
  const conT = pts.filter(p => p.T != null).map(p => ({ ...p, tip: `${C.fechaHoraTxt(p.ms)} · ${p.txt || C.txtEvento(p) || 'Falla'} · ${numFmt.format(p.T)} °C` }));
  if (!conT.length) return tarjeta(titulo, '<div class="vacio">Hay fallos en el período, pero todavía no hay temperatura de esas horas.</div>', { ancha: true, ayuda });
  const faltan = pts.length - conT.length;
  // selector por tipo: sirve también de leyenda (color + nombre + cantidad). Si el elegido no aparece en esta máquina, se ven todas.
  const tipos = C.TIPOS_FALLA.map(t => ({ ...t, n: conT.filter(p => p.tipo === t.k).length })).filter(t => t.n);
  const sel = tipos.some(t => t.k === S.tipoFalla) ? S.tipoFalla : '';
  const selector = `<div class="seg-ctrl fallas-sel" role="group" aria-label="Tipo de falla"><button type="button" data-tipo-falla="" class="${sel ? '' : 'on'}" aria-pressed="${!sel}">Todas · ${conT.length}</button>${tipos.map(t =>
    `<button type="button" data-tipo-falla="${t.k}" class="${sel === t.k ? 'on' : ''}" aria-pressed="${sel === t.k}">${puntoFalla(t.k)}${esc(t.txt)} · ${t.n}</button>`).join('')}</div>`;
  const nota = `<p class="ayuda dato">${conT.length} fallo${conT.length === 1 ? '' : 's'} en el período${faltan ? ` · ${faltan} sin temperatura de esa hora` : ''} · ${esc(ubi.ciudad || 'localidad cargada')}</p>`;
  return tarjeta(titulo, selector + nota + nubeFallos(sel ? conT.filter(p => p.tipo === sel) : conT), { ancha: true, ayuda });
}
// Es una estimación: de 3 horas en adelante, sin minutos.
const horasRed = h => h >= 3 && h < 48 ? Math.round(h) + ' h' : C.duracionTxt(h * 3600000);
// Tipos de falla de los tramos parados, con cuánto duró cada uno: [[tipo, ms]], en el orden de siempre.
function fallasDeTramos(tramos) {
  const t = new Map(); for (const x of tramos || []) if (x.falla) t.set(x.falla, (t.get(x.falla) || 0) + x.hasta - x.desde);
  return C.TIPOS_FALLA.filter(f => t.has(f.k)).map(f => [f.k, t.get(f.k)]);
}
function chipEstadoStock(estado, falta) {
  const clave = COLOR_ESTADO_STOCK[estado] || 'sin_dato';
  const txt = falta && estado !== 'falla' ? 'Falta hielo' : (C.ESTADO_PRODUCCION[estado] || 'Sin dato');
  return `<span class="st-estado ${clave}">${esc(txt)}</span>`;
}
function chipFallaVentaAhora(m) {
  const fallas = C.fallasVentaDeValores(m.hielo?.valores);
  if (!fallas.length) return '';
  return ` <span class="st-estado falla_venta">${esc(fallas.map(C.txtFallaVenta).join(' · '))}</span>`;
}

// ---------- ELEGIR MÁQUINA ----------
function vSelector() {
  const t0 = ahora(), hoy = C.periodo('hoy', t0);
  const maqs = Object.values(S.maquinas).sort((a, b) => (a.nombre || a.id).localeCompare(b.nombre || b.id));
  const tarjetaMaq = m => {
    if (esSimple()) {
      const est = textoEstadoSimple(m);
      const hoy = C.periodo('hoy', ahora());
      const tot = C.totales(todasVentas().filter(v => v.maquina_id === m.id), [], hoy.desde, hoy.hasta, ahora());
      return `<button class="sel-maq" data-elegir="${esc(m.id)}">
        <span class="sel-n">${esc(m.nombre || m.id)}</span>
        <span class="chip h-${est.clave}">${esc(est.txt)}</span>
        <span>Ubicación: <b>${esc(m.sede || 'Sin cargar')}</b></span>
        <span>Hoy: <b>${pesos(tot.bruto)}</b> en ${tot.ventas} ventas</span>
      </button>`;
    }
    const vs = todasVentas().filter(v => v.maquina_id === m.id);
    const tot = C.totales(vs, [], hoy.desde, hoy.hasta, t0);
    return `<div class="sel-item"><button class="sel-maq" data-elegir="${esc(m.id)}">
      <span class="sel-n">Panel ${esc(m.nombre || m.id)}</span>
      <span class="muted">${esc(cobroTxt(m))}</span>
      <span>Ubicación: <b>${esc(m.sede || 'Sin cargar')}</b></span><span>Cliente: <b>${esc(m.cliente || 'Sin cargar')}</b></span>
      ${lineasSistemas(m)}
      <span>Hoy: <b>${pesos(tot.bruto)}</b> en ${tot.ventas} ventas</span>
      ${htmlProgramaSelector(m)}</button>
      ${S.rol === 'admin' ? `<button class="btn btn-renombrar" data-renombrar="${esc(m.id)}">✎ Nombre, ubicación y cliente</button>` : ''}</div>`;
  };
  return `<h2>Elegí la máquina</h2>
    <div class="sel-grid">${maqs.map(tarjetaMaq).join('') || '<div class="vacio">Todavía no hay máquinas cargadas.</div>'}
    ${S.rol === 'admin' || S.rol === 'demo' ? `<button class="sel-maq sel-todas" data-elegir=""><span class="sel-n">Todas juntas</span><span class="muted">${esSimple() ? 'Estado y ventas de todas las máquinas' : 'Ventas y cierres sumados de todas las máquinas'}</span></button>` : ''}</div>
    ${S.rol === 'admin' ? `<div class="sel-acc"><button class="btn primario" data-ir-accesos>Accesos: quién puede entrar</button> <span class="muted">Dale acceso a otras personas con su email, elegí qué máquinas ven y si entran a la vista completa o a la simple.</span></div>` : ''}
    ${S.rol === 'admin' ? `<div class="sel-prueba"><h3>Panel de prueba</h3>
      <a class="sel-maq sel-demo" href="./?demo" target="_blank" rel="noopener"><span class="sel-n">Panel de prueba</span>
        <span class="muted">Dos vending y una máquina de hielo en bolsa con datos de muestra, para mostrar a interesados. No mezcla nada con las ventas reales.</span>
        <span class="chip prueba">Datos de muestra</span></a></div>` : ''}`;
}

// ---------- VISTA SIMPLE ----------
// Misma cifra de hielo que la completa (con la tabla de temperatura), mostrada solo como resultado.
function hieloActual(m) {
  if (!C.esHielo(m)) return null;
  const t0 = ahora();
  const evs = eventosDe(m.id);
  const vs = todasVentas().filter(v => v.maquina_id === m.id);
  const hl = m.hielo || {}, val = hl.valores || {};
  const par = C.parametrosStock(m);
  const estado = hl.estado_ms && val.S5 != null ? { ms: hl.estado_ms, lleno: val.S5 === 1, vacio: val.S6 === 1 } : null;
  const temp = tempDe(par), ex = extraHielo(m);
  const { parM, tablaP } = modeloStock(m, evs, vs, t0, estado, temp, ex);
  const st = C.stockHielo(parM, evs, vs, t0 - C.DIA, t0 + 1, t0, estado, temp, { ...ex, tablaProduccion: tablaP });
  if (st.sinAncla || !st.actual || st.actual.kg == null) return { sinDato: true, desconocido: !!st.actual?.desconocido };
  return { kg: st.actual.kg, pct: st.actual.pct, capacidad: par.capacidad_kg, incierto: !!st.actual.incierto };
}
function textoEstadoSimple(m) {
  if (C.esHielo(m)) {
    const r = resumenHielo(m);
    if (r.clave === 'ok' && m.hielo?.valores?.S6 === 1) return { clave: 'aviso', txt: 'Falta hielo' };
    if (r.clave === 'ok' && m.hielo?.valores?.S5 === 1) return { clave: 'aviso', txt: 'Depósito lleno' };
    return r;
  }
  const r = conexionCobro(m, C.tecCobro(m));
  if (r.clave === 'fuera') return { clave: 'falla', txt: 'Sin conexión' };
  if (r.clave === 'en_linea') return { clave: 'ok', txt: 'Funcionando' };
  if (r.origen === 'actividad') return { clave: 'sin', txt: r.txt };
  return { clave: 'sin', txt: 'Sin dato de conexión' };
}
function lineasConexionSimple(m) {
  const lineas = [];
  if (C.tieneCobroAparte(m)) lineas.push(['Cobro', conexionCobro(m, C.tecCobro(m)).txt]);
  const qr = C.cobroQrHielo(m);
  if (qr) {
    const r = conexionCobro(m, qr);
    lineas.push(['Cobro', r.origen === 'esp32' || r.origen === 'actividad' ? r.txt : 'Sin actividad reciente']);
  } else if (!C.tieneCobroAparte(m) && conexionCobro(m, null).origen === 'esp32') lineas.push(['Cobro', conexionCobro(m, null).txt]);
  if (C.esHielo(m)) lineas.push(['Máquina', C.estadoConexionMaquina(m, ahora()).txt]);
  if (!lineas.length) lineas.push(['Conexión', 'Sin dato']);
  return lineas;
}
function armarAvisos(m) {
  const res = C.esHielo(m) ? resumenHielo(m) : null;
  const fuera = lineasConexionFuera(m);
  return V.avisosOperativos({
    nombre: m.nombre || m.id,
    estadoClave: res ? res.clave : 'ok',
    estadoTxt: res ? res.txt : '',
    conexionClave: fuera ? 'fuera' : 'en_linea',
    conexionTxt: fuera ? fuera.txt : '',
    depositoLleno: !!(C.esHielo(m) && m.hielo?.valores?.S5 === 1),
    faltaHielo: !!(C.esHielo(m) && (m.hielo?.valores?.S6 === 1 || (res && /falta hielo/i.test(res.txt)))),
  });
}
function lineasConexionFuera(m) {
  const xs = [];
  if (C.esHielo(m)) xs.push(C.estadoConexionMaquina(m, ahora()));
  if (C.tieneCobroAparte(m)) xs.push(conexionCobro(m, C.tecCobro(m)));
  return xs.find(c => c.clave === 'fuera') || null;
}
function numerosDe(nombre) {
  const r = C.periodo(nombre, ahora());
  const a = C.totales(todasVentas().filter(v => C.pasaFiltros(v, filtros(), S.maquinas)), devFiltradas(), r.desde, r.hasta, ahora());
  const ef = C.efectivoEn(cierresFiltrados(), todasVentas(), r.desde, r.hasta);
  return { ventas: a.ventas, plata: a.bruto + ef.total };
}
function htmlAvisos(lista) {
  if (!lista.length) return '';
  return `<ul class="alertas simple-avisos">${lista.map(a => `<li class="al-${a.nivel}"><span class="al-ico">${esc(a.titulo)}</span><span>${esc(a.detalle)}</span></li>`).join('')}</ul>`;
}
function tarjetaMaquinaSimple(m) {
  const est = textoEstadoSimple(m);
  const ult = todasVentas().filter(v => v.maquina_id === m.id && C.esComercial(v)).sort((a, b) => b.fecha_ms - a.fecha_ms)[0];
  const hielo = hieloActual(m);
  const bolsas = C.esHielo(m) && m.hielo && m.hielo.bolsas != null ? numFmt.format(m.hielo.bolsas) : null;
  const bajo = hielo && !hielo.sinDato && (hielo.pct || 0) < 0.15;
  const barra = hielo && !hielo.sinDato ? `<div class="st-medidor${bajo ? ' bajo' : ''}"><span style="width:${V.anchoBarraHielo(hielo.pct)}%"></span></div>` : '';
  return `<article class="card simple-maq">
    <div class="card-h"><h2>${esc(m.nombre || m.id)}</h2><span class="chip h-${est.clave}">${esc(est.txt)}</span></div>
    <p class="muted">${esc(m.sede || 'Sin ubicación')}</p>
    <ul class="simple-cx">${lineasConexionSimple(m).map(([k, t]) => `<li><span>${esc(k)}</span> <b>${esc(t)}</b></li>`).join('')}</ul>
    <p class="simple-ult"><span class="muted">Última venta</span><b>${ult ? esc(nomProd(ult)) + ' · ' + pesos(ult.monto) + '<br>' + C.fechaHoraTxt(ult.fecha_ms) : 'Sin ventas recientes'}</b></p>
    ${hielo ? `<div class="simple-hielo"><span class="muted">Hielo estimado</span><b>${esc(V.textoHielo(hielo.sinDato ? { desconocido: hielo.desconocido } : hielo))}</b>${barra}</div>` : ''}
    ${bolsas != null ? `<p class="simple-bolsas"><span class="muted">Bolsas en la máquina</span><b>${bolsas}${autonomiaSimple(m)}</b></p>` : ''}
  </article>`;
}
// «alcanzan ~X» de la vista simple: la estimación más corta (si se vende como el mejor día)
function autonomiaSimple(m) {
  const aut = C.autonomiaBolsas(todasVentas().filter(v => v.maquina_id === m.id), m.hielo?.bolsas, ahora());
  if (!aut || aut.sinVentas || !Number.isFinite(aut.horasMin)) return '';
  const av = C.avisoBolsas(m, aut);
  return `<br><span class="muted">alcanzan ~${horasTxt(aut.horasMin)} en un día de mucha venta${av.bajas || av.poca_autonomia ? ' · hay que reponer' : ''}</span>`;
}
function vInicioSimple() {
  const maqs = maquinasVisibles();
  const avisos = maqs.flatMap(armarAvisos);
  const periodos = `<div class="periodos-fijos">${cajaPeriodo('hoy', 'Hoy')}${cajaPeriodo('semana', 'Esta semana')}${cajaPeriodo('mes', 'Este mes')}</div>`;
  const r = periodoActual();
  const recientes = ventasFiltradas().filter(v => !v.prueba && C.enRango(v.fecha_ms, r.desde, r.hasta));
  return htmlAvisos(avisos)
    + periodos
    + `<div class="simple-grid">${maqs.map(tarjetaMaquinaSimple).join('') || '<div class="vacio">Todavía no hay máquinas</div>'}</div>`
    + tarjeta('Ventas del período', tablaVentas(recientes, { max: 12 }), { ancha: true });
}
function cajaPeriodo(nombre, etq) {
  const n = numerosDe(nombre);
  return `<div class="kpi periodo-fijo"><span class="kpi-l">${etq}</span><span class="kpi-n">${pesos(n.plata)}</span><span class="kpi-x muted">${n.ventas} ${n.ventas === 1 ? 'venta' : 'ventas'}</span></div>`;
}
function vVentasSimple() {
  const r = periodoActual();
  const vs = ventasFiltradas();
  const com = vs.filter(v => C.esComercial(v) && C.enRango(v.fecha_ms, r.desde, r.hasta));
  const gran = C.granularidad(r), ser = C.serie(com, r, gran);
  const val = S.serieVal === 'kg' || (S.serieVal === 'monto' && S.verDinero) ? S.serieVal : 'ventas';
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
      <button class="estado-f" data-det="${det('No se pagaron', grupos.no)}"><span class="chip pg-no">No se pagó</span><b>${grupos.no.length}</b></button></div>`);
  const medios = C.agrupar(com, v => v.medio, v => C.MEDIOS[v.medio] || 'Sin dato');
  h += tarjeta('Medio de pago', ranking(medios.map(m => ({ nombre: m.nombre, valor: m.ventas, txt: m.ventas + ' · ' + pesos(m.monto), det: det('Pagos con ' + m.nombre, m.lista) }))));
  const prods = C.agrupar(com, C.claveProducto, nomProd);
  h += tarjeta('Ranking de productos', ranking(prods.map(p => ({ nombre: p.nombre, valor: p.ventas, txt: p.ventas + ' u · ' + pesos(p.monto) + ' · ' + numFmt.format(p.kg) + ' kg', det: det('Ventas de ' + p.nombre, p.lista) }))));
  if (!S.elegida && Object.keys(S.maquinas).length > 1) {
    const mq = C.agrupar(com, v => v.maquina_id, v => nombreMaq(v.maquina_id));
    h += tarjeta('Ranking de máquinas', ranking(mq.map(p => ({ nombre: p.nombre, valor: S.verDinero ? p.monto : p.ventas, txt: p.ventas + ' ventas · ' + pesos(p.monto), det: det('Ventas de ' + p.nombre, p.lista) }))));
  }
  const bolsa = com.filter(v => v.tipo_venta === 'bolsa'), granel = com.filter(v => v.tipo_venta === 'granel');
  const kgB = bolsa.reduce((s, v) => s + (v.kg || 0), 0), kgG = granel.reduce((s, v) => s + (v.kg || 0), 0);
  h += tarjeta('En bolsa y a granel', `<p class="sub">Por cantidad de ventas</p>${proporcion([
      { nombre: 'En bolsa', valor: bolsa.length, txt: bolsa.length + ' ventas', clase: 's1', det: det('Ventas en bolsa', bolsa) },
      { nombre: 'A granel', valor: granel.length, txt: granel.length + ' ventas', clase: 's2', det: det('Ventas a granel', granel) }])}
    <p class="sub">Por kilos</p>${proporcion([
      { nombre: 'En bolsa', valor: kgB, txt: numFmt.format(kgB) + ' kg', clase: 's1' },
      { nombre: 'A granel', valor: kgG, txt: numFmt.format(kgG) + ' kg', clase: 's2' }])}`);
  h += '</div>';
  const filtradas = S.filtroLista ? intentos.filter(v => C.pagoSimple(v).clave === S.filtroLista) : intentos;
  const filtroSel = `<select id="filtro-lista"><option value="">Todos</option><option value="pagado"${S.filtroLista === 'pagado' ? ' selected' : ''}>Pagados</option><option value="espera"${S.filtroLista === 'espera' ? ' selected' : ''}>Esperando pago</option><option value="no"${S.filtroLista === 'no' ? ' selected' : ''}>No se pagaron</option></select>`;
  h += tarjeta('Ventas del período', tablaVentas(filtradas, { max: 80 }), { ancha: true, extra: filtroSel });
  return h;
}
function vAvisos() {
  const maqs = maquinasVisibles();
  const actuales = maqs.flatMap(armarAvisos);
  const r = periodoActual();
  const ids = new Set(maqs.map(m => m.id));
  const evs = [...S.eventos.values()].filter(e => ids.has(e.maquina_id) && !esPuesta(e.ms, e.maquina_id) && !C.esReconexion(e) && (e.nivel === 'falla' || e.nivel === 'aviso' || C.esFallaVenta(e)) && C.enRango(e.ms, r.desde, r.hasta)).sort((a, b) => b.ms - a.ms);
  const tabla = evs.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Cuándo</th>${maqs.length > 1 ? '<th>Máquina</th>' : ''}<th>Qué pasó</th></tr></thead><tbody>${evs.slice(0, 40).map(e =>
    `<tr><td>${C.fechaHoraTxt(e.ms)}</td>${maqs.length > 1 ? `<td>${esc(nombreMaq(e.maquina_id))}</td>` : ''}<td>${C.esFallaVenta(e) ? chipEvento(e) + ' ' : ''}${esc(C.txtEvento(e))}</td></tr>`).join('')}</tbody></table></div>${evs.length > 40 ? `<div class="muted pie">Mostrando 40 de ${evs.length}.</div>` : ''}`
    : '<div class="vacio">Sin avisos de la máquina en el período.</div>';
  return tarjeta('Ahora', actuales.length ? htmlAvisos(actuales) : '<p class="ok-txt">Nada urgente en este momento.</p>', { ancha: true })
    + tarjeta('Avisos del período', tabla, { ancha: true });
}

// ---------- INICIO ----------
function vInicio() {
  const r = periodoActual(), t0 = ahora();
  const vs = ventasFiltradas(), devs = devFiltradas(), cs = cierresFiltrados();
  const a = C.totales(vs, devs, r.desde, r.hasta, t0), b = C.totales(vs, devs, r.prevDesde, r.prevHasta, t0);
  const efA = C.efectivoEn(cs, todasVentas(), r.desde, r.hasta), efB = C.efectivoEn(cs, todasVentas(), r.prevDesde, r.prevHasta);
  const factA = a.bruto + efA.total, factB = b.bruto + efB.total;
  const maqs = maquinasVisibles();
  const disp = dispGlobal(maqs, r.desde, r.hasta), dispPrev = dispGlobal(maqs, r.prevDesde, r.prevHasta);
  // las máquinas de hielo registran cada venta (también la de monedas y billetes) y pesan los kilos
  const hielos = maqs.filter(C.esHielo).length, soloHielo = hielos > 0 && hielos === maqs.length;
  const brutoHielo = a.lista.filter(v => v.origen === 'pukuicloud').reduce((s, v) => s + v.monto, 0);
  const conQR = a.lista.some(v => v.consolidada || v.sin_registro_maquina);
  const notaFact = soloHielo ? (conQR ? 'QR de Mercado Pago ' + pesos(a.lista.filter(v => v.origen !== 'pukuicloud').reduce((s, v) => s + v.monto, 0)) + ' · el resto, monedas, billetes y tarjeta' : 'Monedas, billetes y tarjeta, registrados por la máquina')
    : efA.total ? 'Electrónico ' + pesos(a.bruto - brutoHielo) + ' · efectivo ' + pesos(efA.total) + (brutoHielo ? ' · máquinas de hielo ' + pesos(brutoHielo) : '')
    : 'Cobros electrónicos' + (cs.length ? '' : ' · sin cierres de efectivo') + (brutoHielo ? ' · máquinas de hielo ' + pesos(brutoHielo) : '');
  let h = `<div class="kpis">
    ${kpi('Facturación', pesos(factA), factA, factB, det('Ventas cobradas', a.lista), notaFact)}
    ${kpi('Ventas cobradas', numFmt.format(a.ventas), a.ventas, b.ventas, det('Ventas cobradas', a.lista), soloHielo ? 'Todas las formas de pago' : 'Electrónicas' + (hielos ? ' y de las máquinas de hielo' : ''))}
    ${kpi('Ticket promedio', pesos(a.ticket), a.ticket, b.ticket, det('Ventas cobradas (ticket)', a.lista))}
    ${kpi('Kilos vendidos', numFmt.format(a.kg) + ' kg', a.kg, b.kg, det('Kilos vendidos', a.lista), soloHielo ? 'Pesados por la máquina' : hielos ? 'Según catálogo o pesados' : 'Según catálogo')}
    ${kpi('Bolsas' + (soloHielo ? '' : ' previstas'), numFmt.format(a.bolsas), a.bolsas, b.bolsas, det('Ventas en bolsa', a.lista.filter(v => v.bolsas > 0)), soloHielo ? 'Una por venta en bolsa' : 'Una por venta de 2 y 4 kg')}
    ${kpi('Disponibilidad', disp ? pctFmt.format(disp.pct) : 'Sin datos', disp?.pct ?? 0, dispPrev ? dispPrev.pct : undefined, null, disp ? 'Sin conexión ' + C.duracionTxt(disp.fueraMs) : 'Sin datos de conexión')}
  </div>`;
  const rt = C.ritmo(vs, r, t0);
  const ini30 = maqs.length === 1 ? C.desdeOperacion(t0 - 30 * C.DIA, corteDe(maqs[0].id)) : t0 - 30 * C.DIA;
  const r30 = C.ritmo(vs, { desde: ini30, hasta: t0 }, t0);
  h += '<div class="grid">' + tarjeta('Cada cuánto factura', `<div class="ritmo">
      <div><span class="ritmo-n">${rt.ultima ? 'hace ' + C.duracionTxt(rt.haceMs) : '—'}</span><span class="muted">${rt.ultima ? 'Última venta: ' + esc(nomProd(rt.ultima)) + ' · ' + pesos(rt.ultima.monto) + ' · ' + C.fechaHoraTxt(rt.ultima.fecha_ms) : 'Sin ventas en el período'}</span></div>
      <div><span class="ritmo-n">${rt.cadaMs ? 'cada ' + C.duracionTxt(rt.cadaMs) : '—'}</span><span class="muted">Una venta en promedio, contando de 7 a 24 h</span></div>
      <div><span class="ritmo-n">${pesos(r30.porDia)}</span><span class="muted">Promedio por día en los últimos 30 días (${numFmt.format(r30.ventasPorDia)} ventas por día)</span></div>
      <div><span class="ritmo-n">${pesos(r30.porDia * 30)}</span><span class="muted">Al mes, a ese ritmo${soloHielo ? '' : ' (electrónico)'}</span></div>
    </div>`, { ayuda: soloHielo ? 'Ritmo de las ventas que registró la máquina (monedas, billetes y tarjeta)' + (conQR ? ' y de los cobros por QR de Mercado Pago. Cada QR la máquina lo anota como monedas: se cuenta una sola vez.' : '.') : 'Ritmo de las ventas cobradas por Mercado Pago' + (hielos ? ' y de las que registran las máquinas de hielo' : '') + '. El efectivo de las vending se suma con los cierres de monedero y billetero.' });
  if (maqs.length > 1 || !S.elegida) h += tarjeta('Máquinas', maqs.length ? `<div class="maq-lista">${maqs.map(m => {
    const ult = todasVentas().filter(v => v.maquina_id === m.id && C.esComercial(v)).sort((x, y) => y.fecha_ms - x.fecha_ms)[0];
    const tot = C.totales(todasVentas().filter(v => v.maquina_id === m.id), [], r.desde, r.hasta, t0);
    return `<button class="maq-f" data-elegir="${esc(m.id)}"><b>${esc(m.nombre || m.id)}</b>${lineasSistemas(m)}<span>${pesos(tot.bruto)} en ${tot.ventas} ventas</span><span class="muted">Última venta: ${ult ? C.fechaHoraTxt(ult.fecha_ms) : 'sin ventas recientes'}</span></button>`;
  }).join('')}</div>` : '<div class="vacio">Todavía no hay máquinas cargadas</div>');
  else { const m = maqs[0]; if (m) h += tarjeta(m.nombre || m.id, `<div class="sis-lista">${lineasSistemas(m)}</div><dl class="dl">${C.esHielo(m) ? `<dt>Estado de la máquina</dt><dd>${chipHielo(m)} <button class="btn-link" data-tab="estado">Ver estado y control</button></dd>` : ''}${cobroTxt(m) ? `<dt>Cobro</dt><dd>${esc(cobroTxt(m))}</dd>` : ''}${htmlProgramaInicio(m)}${filaContacto(m)}</dl>`); }
  h += '</div>';
  const enPeriodo = vs.filter(v => !v.prueba && C.enRango(v.fecha_ms, r.desde, r.hasta));
  h += tarjeta('Ventas en vivo', tablaVentas(enPeriodo, { max: 30 }), { ancha: true, ayuda: soloHielo
    ? 'Se actualiza sola: el servidor trae las ventas que registró la máquina cada 10 minutos. Tocá una fila para ver el detalle.'
    : 'Se actualiza sola cuando el servidor confirma un pago. Tocá una fila para ver los pasos del pago y de los pulsos.' });
  h += htmlPuestaEnMarcha();
  return h;
}
function textoCorteInstalacion() {
  const maqs = maquinasVisibles().filter(m => C.instalacionDe(m) != null);
  if (!maqs.length) return '';
  const cuando = maqs.length === 1 ? ' · desde la instalación (' + C.fechaTxt(maqs[0].instalada_ms) + ')' : ' · cada máquina desde su instalación';
  return cuando + (V.vePuestaEnMarcha({ rol: S.rol, email: S.email, simple: esSimple() }) && S.tab !== 'inicio' ? '. Lo anterior está en «Puesta en marcha», en Inicio' : '');
}
function htmlPuestaEnMarcha() {
  if (!V.vePuestaEnMarcha({ rol: S.rol, email: S.email, simple: esSimple() })) return '';
  const maqs = maquinasVisibles().filter(m => C.instalacionDe(m) != null);
  if (!maqs.length) return '';
  const ids = new Set(maqs.map(m => m.id));
  const ventas = ventasPuesta().filter(v => ids.has(v.maquina_id) && !v.prueba && v.estado_pago === 'aprobado');
  const devs = [...S.devoluciones.values()].filter(d => ids.has(d.maquina_id) && esPuesta(d.ms, d.maquina_id) && !d.prueba);
  const eventos = [...S.eventos.values()].filter(e => ids.has(e.maquina_id) && esPuesta(e.ms, e.maquina_id));
  const cierres = cierresEnSeleccion(true).filter(c => ids.has(c.maquina_id));
  const estados = [...S.estados.values()].filter(e => ids.has(e.maquina_id) && esPuesta(e.ms, e.maquina_id));
  // vending_estados trae cambios de estado (fabricando, lleno, falta hielo) y reconexiones de la placa: se cuentan aparte
  const reconexiones = estados.filter(C.esReconexion).length, cambiosEstado = estados.length - reconexiones;
  const comandos = [...S.comandos.values()].filter(c => ids.has(c.maquina_id) && esPuesta(c.ms, c.maquina_id));
  const tramos = [...S.tramos.values()].filter(t => ids.has(t.maquina_id) && t.hasta_ms != null && t.hasta_ms <= corteDe(t.maquina_id));
  if (!ventas.length && !devs.length && !eventos.length && !cierres.length && !estados.length && !comandos.length && !tramos.length) return '';
  const bruto = ventas.reduce((s, v) => s + (v.monto || 0), 0);
  const kg = ventas.reduce((s, v) => s + (v.kg || 0), 0);
  const cuenta = (n, uno, varios) => n ? ` · ${n} ${n === 1 ? uno : varios}` : '';
  const filas = maqs.map(m => {
    const sv = ventas.filter(v => v.maquina_id === m.id);
    const se = eventos.filter(e => e.maquina_id === m.id);
    if (!sv.length && !se.length && !cierres.some(c => c.maquina_id === m.id)) return '';
    return `<tr><td>${esc(m.nombre || m.id)}</td><td>${C.fechaTxt(m.instalada_ms)}</td><td class="num">${sv.length}</td><td class="num">${pesos(sv.reduce((s, v) => s + (v.monto || 0), 0))}</td><td class="num">${numFmt.format(sv.reduce((s, v) => s + (v.kg || 0), 0))} kg</td><td class="num">${se.length}</td></tr>`;
  }).join('');
  const tablaV = ventas.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Cuándo</th>${maqs.length > 1 ? '<th>Máquina</th>' : ''}<th>Producto</th><th class="num">Importe</th></tr></thead><tbody>${[...ventas].sort((a, b) => b.fecha_ms - a.fecha_ms).slice(0, 20).map(v =>
    `<tr class="fila" data-venta="${esc(v.id)}"><td>${C.fechaHoraTxt(v.fecha_ms)}</td>${maqs.length > 1 ? `<td>${esc(nombreMaq(v.maquina_id))}</td>` : ''}<td>${esc(nomProd(v))}</td><td class="num">${pesos(v.monto)}</td></tr>`).join('')}</tbody></table></div>${ventas.length > 20 ? `<div class="muted pie">Mostrando 20 de ${ventas.length}.</div>` : ''}` : '';
  return `<details class="ancha puesta-ver" data-persist="puesta-en-marcha"><summary class="btn">Ver datos de puesta en marcha</summary><section class="card puesta"><div class="card-h"><h2>Puesta en marcha</h2></div>
    <p class="ayuda">Movimientos anteriores a la fecha de instalación de cada máquina. No entran en la facturación, los gráficos, los horarios, el stock, los avisos, los cierres ni las exportaciones.</p>
    <p class="sub">${ventas.length} ${ventas.length === 1 ? 'venta cobrada' : 'ventas cobradas'} · ${pesos(bruto)} · ${numFmt.format(kg)} kg${cuenta(devs.length, 'devolución', 'devoluciones')}${cuenta(cierres.length, 'cierre de efectivo', 'cierres de efectivo')}${cuenta(eventos.length, 'registro de la máquina', 'registros de la máquina')}${cuenta(cambiosEstado, 'cambio de estado', 'cambios de estado')}${cuenta(reconexiones, 'reconexión', 'reconexiones')}${cuenta(comandos.length, 'comando', 'comandos')}${cuenta(tramos.length, 'corte de conexión', 'cortes de conexión')}</p>
    ${filas ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Máquina</th><th>Instalada</th><th class="num">Ventas</th><th class="num">Importe</th><th class="num">Kilos</th><th class="num">Registros</th></tr></thead><tbody>${filas}</tbody></table></div>` : ''}
    ${tablaV}</section></details>`;
}
function dispGlobal(maqs, a, b) {
  const xs = maqs.map(m => C.tecCobro(m)?.ultimo_contacto_ms != null ? C.disponibilidad(tramosDe(m.id), a, b, ahora(), monitoreoDesde(m)) : null).filter(Boolean);
  if (!xs.length) return null;
  const obs = xs.reduce((s, x) => s + x.observadoMs, 0), fuera = xs.reduce((s, x) => s + x.fueraMs, 0);
  return { pct: obs ? 1 - fuera / obs : 1, fueraMs: fuera };
}

// ---------- ESTADO (máquinas de hielo) ----------
// Reconexiones de la placa: cada vez que vuelve a conectarse a la nube de Pukui avisa "online". Muchas seguidas = internet inestable.
const TIPO_RECONEXION = { larga: ['Corte largo', 'h-falla', 'El panel la marcó sin conexión'], corta: ['Corte corto', 'h-aviso', 'Se reconectó sola antes de que el panel la marque sin conexión'], primera: ['Primera registrada', 'h-sin', 'No hay mensajes anteriores para comparar'] };
function tarjetaReconexiones(m, titulo) {
  const umbral = (m.hielo?.conexion?.umbral_s || 300) * 1000;
  const r = C.resumenReconexiones(estadosDe(m.id), m.id, ahora(), umbral);
  const cab = `<div class="ritmo" style="margin-bottom:10px"><div><span class="ritmo-n">${r.n24}</span><span class="muted">Últimas 24 h</span></div>
    <div><span class="ritmo-n">${r.n7}</span><span class="muted">Últimos 7 días</span></div>
    <div><span class="ritmo-n">${r.largas7}</span><span class="muted">Cortes largos en 7 días</span></div></div>`;
  const tabla = r.lista.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Cuándo volvió</th><th class="num">Sin mensajes antes</th><th>Qué fue</th></tr></thead><tbody>${r.lista.slice(0, 15).map(e => {
    const [txt, color, det] = TIPO_RECONEXION[e.tipo];
    return `<tr><td>${C.fechaHoraTxt(e.ms, true)}</td><td class="num">${e.sin_respuesta_ms == null ? '—' : esc(C.duracionTxt(e.sin_respuesta_ms))}</td><td><span class="chip ${color}">${txt}</span> <span class="muted">${det}</span></td></tr>`;
  }).join('')}</tbody></table></div>` : '<div class="vacio">Sin reconexiones registradas en el período cargado</div>';
  return tarjeta('Reconexiones de la placa de la máquina' + titulo, cab + tabla, { ancha: true,
    ayuda: '<span data-dato>Es la placa que maneja la máquina de hielo (PukuiCloud), no la pantalla del QR: la conexión del QR está en Eventos, en «Pantalla QR».</span> Cada vez que la placa se vuelve a conectar a internet avisa al servidor. «Sin mensajes antes» es cuánto estuvo callada. ' +
      'Muchas reconexiones seguidas indican internet inestable (señal de WiFi o 4G débil, router que se reinicia o corte de luz). Se muestran las últimas 15.' });
}
function vEstado() {
  const r = periodoActual();
  const maqs = maquinasVisibles().filter(C.esHielo);
  let h = '<div class="grid">';
  const filaApp = (etq, val, clase = '', color = 'verde') => `<div class="app-fila ${color}"><span class="et">${etq}</span><span class="val ${clase}">${val}</span></div>`;
  for (const m of maqs) {
    const hl = m.hielo || {}, res = resumenHielo(m), t = m.tec || {}, val = hl.valores || {};
    const titulo = maqs.length > 1 ? ' · ' + (m.nombre || m.id) : '';
    // cabecera: conexión, resumen y actualizar
    h += tarjeta(m.nombre || m.id, `<div class="sis-lista">${lineasSistemas(m)}</div>
      <dl class="dl ficha"><dt>Estado leído</dt><dd>${hl.estado_ms ? C.fechaHoraTxt(hl.estado_ms, true) : 'Todavía no'}</dd>
        ${filaContacto(m)}</dl>
      <button class="btn" data-actualizar="${esc(m.id)}">↻ Actualizar ahora</button>`,
      { ancha: true, ayuda: res.clave === 'sin' ? '<span data-dato>El servidor todavía no recibió el estado de esta máquina. Aparece solo cuando la máquina responde.</span>' : '' });
    h += tarjetaVentaQr(m, titulo);
    // 1) Estado del equipo (como "Device Status")
    const filasEstado = ESTADO_APP_HIELO.map(([k, etq, [t1, c1, t0, c0]]) => {
      const v = val[k], clase = v == null ? 'off' : v ? c1 : c0;
      return { prendido: clase !== 'off', html: filaApp(esc(etq), v == null ? 'Sin dato' : v ? t1 : t0, clase) };
    });
    const apagados = filasEstado.filter(f => !f.prendido);
    h += tarjeta('Estado del equipo' + titulo, `<div class="app-filas" data-completa>${filasEstado.filter(f => f.prendido).map(f => f.html).join('')}${filaApp('Bolsas en la máquina', hl.bolsas != null ? numFmt.format(hl.bolsas) : 'Sin dato', 'num')}</div>
      ${apagados.length ? `<details class="canales" data-persist="estado-resto-${esc(m.id)}"><summary>Ver los otros ${apagados.length} (apagados o sin novedad)</summary><div class="app-filas">${apagados.map(f => f.html).join('')}</div></details>` : ''}`,
      { ayuda: 'Lo que está encendido ahora, más las bolsas. El resto de lo que muestra la app de la máquina en «Device Status» queda en el desplegable. Verde: activo · rojo: falla · ámbar: aviso.' });
    // 2) Control remoto (como "Remote Control")
    let ctrl;
    if (puedeControlar()) {
      const filaCmd = c => `<div class="app-fila verde"><span class="et">${esc(c.txt)}${c.clave ? ' <span class="muted">· con clave</span>' : ''}</span><button class="val btn-app${c.rojo ? ' rojo' : ''}" data-comando="${c.dato}" data-maq="${esc(m.id)}">${c.rojo ? '■' : '▶'}</button></div>`;
      const remoto = S.rol === 'admin' || S.rol === 'demo' ? htmlRemoto(m) : '';
      ctrl = `<div class="app-filas">${CONTROLES_HIELO.filter(c => c.dato !== '7').map(filaCmd).join('')}${remoto}${filaCmd(CONTROLES_HIELO.find(c => c.dato === '7'))}</div>
        <p class="ayuda">Cada orden la envía el servidor a la máquina y queda registrada con tu usuario. Las que pueden cortar la venta piden confirmación. Bloquear y desbloquear piden además la clave de fabricante: la valida el servidor y sin ella la orden no sale.</p>`;
    } else ctrl = '<p class="ayuda">Los comandos a la máquina los envía Polair o el técnico. Podés pedir que se actualicen los datos con «Actualizar ahora».</p>';
    const cmds = [...S.comandos.values()].filter(c => c.maquina_id === m.id && !esPuesta(c.ms, m.id)).sort((a, b) => b.ms - a.ms).slice(0, 8);
    // la tabla de comandos va aparte, abajo y a todo el ancho (en la columna del control quedaba apretada)
    const tablaCmds = cmds.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Cuándo</th><th>Orden</th><th>Quién</th><th>Resultado</th></tr></thead><tbody>${cmds.map(c =>
      `<tr><td>${C.fechaHoraTxt(c.ms, true)}</td><td>${esc(textoComando(c))}</td><td>${esc(c.quien || '')}</td><td>${resultadoComando(c)}</td></tr>`).join('')}</tbody></table></div>` : '';
    h += tarjeta('Control remoto' + titulo, ctrl);
    // 3) Ajustes de funcionamiento (como "Function Settings")
    const cf = cfAjustes(hl.config || {});
    let aj;
    if (cf.formato === 'ice') {
      const canales = cf.canales || [], enUso = canales.filter(c => c.tipo > 0).length;
      const filaCanal = c => `<tr class="${c.tipo > 0 ? '' : 'sin-uso'}"><td>${esc(nombreCanal(m, c.canal, 'tecnico'))}</td><td>${esc(tipoCanalTxt(c))}</td><td class="num">${esc(c.cantidad)}</td><td class="num">${esc(c.precio)}</td><td class="num">${esc(c.peso_ad)}</td></tr>`;
      aj = `<div class="app-filas" data-completa>${filasAjustesHielo(cf).map(([etq, v]) => filaApp(esc(etq), v == null || v === '' ? 'Sin dato' : esc(String(v)), 'dato', 'azul')).join('')}</div>
        ${canales.length ? `<h3>Canales (botones)</h3><p class="sub">${enUso} de ${canales.length} en uso</p>${bloqueCanales(m.id, canales, filaCanal)}
          <p class="ayuda">Tipo de venta, tipo de bolsa y unidad de peso son ajustes de la placa que la app de Pukui no muestra; los nombres salen de la pantalla Setting de la placa (Selection type, Bags type y Weight unit).</p>` : ''}
        <p class="ayuda"><span data-dato>Leídos el ${C.fechaHoraTxt(hl.config_ms)}${cf.reloj ? ' · reloj de la máquina: ' + esc(cf.reloj) : ''}.</span>${puedeControlar() ? ' Se cambian con «Cambiar ajustes»: la máquina los toma en el momento y se vuelven a leer para confirmar.' : ' Los cambia Polair o el técnico.'}</p>
        ${puedeControlar() && cf.raw ? `<button class="btn" data-ajustes="${esc(m.id)}">✎ Cambiar ajustes</button>` : ''}`;
    } else if (Object.keys(cf).length) {
      aj = `<div class="app-filas" data-completa>${Object.entries(cf).sort((a, b) => +a[0].slice(1) - +b[0].slice(1)).map(([k, v]) => filaApp(esc(CONFIG_HIELO[k] || k), esc(String(v)), 'dato', 'azul')).join('')}</div>`;
    } else aj = '<div class="vacio">Todavía no se leyeron los ajustes de la máquina</div>';
    h += tarjeta('Ajustes de funcionamiento' + titulo, aj, { ayuda: 'Lo mismo que muestra la app de la máquina en «Function Settings».' });
    if (tablaCmds) h += tarjeta('Últimos comandos' + titulo, tablaCmds, { ancha: true, ayuda: 'Las últimas 8 órdenes enviadas a la máquina, con quién las mandó y qué contestó. Un reinicio corta la placa y a veces no llega a contestar: si en los minutos siguientes se reconectó o volvió sin la falla, se toma como confirmado por el resultado.' });
    h += tarjetaReconexiones(m, titulo);
  }
  h += `<p class="muted" style="grid-column:1/-1">El historial de la máquina y los tiempos de marcha y parada están en la pestaña <button class="btn-link" data-tab="eventos">Eventos</button>.</p>`;
  return h + '</div>';
}

// ---------- STOCK (máquinas de hielo): hielo estimado en el depósito ----------
// Balance de kilos que se corrige con los avisos de la máquina (lleno = capacidad, falta hielo = 0). Ver C.stockHielo.
const kFmt = x => x.toLocaleString('es-AR', { maximumFractionDigits: 4 });   // derretimiento por grado (0,042)
const kgTxt = (x, dec = 0) => x == null ? 'Sin dato' : x.toLocaleString('es-AR', { maximumFractionDigits: dec, minimumFractionDigits: 0 }) + ' kg';
function horasTxt(h) {
  if (h == null || !Number.isFinite(h)) return '—';
  const m = Math.round(h * 60);
  if (m >= 2880) return numFmt.format(Math.round(m / 1440 * 10) / 10) + ' días';
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
}
function htmlTablaProduccion(tablaP, temp, t0) {
  const Thora = typeof temp === 'function' ? temp(t0) : null;
  const ahoraB = C.bandaProduccion(tablaP, Thora);
  const filas = tablaP.bandas.map(b => {
    const esAhora = !!(ahoraB && Thora != null && b.desde === ahoraB.desde);
    const cls = [b.origen !== 'medido' ? 'tenue' : '', esAhora ? 'banda-ahora' : ''].filter(Boolean).join(' ');
    const T_ = tablaP.tanda;
    const como = b.origen === 'medido' ? 'Según los datos' : T_ ? 'Sin tandas a esa temperatura · sigue la recta' : 'Sin datos · sigue la curva y los tramos vecinos';
    const tandaTd = T_ ? `<td class="num">${numFmt.format(Math.round(b.minutos * 10) / 10)} min${b.ciclos ? ` <span class="muted">(${b.ciclos} medida${b.ciclos > 1 ? 's' : ''}${b.minutosMedidos != null ? ', ' + numFmt.format(Math.round(b.minutosMedidos * 10) / 10) : ''})</span>` : ''}</td>` : '';
    return `<tr class="${cls}"><td>${b.desde}–${b.hasta} °C${esAhora ? ' · ahora' : ''}</td><td class="num">${kgTxt(b.kgH * 24)}</td><td class="num">${kgTxt(b.kgH, 1)}/h</td>${tandaTd}<td class="num">${b.horas >= 0.05 ? horasTxt(b.horas) : '—'}</td><td>${como}</td></tr>`;
  }).join('');
  const td = tablaP.tanda;
  const partes = [];
  if (!tablaP.conTemp) partes.push('Todavía no llegó la temperatura de cada hora: la tabla es la curva de referencia');
  else if (tablaP.intervalos) partes.push(`Sale de ${tablaP.intervalos} intervalo${tablaP.intervalos > 1 ? 's' : ''} entre avisos de la máquina, con ${horasTxt(tablaP.horasMarcha)} fabricando`
    + (tablaP.errorMedio != null ? `; con esta tabla, el balance de cada intervalo cierra en promedio con ${kgTxt(tablaP.errorMedio, 1)} de diferencia` : '')
    + (tablaP.raros ? `. ${tablaP.raros} intervalo${tablaP.raros > 1 ? 's' : ''} no cerraba${tablaP.raros > 1 ? 'n' : ''} por algo raro (una falla, una limpieza) y casi no ${tablaP.raros > 1 ? 'cuentan' : 'cuenta'}` : ''));
  else partes.push('Todavía no hay dos avisos seguidos de la máquina sin un hueco en el medio');
  const resumenTanda = td ? `<div class="prod-kpis">
      <div class="prod-kpi lleno"><span>Cada tanda hace</span><b>${kgTxt(td.kg, 1)}</b><span>siempre lo mismo: la máquina usa la misma cantidad de agua en cada tanda · ${td.fuente === 'cargado' ? `cargado${td.kgDatos != null ? ` (los datos de esta máquina dan ${kgTxt(td.kgDatos, 1)})` : ''}` : 'según los datos'}</span></div>
      <div class="prod-kpi marcha"><span>Una tanda tarda</span><b>${numFmt.format(Math.round(td.minutos20 * 10) / 10)} min a 20 °C</b><span>${td.porGrado >= 0.005 ? '+' + numFmt.format(Math.round(td.porGrado * 100) / 100) + ' min por cada grado más de calor' : 'casi lo mismo con frío o con calor'} · ${tablaP.ciclos} tandas medidas («Fabricando» → «Depósito lleno»)</span></div>
    </div>` : '';
  // de dónde sale cada tramo: las tandas medidas, con día, temperatura y cuánto tardaron
  const lista = tablaP.listaCiclos || [], conMedidas = tablaP.bandas.map(b => ({ b, cs: lista.filter(c => c.T >= b.desde && c.T < b.hasta).sort((x, y) => y.ms - x.ms) }));
  const min1 = x => numFmt.format(Math.round(x * 10) / 10) + ' min';
  const origen = lista.length ? `<details class="canales" data-persist="origen-prod"><summary>Ver de dónde salen estos datos (${lista.length} mediciones)</summary>
    <p class="muted">Cada medición es una vez que la máquina pasó de «Fabricando» a «Depósito lleno». La temperatura es la del ambiente en la mitad de ese rato. La duración de la tabla sale de la recta que pasa por todas las mediciones, no del promedio de cada tramo.</p>
    ${conMedidas.map(({ b, cs }) => cs.length ? `<details class="canales" data-persist="origen-prod-${b.desde}"><summary>${b.desde}–${b.hasta} °C · ${cs.length} ${cs.length === 1 ? 'medición' : 'mediciones'}, del ${C.fechaTxt(cs[cs.length - 1].ms)} al ${C.fechaTxt(cs[0].ms)}</summary><div class="tabla-scroll"><table class="tabla"><thead><tr><th>Día y hora</th><th class="num">Temperatura</th><th class="num">Tardó en llenarse</th><th class="num">Tandas</th><th class="num">Por tanda</th></tr></thead><tbody>${cs.map(c =>
      `<tr><td>${C.fechaHoraTxt(c.ms)}</td><td class="num">${numFmt.format(c.T)} °C</td><td class="num">${min1(c.dur ?? c.min * c.tandas)}</td><td class="num">${c.tandas}</td><td class="num">${min1(c.min)}</td></tr>`).join('')}</tbody></table></div></details>` : `<p class="muted">${b.desde}–${b.hasta} °C · sin mediciones propias: ${td ? 'sigue la recta de las demás' : 'sigue la curva de referencia'}</p>`).join('')}</details>` : '';
  return `${resumenTanda}<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Temperatura</th><th class="num">Cada 24 h</th><th class="num">Por hora</th>${td ? '<th class="num">Tanda</th>' : ''}<th class="num">Horas fabricando</th><th>De dónde sale</th></tr></thead><tbody>${filas}</tbody></table></div>${origen}
    <p class="ayuda">${td ? `La máquina fabrica por tandas: cada una usa la misma agua, así que hace siempre los mismos kilos; con calor lo que cambia es cuánto tarda. La duración sale de cada vez que pasó de «Fabricando» a «Depósito lleno» (si tardó el doble, fueron dos tandas seguidas), y los kilos de cada tanda y lo que se derrite por grado salen de los balances entre avisos. Por hora = kilos de la tanda × 60 ÷ minutos de la tanda. ` : ''}${esc(partes.join(''))}. Cada intervalo entre dos avisos («Depósito lleno» o «Falta hielo») es un balance cerrado: se sabe el hielo al empezar y al terminar, lo vendido (pesado por la máquina) y las horas que fabricó a cada temperatura. ${td ? 'Con todos juntos se calculan los kilos por tanda y lo que se derrite por grado.' : 'Con todos juntos se calculan a la vez los kg/h de cada tramo y lo que se derrite por grado.'} Un relleno corto pesa poco; un día entero vendiendo y fabricando pesa mucho. ${td ? 'Un tramo sin tandas medidas sigue la recta de las demás.' : 'Un tramo con pocas horas sigue a los de al lado y a la curva de referencia (1,2 % menos por cada grado más de calor, desde la producción cargada a 20 °C).'} No entran los intervalos con la máquina apagada o sin conexión más de 15 minutos en el medio. Se recalcula en el navegador.</p>`;
}
// Historia de bolsas (17/12/2026): el contador de la placa a lo largo del período, con los cortes de conexión
// y, en cada corte, cuántas bolsas faltaron al volver contra las ventas que la placa entregó después.
function tarjetaHistoriaBolsas(m, vs, r, t0, titulo) {
  const puntos = Hb.puntosBolsas([...S.bolsas.values()], m.id);
  const fin = Math.min(r.hasta, t0), desde = r.desde;
  const serie = Hb.serieBolsas(puntos, desde, fin);
  const ayuda = 'El número de bolsas que informa la placa, guardado en el servidor cada vez que cambia. Las franjas grises son cortes de conexión: al volver, la placa entrega las ventas de ese tiempo y la tabla compara cuántas bolsas faltan con cuántas se vendieron. Si faltan más de las vendidas, puede ser una bolsa fallada, una prueba o una venta que no se registró.';
  if (!serie.length) return tarjeta('Bolsas en la máquina durante el período' + titulo, '<div class="vacio">Todavía no hay historia de bolsas para este período (se guarda desde el 02/12/2026).</div>', { ancha: true, ayuda });
  const tramos = [...S.tramos.values()].filter(t => t.maquina_id === m.id && t.sistema === 'maquina');
  const cortes = Hb.cortesBolsas(puntos, tramos, vs, desde, fin, t0);
  const recargas = Hb.recargasBolsas(puntos, desde, fin);
  const max = Math.max(10, ...serie.map(p => p.kg));
  const span = fin - desde, ticks = [];
  if (span <= 2 * C.DIA) { for (let x = C.inicioDia(desde); x <= fin; x += 3 * H_) if (x >= desde) ticks.push({ ms: x, et: C.horaTxt(x).slice(0, 2) + ' h' }); }
  else { const paso = Math.ceil(span / C.DIA / 10); for (let x = C.inicioDia(desde) + C.DIA; x < fin; x += paso * C.DIA) ticks.push({ ms: x, et: C.fechaTxt(x).slice(0, 5) }); }
  const N = 96, muestras = [];
  for (let i = 0; i < N; i++) {
    const a1 = desde + span * i / N, b1 = desde + span * (i + 1) / N, medio = (a1 + b1) / 2;
    const c = cortes.find(x => medio >= x.desde && medio <= x.hasta), v = Hb.bolsasEn(puntos, medio);
    muestras.push({ desde: a1, hasta: b1, tip: C.fechaHoraTxt(medio) + (c ? ' · sin conexión: no se sabe en el momento' + (v != null ? ` (tenía ${v} al cortarse)` : '') : v != null ? ` · ${v} bolsas` : ' · sin dato') });
  }
  const bandas = cortes.map(c => ({ desde: c.desde, hasta: c.hasta, clase: 'sin_conexion' }));
  const marcas = recargas.map(x => ({ ms: x.ms, kg: x.a, clase: 'lleno', tip: `Recarga · ${C.fechaHoraTxt(x.ms)} · de ${x.de} a ${x.a} (+${x.cargadas})` }));
  const graf = linea({ serie, desde, hasta: fin, max, fmtY: v => numFmt.format(v), ticks, muestras, marcas, bandas, vacio: 'Sin historia de bolsas', tope: false });
  const ley = '<div class="prod-ley"><span><i class="lleno"></i>Bolsas en la máquina · recarga</span><span><i class="sin_conexion"></i>Sin conexión (más de 15 min)</span></div>';
  const lectura = c => c.abierto ? 'Sigue sin conexión' : c.faltan == null ? 'Sin lectura de antes o después' : c.recargaEnElCorte ? 'Cargaron bolsas durante el corte'
    : c.sinExplicar === 0 ? 'Coincide' : c.sinExplicar > 0 ? `${c.sinExplicar} sin explicar` : `${-c.sinExplicar} vendidas de más (la placa contó distinto)`;
  const tabla = cortes.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Se cortó</th><th>Volvió</th><th class="num">Duración</th><th class="num">Bolsas antes</th><th class="num">Después</th><th class="num">Faltan</th><th class="num">Vendidas en el corte</th><th>Lectura</th></tr></thead><tbody>
    ${cortes.map(c => `<tr><td>${C.fechaHoraTxt(c.desde)}</td><td>${c.abierto ? '—' : C.fechaHoraTxt(c.hasta)}</td><td class="num">${horasTxt((c.hasta - c.desde) / H_)}</td><td class="num">${c.antes ?? '—'}</td><td class="num">${c.despues ?? '—'}</td><td class="num"><b>${c.faltan ?? '—'}</b></td><td class="num">${c.vendidas}${c.ventas !== c.vendidas ? ` <span class="muted">(${c.ventas} ventas)</span>` : ''}</td><td>${esc(lectura(c))}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="ayuda dato">Sin cortes de conexión de más de 15 minutos en el período.</p>';
  const rec = recargas.length ? `<p class="ayuda dato">Recargas: ${recargas.map(x => `${C.fechaHoraTxt(x.ms)} (+${x.cargadas})`).join(' · ')}</p>` : '';
  return tarjeta('Bolsas en la máquina durante el período' + titulo, ley + graf + tabla + rec, { ancha: true, ayuda });
}
function vStock() {
  const r = periodoActual(), t0 = ahora();
  const maqs = maquinasVisibles().filter(C.esHielo);
  const editable = S.rol === 'admin' || S.rol === 'demo';
  let h = '<div class="grid">';
  for (const m of maqs) {
    const evs = eventosDe(m.id);
    const vs = todasVentas().filter(v => v.maquina_id === m.id);
    const hl = m.hielo || {}, val = hl.valores || {};
    // estado actual (vale desde que cambió, hielo.estado_ms): «Falta hielo» = 0 al aparecer · «Depósito lleno» = capacidad
    const estado = hl.estado_ms && val.S5 != null ? { ms: hl.estado_ms, lleno: val.S5 === 1, vacio: val.S6 === 1 } : null;
    const par0 = C.parametrosStock(m), temp = tempDe(par0), ex = extraHielo(m);
    const { par, parM, tablaP } = modeloStock(m, evs, vs, t0, estado, temp, ex);
    const conTemp = C.usaTemperatura(parM, temp);
    const desdeSt = C.desdeOperacion(r.desde, corteDe(m.id));
    const st = C.stockHielo(parM, evs, vs, desdeSt, r.hasta, t0, estado, temp, { ...ex, tablaProduccion: tablaP });
    const mAhora = C.derretimientoEn(parM, temp, t0), mMarcha = C.derretimientoEn(parM, temp, t0, true), Thora = typeof temp === 'function' ? temp(t0) : null, Tahora = conTemp ? Thora : null;
    const bandaAhora = C.bandaProduccion(tablaP, Thora);
    const pAhora = C.produccionEn(tablaP, temp, t0, parM);
    const lugar = parM.ubicacion ? (parM.ubicacion.ciudad || 'la ubicación cargada') : '';
    const mTxt = conTemp && Tahora != null ? `con ${numFmt.format(Tahora)} °C en ${lugar}` : 'fijo';
    const titulo = maqs.length > 1 ? ' · ' + (m.nombre || m.id) : '';
    const rit = C.ritmoHielo(vs, t0, 7);
    const cal = C.stockSinCalibrar(par, tablaP);
    const avisoCal = cal.si ? `<p class="st-aviso-calibrar">Esta máquina todavía usa valores de arranque${cal.capacidad ? ' (capacidad 75 kg)' : ''}${cal.tanda ? (cal.capacidad ? ' y 6,1 kg por tanda' : ' (6,1 kg por tanda)') : ''}, sin calibrar con sus propios datos. El stock es orientativo hasta cargar o aprender los de esta máquina.</p>` : '';
    const boton = editable ? `<button class="btn" data-stock="${esc(m.id)}">Cargar variables</button>` : '';
    const aut = C.autonomiaBolsas(vs, hl.bolsas, t0), avB = C.avisoBolsas(m, aut);
    const bolsasSub = hl.bolsas == null ? 'La máquina no informó' : !aut || aut.sinVentas ? 'dato de la máquina · sin ventas en bolsa en 28 días'
      : `al ritmo de esta semana (${numFmt.format(Math.round(aut.promedioDia * 10) / 10)} por día): ${aut.horasPromedio != null ? '~' + horasTxt(aut.horasPromedio) : 'sin ventas esta semana'}`
        + ` · si se vende como el mejor día (${numFmt.format(aut.picoDia)} el ${C.fechaTxt(aut.picoFecha).slice(0, 5)}): ~${horasTxt(aut.horasPico)}`
        + (avB.bajas || avB.poca_autonomia ? `<br><b>Hay que reponer bolsas</b> (aviso con ${avB.bajas ? numFmt.format(avB.cfg.umbral_bolsas) + ' bolsas o menos' : 'menos de ' + horasTxt(avB.cfg.umbral_horas) + ' de autonomía'})` : '');
    const caja = (cls, et, v, sub) => `<div class="prod-kpi ${cls}"><span>${et}</span><b>${v}</b><span>${sub}</span></div>`;
    const cajaBolsas = caja(avB.bajas || avB.poca_autonomia ? 'falla' : 'ciclo', 'Bolsas en la máquina', hl.bolsas != null ? numFmt.format(hl.bolsas) : 'Sin dato', bolsasSub);
    const reglaHueco = 'Si la máquina estuvo apagada o sin conexión más de 15 minutos, durante ese rato el stock queda «sin dato». Al volver, si no hubo ventas que la máquina no pesó, se muestra una estimación marcada como incierta hasta el próximo aviso de «Depósito lleno» o «Falta hielo». Si hubo ventas sin registro, sigue «sin dato» hasta ese aviso.';
    // 1) ahora
    if (st.sinAncla) {
      h += tarjeta('Stock estimado de hielo' + titulo, `${avisoCal}<div class="vacio">Todavía no hay un aviso de la máquina («Depósito de hielo lleno» o «Falta hielo») para arrancar el cálculo. Aparece solo con el próximo aviso.</div>`, { ancha: true });
    } else if (st.actual.desconocido) {
      const hu = st.actual.hueco, a = st.actual;
      const cuando = `${C.MOTIVO_HUECO[hu.motivo] || 'sin conexión'} ${horasTxt((hu.hasta - hu.desde) / H_)} desde el ${C.fechaHoraTxt(hu.desde)}${hu.hasta < t0 - 60000 ? '' : ' (sigue así)'}`;
      h += tarjeta('Stock estimado de hielo' + titulo, `${avisoCal}
        <p class="st-estado-fila">Estado de la máquina ${chipEstadoStock(a.estado, a.falta)}${chipFallaVentaAhora(m)}</p>
        <div class="prod-kpis">
          ${caja('falla', 'Hielo en el depósito', 'Sin dato', `La máquina estuvo ${esc(cuando)}. No se sabe qué pasó con el hielo en ese tiempo.`)}
          ${caja('ciclo', 'Vuelve a saberse', 'Con el próximo aviso', '«Depósito lleno» (está al 100 %) o «Falta hielo» (está en 0). Si al volver no hubo ventas sin registro, puede verse una estimación incierta.')}
          ${cajaBolsas}
        </div>`, { ancha: true, clase: 'card-stock', ayuda: `<span data-dato>Ahora la máquina está <b>${a.falta ? 'con falta de hielo' : esc(C.ESTADO_PRODUCCION[a.estado] || 'sin dato').toLowerCase()}</b>.</span> ${reglaHueco}` });
    } else {
      const a = st.actual, b = st.balance, an = st.ancla;
      const anTxt = (an.tipo === 'lleno' ? 'Depósito lleno' : 'Falta hielo') + ' · ' + C.fechaHoraTxt(an.ms) + (an.origen === 'estado' ? ' (estado leído de la máquina)' : '');
      // el derretimiento depende del hielo que hay y de si fabrica: mAhora es parada y con el depósito lleno · mHay, parada con el hielo de ahora
      const mHay = C.AJUSTE_PROD.derretimientoProporcional && par.capacidad_kg > 0 ? mAhora * Math.min(1, a.kg / par.capacidad_kg) : mAhora;
      const autPara = C.autonomiaHielo({ kg: a.kg, ventas: vs, params: parM, temp, ahora: t0, fabricando: false, tabla: tablaP, produccionKgH: pAhora });
      const autSigue = C.autonomiaHielo({ kg: a.kg, ventas: vs, params: parM, temp, ahora: t0, fabricando: true, tabla: tablaP, produccionKgH: pAhora });
      const fuenteAut = (autPara?.fuente === 'perfil' ? 'según el horario y el día de la semana' : 'promedio de 7 días') + (conTemp ? ' y el pronóstico de temperatura' : '');
      const sinFabricar = autPara?.horas;
      const avisoInc = a.incierto ? '<p class="st-aviso-incierto">Estimación incierta: la máquina volvió de un corte largo y todavía no avisó «Depósito lleno» ni «Falta hielo». El número sirve de orientación hasta ese aviso.</p>' : '';
      h += tarjeta('Stock estimado de hielo' + titulo, `${avisoCal}${avisoInc}
        <p class="st-estado-fila">Estado de la máquina ${chipEstadoStock(a.estado, a.falta)}${chipFallaVentaAhora(m)}</p>
        <div class="prod-kpis">
          ${caja('lleno', 'Hielo en el depósito', (a.incierto ? '≈' : '~') + kgTxt(a.kg), `${a.incierto ? 'estimación incierta · ' : ''}de ${kgTxt(par.capacidad_kg)} · ${pctFmt.format(a.pct)} · ±${kgTxt(Math.max(1, a.margen))}<div class="st-medidor"><span style="width:${Math.round(a.pct * 100)}%"></span></div>`)}
          ${caja('ciclo', 'Último aviso de la máquina', esc(an.tipo === 'lleno' ? 'Lleno' : 'Vacío'), esc(anTxt) + (a.falta ? '. Sigue avisando «Falta hielo»' + (a.kg >= 0.5 ? ': los kg son lo que fabricó desde ese aviso' : '') : ''))}
          ${caja('marcha', 'Desde ese aviso', '+' + kgTxt(b.producido) + ' / −' + kgTxt(b.vendido + b.derretido), `fabricó ${kgTxt(b.producido)} en ${horasTxt(b.horasMarcha)} · vendió ${kgTxt(b.vendido, 1)} en ${b.ventas} ventas · se derritieron ${kgTxt(b.derretido)}`)}
          ${caja('falla', 'Si la máquina se parara ahora', sinFabricar != null ? 'Hielo para ~' + horasRed(sinFabricar) : '—', `Lo que duran los ${kgTxt(a.kg)} que hay hasta quedarse sin hielo. Se venden ~${kgTxt(rit.kgH, 1)}/h y se derriten ${kgTxt(mHay, 1)}/h (${esc(mTxt)}) · ${fuenteAut}`)}
          ${caja('marcha', 'Si sigue fabricando normal', autSigue?.horas == null ? 'No se queda sin hielo' : 'Hielo para ~' + horasRed(autSigue.horas), `${autSigue?.horas == null ? 'Lo que fabrica cubre las ventas esperadas y lo que se derrite' : 'Fabrica, pero las ventas esperadas y lo que se derrite se llevan más'}: hace ~${kgTxt(pAhora, 1)}/h · ${fuenteAut}`)}
          ${cajaBolsas}
        </div>`, { ancha: true, clase: 'card-stock', ayuda: `Ahora la máquina está <b>${a.falta ? 'con falta de hielo' : esc(C.ESTADO_PRODUCCION[a.estado] || 'sin dato').toLowerCase()}</b>. Es una estimación: hielo del último aviso + lo fabricado (${st.conTabla && Thora != null && tablaP.tanda ? `de a una tanda de ${kgTxt(tablaP.tanda.kg, 1)}, que cae al terminar; con ${numFmt.format(Thora)} °C cada tanda tarda ${numFmt.format(Math.round(tablaP.tanda.minutos(Thora) * 10) / 10)} min, ${kgTxt(pAhora, 1)}/h` : st.conTabla && Thora != null ? `cada hora, los kg/h del tramo de esa temperatura en la tabla de abajo; ahora ${kgTxt(pAhora, 2)}/h${bandaAhora ? ` (${bandaAhora.desde}–${bandaAhora.hasta} °C)` : ''}` : `horas en marcha × ${kgTxt(par.produccion_kg_h, 2)}/h, la producción cargada, hasta que llegue la temperatura`}) − lo vendido (pesado por la máquina) − lo derretido${conTemp ? ` (cada hora: ${kFmt(parM.derretimiento_kg_h_c)} kg × la temperatura de ${esc(lugar)} con el depósito lleno y la máquina parada, ${C.AJUSTE_PROD.derretimientoMarcha} veces eso mientras fabrica, y proporcionalmente menos con menos hielo; ahora ${kgTxt(a.estado === 'marcha' && mAhora > 0 ? mHay * mMarcha / mAhora : mHay, 2)}/h)` : ''}. Solo se cuenta que fabrica mientras la máquina dice «Fabricando hielo». Cuando aparece «Falta hielo» el depósito está en 0; desde ahí suma cada tanda que termina, aunque el aviso siga prendido. Si el aviso se repite sin que se haya vendido nada, el hielo que cayó sigue contando. Si ya tendría que haber más de ${C.FALTA_TANDAS_MAX} tandas y el aviso no se apaga, el hielo no está cayendo: queda en 0. Cuando avisa «Depósito lleno» está al 100 % y, parada, empieza a contar el derretimiento. ${reglaHueco} El margen ± sale de los errores reales de los avisos (el 80 % queda adentro); con pocos avisos se usa la cuenta de siempre.` });
    }
    // 1b) tandas lentas: cada tanda tiene hasta 30 min (13/12/2026)
    const ct = C.controlTandas(parM, st, vs, tablaP, t0, temp);
    if (ct.corridas.length) {
      const lentasP = ct.lentas.filter(c => c.hasta > r.desde && c.desde < r.hasta);
      const lin = c => `<li>${esc(C.fechaHoraTxt(c.desde))} → ${c.abierta ? 'sigue fabricando' : esc(C.fechaHoraTxt(c.hasta))}: <b>${horasTxt(c.minutos / 60)}</b> fabricando para ${c.necesarias} ${c.necesarias === 1 ? 'tanda' : 'tandas'} (~${kgTxt(c.faltaKg)}) · ${numFmt.format(Math.round(c.porTanda))} min por tanda${c.termina === 'lleno' ? ' · terminó lleno' : ''}</li>`;
      const ahoraLenta = ct.actual && ct.actual.lenta;
      h += tarjeta('Tiempo de las tandas' + titulo, `
        ${ahoraLenta ? `<div class="prod-kpis">${caja('falla', 'Está tardando de más', horasTxt(ct.actual.minutos / 60) + ' fabricando', `hacían falta ${ct.actual.necesarias} ${ct.actual.necesarias === 1 ? 'tanda' : 'tandas'} (~${kgTxt(ct.actual.faltaKg)}); a esta temperatura cada tanda debería tardar unos ${numFmt.format(Math.round(ct.actual.limiteMin))} min, más una de margen. Revisar el agua, el condensador y el gas.`)}</div>` : ''}
        ${lentasP.length ? `<p>Corridas que tardaron de más en el período:</p><ul>${lentasP.map(lin).join('')}</ul>`
          : `<p class="muted">${ahoraLenta ? 'Antes de esta, ninguna' : 'Ninguna'} corrida tardó de más en el período.</p>`}`,
        { ancha: true, ayuda: `Una tanda normal tarda unos ${tablaP.tanda ? numFmt.format(Math.round(tablaP.tanda.minutos20)) : '15 a 20'} min a 20 °C, y más con calor. La máquina no avisa cada tanda, solo cuándo empieza a fabricar y cuándo se llena; por eso se mira la corrida entera. Con el hielo que faltaba al arrancar, lo vendido y lo derretido se sabe cuántas tandas hacían falta. Cada una tiene la duración esperada a la temperatura de ese momento (unos ${numFmt.format(Math.round(ct.limiteMin))} min ahora), más una tanda de margen. Si no hay temperatura, se usan 30 min de respaldo. Si la corrida dura más, se marca: puede ser falta de agua, condensador sucio, poco gas o una protección que salta.` });
    }
    // 2) en el período
    if (!st.sinAncla) {
      const span = Math.min(r.hasta, t0) - r.desde;
      const ticks = [];
      if (span <= 2 * C.DIA) { for (let x = C.inicioDia(r.desde); x <= r.desde + span; x += 3 * H_) if (x >= r.desde) ticks.push({ ms: x, et: C.horaTxt(x).slice(0, 2) + ' h' }); }
      else { const paso = Math.ceil(span / C.DIA / 10); for (let x = C.inicioDia(r.desde) + C.DIA; x < r.desde + span; x += paso * C.DIA) ticks.push({ ms: x, et: C.fechaTxt(x).slice(0, 5) }); }
      const fin = Math.min(r.hasta, t0), N = 96, muestras = [];
      const tramosVenta = tramosVentaDe(m, r.desde, r.hasta, t0);
      const ubiT = C.ubicacionClimaStock(m);
      const tempT = ubiT ? tempDe({ ubicacion: ubiT }) : null;
      const serieT = typeof tempT === 'function' ? C.serieTempHoraria(tempT, r.desde, fin) : [];
      const mostrarTemp = !!(S.verTempStock && serieT.length);
      const lugarT = ubiT ? (ubiT.ciudad || 'la localidad cargada') : '';
      const enSinDato = ms => st.sinDato.find(u => ms >= u.desde && ms < u.hasta);
      for (let k = 0; k < N; k++) {
        const a1 = r.desde + span * k / N, b1 = r.desde + span * (k + 1) / N, medio = (a1 + b1) / 2, kg = C.stockEn(st.serieCompleta, medio), u = enSinDato(medio);
        const Tt = mostrarTemp && typeof tempT === 'function' ? tempT(medio) : null;
        const extraT = Tt != null && Number.isFinite(Tt) ? ' · ' + numFmt.format(Tt) + ' °C' : '';
        const fv = (tramosVenta || []).find(t => t.hasta > a1 && t.desde < b1) || C.fallaVentaEn(tramosVenta, medio);
        const tf = (st.tramos || []).find(t => t.falla && t.hasta > a1 && t.desde < b1);
        const extraV = (tf ? ' · parada: ' + C.txtTipoFalla(tf.falla).toLowerCase() : '') + (fv ? ' · falla de venta: ' + fv.txt + ' (' + C.duracionTxt(fv.hasta - fv.desde) + ')' : '');
        if (kg != null) {
          const pInc = (st.serieCompleta || []).some(p => p.incierto && p.kg != null && Math.abs(p.ms - medio) < span / N);
          muestras.push({ desde: a1, hasta: b1, tip: C.fechaHoraTxt(medio) + (pInc ? ' · estimación incierta · ~' : ' · ~') + kgTxt(kg) + extraT + extraV });
        }
        else if (u) muestras.push({ desde: a1, hasta: b1, tip: C.fechaHoraTxt(medio) + ' · sin dato: la máquina estuvo ' + (C.MOTIVO_HUECO[u.motivo] || 'sin conexión') + ' más de 15 min' + extraT + extraV });
      }
      const marcas = st.correcciones.map(c => ({ ms: c.ms, kg: c.real, clase: c.tipo, tip: `${c.tipo === 'lleno' ? 'Depósito lleno' : 'Falta hielo'} · ${C.fechaHoraTxt(c.ms)} · el modelo estimaba ${kgTxt(c.modelado)} (${c.error >= 0 ? '+' : ''}${kgTxt(c.error)})` }));
      if (st.ancla && st.ancla.ms >= r.desde && !marcas.some(x => x.ms === st.ancla.ms)) marcas.push({ ms: st.ancla.ms, kg: st.ancla.kg, clase: st.ancla.tipo, tip: (st.ancla.tipo === 'lleno' ? 'Depósito lleno' : 'Falta hielo') + ' · ' + C.fechaHoraTxt(st.ancla.ms) });
      const bandas = [...(st.tramos || []).filter(t => ['marcha', 'lleno', 'falla', 'parada', 'sin_conexion'].includes(t.estado)).map(t => ({ desde: t.desde, hasta: t.hasta, clase: t.estado + (t.falla ? ' f-' + t.falla : '') })),
        ...st.sinDato.map(u => ({ desde: u.desde, hasta: u.hasta, clase: 'sin_stock' })),
        ...tramosVenta.map(t => ({ desde: t.desde, hasta: t.hasta, clase: 'falla_venta f-' + C.tipoDeTramoVenta(t) }))];
      const graf = linea({ serie: st.serie, desde: r.desde, hasta: fin, max: par.capacidad_kg, fmtY: v => v + ' kg', ticks, muestras, marcas, bandas,
        temp: mostrarTemp ? serieT : null,
        vacio: st.sinDato.length ? 'Sin dato en todo el período: la máquina estuvo apagada o sin conexión y todavía no volvió a avisar' : 'Sin estimación en el período (todavía no había un aviso de la máquina)' });
      const btnTemp = ubiT ? `<button type="button" class="ley-temp" data-temp-stock aria-pressed="${S.verTempStock ? 'true' : 'false'}"><i class="temp"></i>Temperatura ambiente (°C)${lugarT ? ' · ' + esc(lugarT) : ''}</button>` : '';
      const avisoTemp = !ubiT ? '<p class="ayuda dato">No se muestra la temperatura: esta máquina no tiene localidad cargada (ciudad y coordenadas en las variables del stock o en la ficha de Máquinas).</p>'
        : !serieT.length ? `<p class="ayuda dato">${typeof tempT === 'function' ? 'No hay temperatura horaria para este período en ' + esc(lugarT) + '.' : 'Esperando la temperatura de ' + esc(lugarT) + '…'}</p>`
        : '';
      const ley = `<div class="prod-ley"><span><i class="lleno"></i>Hielo estimado (línea${tablaP.tanda ? ', sube de a una tanda' : ''}) · aviso de lleno</span><span><i class="marcha"></i>En marcha</span><span><i class="reposo"></i>Reposo · depósito lleno</span>${fallasDeTramos((st.tramos || []).filter(t => t.hasta > r.desde && t.desde < fin)).map(([k]) => `<span><i class="falla f-${k}"></i>Parada por falla: ${esc(C.txtTipoFalla(k).toLowerCase())}</span>`).join('')}${[...new Set(tramosVenta.map(C.tipoDeTramoVenta))].map(k => `<span><i class="falla_venta f-${k}"></i>No podía vender: ${esc(C.txtTipoFalla(k).toLowerCase())} (franja de arriba)</span>`).join('')}<span><i class="vacio-pt"></i>Aviso de vacío</span><span><i class="parada"></i>Parada · sin fabricar</span><span><i class="sin_stock"></i>Sin dato (apagada o sin conexión más de 15 min)</span><span>Línea punteada: estimación incierta después de un corte, hasta el próximo aviso</span>${btnTemp}</div>${avisoTemp}`;
      const cs = st.correcciones.slice().reverse();
      const err = C.resumenErrorStock(st.correcciones);
      const mae = err.mae;
      const difTxt = e => e == null || !Number.isFinite(e) ? '—' : (e >= 0 ? '+' : '') + kgTxt(e);
      const sesgoTxt = g => !g || !g.n ? '—' : `${difTxt(g.sesgo)} en ${g.n} aviso${g.n === 1 ? '' : 's'} (promedio ${kgTxt(g.mae, 1)} de diferencia)`;
      const horaTramo = t => t.hastaH == null ? `más de ${t.desdeH} h` : t.desdeH === 0 ? `menos de ${t.hastaH} h` : `${t.desdeH} a ${t.hastaH} h`;
      const filasH = err.porHoras.filter(t => t.n).map(t => `<tr><td>${horaTramo(t)}</td><td class="num">${t.n}</td><td class="num">${difTxt(t.sesgo)}</td><td class="num">${kgTxt(t.mae, 1)}</td></tr>`).join('');
      const resumenErr = cs.length ? `<p class="ayuda dato">Error con signo (positivo: el modelo estimó de más). Depósito lleno: ${sesgoTxt(err.lleno)}. Falta hielo: ${sesgoTxt(err.vacio)}.${err.sesgo != null ? ` En conjunto: ${difTxt(err.sesgo)}.` : ''}</p>
        ${filasH ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Horas desde el aviso anterior</th><th class="num">Avisos</th><th class="num">Error con signo</th><th class="num">Diferencia media</th></tr></thead><tbody>${filasH}</tbody></table></div>
        <p class="ayuda">Si el error con signo crece con las horas, el modelo se va desviando: suele ser producción o derretimiento mal calibrados.</p>` : ''}` : '';
      const tablaC = cs.length ? `${resumenErr}<details class="canales" data-persist="modelo-${esc(m.id)}"><summary>Ver cuánto se equivocó el modelo en los ${cs.length} avisos${mae != null ? ' (en promedio ' + kgTxt(mae) + ')' : ''}</summary><div class="tabla-scroll"><table class="tabla"><thead><tr><th>Cuándo</th><th>Aviso</th><th class="num">Estimado</th><th class="num">Real</th><th class="num">Diferencia</th><th class="num">Desde el aviso anterior</th></tr></thead><tbody>${cs.slice(0, 60).map(c =>
        `<tr><td>${C.fechaHoraTxt(c.ms)}</td><td>${c.tipo === 'lleno' ? 'Depósito lleno' : 'Falta hielo'}${c.origen === 'estado' ? ' (estado)' : ''}</td><td class="num">${kgTxt(c.modelado)}</td><td class="num">${kgTxt(c.real)}</td><td class="num">${difTxt(c.error)}</td><td class="num">${horasTxt(c.horas)}</td></tr>`).join('')}</tbody></table></div>
        <p class="ayuda">Si al llegar a «lleno» siempre estima de menos, la producción real es mayor; si estima de más, al revés. El primer aviso después de un tramo sin dato no se cuenta: ahí no había estimación.</p></details>` : '';
      h += tarjeta('Hielo en el depósito durante el período' + titulo, ley + graf + tablaC, { ancha: true, clase: 'card-stock', ayuda: 'Pasá el dedo o el mouse por el gráfico para ver los kilos estimados. Los puntos son los avisos de la máquina: ahí el cálculo se corrige al valor real. El fondo marca el estado: verde en marcha, azul en reposo con el depósito lleno, y un color distinto para cada falla que la paró (está en la leyenda). La franja de arriba marca una Falla de venta (balanza, bolsas o aire de empaque): la máquina puede seguir fabricando, pero no puede vender. Donde no hay línea, la máquina estuvo apagada o sin conexión más de 15 minutos y todavía no había vuelto a avisar. La temperatura ambiente de cada hora, en °C, usa el eje de la derecha: tocala en la leyenda para mostrarla u ocultarla.' });
    }
    h += tarjetaHistoriaBolsas(m, vs, r, t0, titulo);
    // 3) tabla de producción aprendida (no se guarda) y variables del modelo
    h += tarjeta('Producción según la temperatura' + titulo, htmlTablaProduccion(tablaP, temp, t0),
      { ancha: true, ayuda: 'Cada tramo es la producción de la máquina a esa temperatura ambiente. El stock usa el tramo de la temperatura de cada hora.' });
    const pd = C.produccionSegunDatos(parM, evs, vs, t0, temp, ex);
    const ORIGEN = { cargado: 'Cargado', por_defecto: 'Por defecto', sin_cargar: 'Sin cargar', datos: 'Según los datos' };
    // al llenarse desde 0 el depósito está en promedio por la mitad: se derrite la mitad
    const mLlenando = C.AJUSTE_PROD.derretimientoProporcional ? mMarcha / 2 : mMarcha;
    const llT = pAhora > mLlenando ? par.capacidad_kg / (pAhora - mLlenando) : null;
    const prodDatos = Thora != null && bandaAhora
      ? `${kgTxt(pAhora * 24)} cada 24 h (${kgTxt(pAhora, 1)}/h) a ${numFmt.format(Thora)} °C · tramo ${bandaAhora.desde}–${bandaAhora.hasta} °C · ${bandaAhora.origen === 'medido' ? 'según los datos' : 'sin datos en ese tramo'}`
      : (pd ? `${kgTxt(pd.kgDia)} cada 24 h (${kgTxt(pd.kgH, 1)}/h) · ${pd.llenados} llenado${pd.llenados > 1 ? 's' : ''} desde vacío · la tabla entra cuando llega la temperatura` : '—');
    const kDatosTxt = () => {
      if (!parM.ubicacion) return 'Falta cargar la ubicación: se usa el fijo';
      if (!conTemp) return 'Esperando la temperatura: mientras tanto se usa el fijo';
      const k = parM.derretimiento_kg_h_c;
      const de = tablaP.kFuente === 'datos' ? `Sale de ${tablaP.intervalos} intervalos entre avisos${par.derretimiento_kg_h_c != null ? ` (cargado: ${kFmt(par.derretimiento_kg_h_c)})` : ''}` : `Con ${tablaP.intervalos} intervalo${tablaP.intervalos === 1 ? '' : 's'} todavía no alcanza para calcularlo (hacen falta ${C.AJUSTE_PROD.minIntervalosK})`;
      return `${de} · ${mMarcha !== mAhora ? `ahora ${kgTxt(mAhora, 2)}/h parada y ${kgTxt(mMarcha, 2)}/h fabricando` : `ahora ${kgTxt(mAhora, 2)}/h`}${Tahora != null ? ' con ' + numFmt.format(Tahora) + ' °C' : ''} · a 15 °C ${kgTxt(k * 15, 2)}/h · a 35 °C ${kgTxt(k * 35, 2)}/h parada${C.AJUSTE_PROD.derretimientoProporcional ? ' (con el depósito lleno; con la mitad, la mitad)' : ''}`;
    };
    const filasV = C.VARIABLES_STOCK.map(([k, etq, uni, para]) => {
      const datos = k === 'produccion_kg_dia' ? prodDatos : k === 'derretimiento_kg_h_c' ? kDatosTxt()
        : k === 'kg_tanda' ? (tablaP.tanda ? (tablaP.tanda.kgDatos != null ? `Los datos dan ${kgTxt(tablaP.tanda.kgDatos, 1)} por tanda` : '—') + ` · una tanda tarda ${numFmt.format(Math.round(tablaP.tanda.minutos20 * 10) / 10)} min a 20 °C (${tablaP.ciclos} medidas)` : 'Hacen falta la ubicación y al menos ' + C.AJUSTE_PROD.minCiclos + ' tandas medidas') : '—';
      const v = parM[k], f = (parM.fuente || {})[k];
      const valor = v == null ? '—' : `<b>${k === 'derretimiento_kg_h_c' ? kFmt(v) : numFmt.format(v)}</b> ${esc(uni)}`;
      const origen = ORIGEN[f] + (f === 'por_defecto' ? ' (' + numFmt.format(C.STOCK_DEFECTO[k]) + ')' : f === 'sin_cargar' ? (k === 'kg_tanda' ? '' : ' (se usa el fijo)') : '');
      return `<tr><td><b>${esc(etq)}</b><br><span class="muted">${esc(para)}</span></td><td class="num">${valor}</td><td>${origen}</td><td>${datos}</td></tr>`;
    }).join('') + `<tr><td><b>Ubicación para la temperatura</b><br><span class="muted">Ciudad de la máquina: de ahí sale la temperatura de cada hora (Open-Meteo).</span></td>
      <td class="num">${parM.ubicacion ? esc(parM.ubicacion.ciudad || '') + ' <span class="muted">(' + parM.ubicacion.lat + ', ' + parM.ubicacion.lon + ')</span>' : '—'}</td>
      <td>${parM.ubicacion ? 'Cargado' : 'Sin cargar'}</td><td>${Thora != null ? 'Ahora ' + numFmt.format(Thora) + ' °C' : (parM.ubicacion ? 'Esperando la temperatura' : 'Sin ubicación no hay temperatura: no se usa la tabla')}</td></tr>`;
    const origenP = st.conTabla && Thora != null ? 'Tabla de temperatura' : 'Producción cargada';
    const derivadas = `<tr><td>Producción por hora, ahora</td><td class="num">${kgTxt(pAhora, 2)}/h</td><td>${origenP}</td><td>${par.produccion_kg_h !== pAhora ? 'Cargada: ' + kgTxt(par.produccion_kg_h, 2) + '/h a 20 °C' : '—'}</td></tr>
      <tr><td>Ganancia neta fabricando, con el depósito casi lleno (producción − derretimiento ${conTemp ? 'de ahora' : 'fijo'})</td><td class="num">${kgTxt(pAhora - mMarcha, 2)}/h</td><td>Calculado</td><td>—</td></tr>
      <tr><td>Llenado desde vacío sin ventas</td><td class="num">${llT != null ? horasTxt(llT) : 'No se llena'}</td><td>Calculado</td><td>${pd ? 'Último medido: ' + horasTxt(pd.ultimo.marcha / H_) + ' fabricando (' + horasTxt(pd.ultimo.dur / H_) + ' en total)' : 'Sin llenados desde vacío registrados'}</td></tr>`;
    h += tarjeta('Variables del modelo' + titulo, `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Variable</th><th class="num">Valor que se usa</th><th>Origen</th><th>Según los datos de la máquina</th></tr></thead><tbody>${filasV}${derivadas}</tbody></table></div>${boton}`,
      { ancha: true, ayuda: 'Los valores por defecto sirven hasta que cargues los de esta máquina. La producción que usa el stock es la de la tabla de arriba: el valor cargado es la referencia a 20 °C para los tramos sin datos. El derretimiento por grado sale de los datos cuando hay suficientes intervalos entre avisos; si no, se usa el cargado.' });
  }
  return h + '</div>';
}
const H_ = 3600000;
function formStock(id) {
  const m = S.maquinas[id] || {}, s = m.stock || {};
  abrirModal(`<h2>Variables del stock · ${esc(m.nombre || id)}</h2>
    <form id="form-stock" class="form" data-id="${esc(id)}">
      ${C.VARIABLES_STOCK.map(([k, etq, uni, para]) => `<label>${esc(etq)} (${esc(uni)})<input name="${k}" inputmode="decimal" value="${esc(s[k] ?? '')}" placeholder="${C.STOCK_DEFECTO[k] == null ? 'Vacío: se usa el fijo' : 'Por defecto ' + numFmt.format(C.STOCK_DEFECTO[k])}"><span class="muted">${esc(para)}</span></label>`).join('')}
      <label>Ciudad de la máquina<input name="ciudad" value="${esc(s.ciudad ?? '')}" placeholder="Ej.: Rosario"><span class="muted">Solo para mostrar.</span></label>
      <label>Ubicación (latitud, longitud)<input name="ubicacion" value="${esc(s.lat != null && s.lon != null ? s.lat + ', ' + s.lon : '')}" placeholder="Ej.: -32.95, -60.66"><span class="muted">De ahí sale la temperatura de cada hora.</span></label>
      <p class="ayuda" style="grid-column:1/-1">Dejá vacío para usar el valor por defecto. El derretimiento por grado se calibra con los datos de la máquina.</p>
      <h3 style="grid-column:1/-1;margin:.6em 0 0">Aviso de bolsas</h3>
      <label>Avisar con esta cantidad de bolsas o menos<input name="umbral_bolsas" inputmode="numeric" value="${esc(m.bolsas_aviso?.umbral_bolsas ?? '')}" placeholder="Por defecto ${C.BOLSAS_AVISO_DEF.umbral_bolsas}"><span class="muted">Cada máquina puede tener el suyo (una que vende mucho necesita más margen).</span></label>
      <label>Avisar si alcanzan para menos de (horas)<input name="umbral_horas" inputmode="numeric" value="${esc(m.bolsas_aviso?.umbral_horas ?? '')}" placeholder="Por defecto ${C.BOLSAS_AVISO_DEF.umbral_horas}"><span class="muted">Con el ritmo del mejor día de las últimas 4 semanas. 0 = no avisar por horas.</span></label>
      <h3 style="grid-column:1/-1;margin:.6em 0 0">Mantenimiento del agua</h3>
      <label>Cambio de filtro cada (kg vendidos)<input name="agua_cada_kg" inputmode="numeric" value="${esc(m.mantenimiento_agua?.cada_kg ?? '')}" placeholder="Vacío: no se sigue"><span class="muted">Según la dureza del agua del lugar.</span></label>
      <label>Último cambio<input name="agua_ultimo" type="date" value="${m.mantenimiento_agua?.ultimo_ms ? C.claveDia(m.mantenimiento_agua.ultimo_ms) : ''}"><span class="muted">Desde ese día se cuentan los kg. Al cambiarlo, poné la fecha nueva.</span></label>
      <p class="ayuda" style="grid-column:1/-1">El aviso «Pocas bolsas en la máquina» se elige por persona en la solapa Notificaciones (email o celular). Llega una vez y vuelve a avisar recién después de que se carguen bolsas.</p>
      <div class="acc"><button class="btn primario">Guardar</button></div><p class="form-msg"></p></form>`);
}

// ---------- COSTOS (máquinas de hielo): electricidad (marcha y stand by) + bolsas → costo del hielo y ganancia real ----------
function vCostos() {
  const r = periodoActual(), t0 = ahora();
  const maqs = maquinasVisibles().filter(C.esHielo);
  const kw = x => x == null ? 'Sin dato' : x.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' kW';
  const kwhTxt = x => x == null ? 'Sin dato' : numFmt.format(Math.round(x * 10) / 10) + ' kWh';
  const hTxt = x => numFmt.format(Math.round(x * 10) / 10) + ' h';
  const FUENTE = { medido: 'calculado con el medidor', manual: 'cargado a mano', estimado: 'estimado' };
  const consumo = (usado, calc, fuente) => `${kw(usado)} · ${FUENTE[fuente]}${fuente === 'manual' && calc != null ? ` · el medidor da ${kw(calc)}` : ''}`;
  const editable = S.rol === 'admin' || S.rol === 'demo';
  let h = '<div class="grid">';
  for (const m of maqs) {
    const evs = eventosDe(m.id);
    const vs = todasVentas().filter(v => v.maquina_id === m.id);
    const exC = extraHielo(m), c = C.costosHielo(m, vs, evs, C.desdeOperacion(r.desde, corteDe(m.id)), r.hasta, t0, exC), mod = c.modelo, cf = m.costos || {};
    const titulo = maqs.length > 1 ? ' · ' + (m.nombre || m.id) : '';
    const boton = editable ? `<button class="btn" data-costos="${esc(m.id)}">Cargar lecturas y precios</button>` : '';
    const faltan = C.faltanCostosHielo(c);
    const avisos = [faltan.length ? 'Falta cargar ' + faltan.join(', ').replace(/, ([^,]*)$/, ' y $1') + '.' : '',
      c.horas.sinDato > 0.05 ? `${hTxt(c.horas.sinDato)} del período sin eventos de la máquina: esas horas no se cuentan en la electricidad.` : ''].filter(Boolean);
    // 1) resultado
    const caja = (cls, et, val, sub) => `<div class="prod-kpi ${cls}"><span>${et}</span><b>${val}</b><span>${sub}</span></div>`;
    h += tarjeta('Costo del hielo y ganancia real' + titulo, `
      ${avisos.map(a => `<p class="aviso-c">${esc(a)}</p>`).join('')}
      <div class="prod-kpis">
        ${caja('ciclo', 'Ingreso', pesos(c.ingreso), `${c.ventas} ventas · ${numFmt.format(Math.round(c.kg))} kg${c.comision || c.devuelto ? ' · descontadas comisiones y devoluciones' : ''}`)}
        ${caja('lleno', 'Electricidad', c.costoElec != null ? pesos(c.costoElec) : 'Sin dato', `${kwhTxt(c.kwh)}${c.precio ? ' a ' + pesos(c.precio) + '/kWh' : ''}${mod.fuente.marcha === 'estimado' ? ' · consumo estimado' : ''}`)}
        ${caja('lleno', 'Bolsas', c.costoBolsas != null ? pesos(c.costoBolsas) : 'Sin dato', `${numFmt.format(c.bolsas)} bolsas${c.bolsaPrecio != null ? ' a ' + pesos(c.bolsaPrecio) : ''}`)}
        ${caja('falla', 'Costo total', pesos(c.costo), c.completo ? 'electricidad + bolsas' : 'incompleto: faltan datos')}
        ${caja('marcha', 'Ganancia real', pesos(c.ganancia), c.margen != null ? pctFmt.format(c.margen) + ' del ingreso' : '—')}
      </div>
      ${tortaCostos(c)}
      ${c.porKg ? (() => { const b4 = c.porBolsa4, col = f => b4 ? `<td class="num">${f(b4)}</td>` : '', d = x => x != null ? pesos(x) : 'Sin dato';
        return `<div class="tabla-scroll"><table class="tabla"><thead><tr><th></th><th class="num">Por kilo vendido</th>${b4 ? `<th class="num">Por bolsa de 4 kg <span class="muted">(${b4.ventas} vendidas)</span></th>` : ''}</tr></thead><tbody>
        <tr><td>Precio cobrado</td><td class="num">${pesos(c.porKg.precio)}</td>${col(b => pesos(b.precio))}</tr>
        <tr><td>Electricidad</td><td class="num">${d(c.porKg.elec)}</td>${col(b => d(b.elec))}</tr>
        <tr><td>Bolsa</td><td class="num">${d(c.costoBolsas != null ? c.costoBolsas / c.kg : null)}</td>${col(b => d(b.bolsa))}</tr>
        <tr><td>Costo total</td><td class="num">${pesos(c.porKg.costo)}</td>${col(b => pesos(b.costo))}</tr>
        <tr><td><b>Ganancia</b></td><td class="num"><b>${pesos(c.porKg.ganancia)}</b></td>${col(b => `<b>${pesos(b.ganancia)}</b>`)}</tr></tbody></table></div>`; })() : ''}
      ${boton}`, { ancha: true, extra: '',
      ayuda: 'Ingreso = lo cobrado menos comisiones de Mercado Pago y devoluciones. Electricidad = horas en marcha × consumo en marcha + horas paradas × consumo en stand by, por el precio del kWh. Bolsas = bolsas vendidas × costo de la bolsa.' });
    // 2) modelo de consumo
    const tablaT = mod.tramos.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Desde</th><th>Hasta</th><th class="num">kWh medidos</th><th class="num">Marcha</th><th class="num">Parada</th><th class="num">Apagada</th><th class="num">kWh del modelo</th><th>Nota</th></tr></thead><tbody>${mod.tramos.map(t => {
      const est = mod.kwMarcha * t.hMarcha + mod.kwStandby * t.hParada;
      return `<tr><td>${C.fechaHoraTxt(t.desde)}</td><td>${C.fechaHoraTxt(t.hasta)}</td><td class="num">${numFmt.format(Math.round(t.kwh * 10) / 10)}</td><td class="num">${hTxt(t.hMarcha)}</td><td class="num">${hTxt(t.hParada)}</td><td class="num">${t.hApagada ? hTxt(t.hApagada) : '—'}</td>
        <td class="num">${t.valido ? numFmt.format(Math.round(est * 10) / 10) : '—'}</td><td>${esc(t.motivo || '')}</td></tr>`; }).join('')}</tbody></table></div>`
      : '<div class="vacio">Todavía no hay dos lecturas del medidor</div>';
    h += tarjeta('Consumo eléctrico de la máquina' + titulo, `
      ${mod.aviso ? `<p class="aviso-c">${esc(mod.aviso)}</p>` : ''}
      <div class="app-filas">
        <div class="app-fila azul"><span class="et">En producción (fabricando)</span><span class="val dato">${consumo(mod.kwMarcha, mod.kwMarchaCalc, mod.fuente.marcha)}</span></div>
        <div class="app-fila azul"><span class="et">En stand by (parada)</span><span class="val dato">${consumo(mod.kwStandby, mod.kwStandbyCalc, mod.fuente.standby)}</span></div>
        <div class="app-fila azul"><span class="et">Precio del kWh</span><span class="val dato">${c.precio ? pesos(c.precio) : 'Sin dato'}</span></div>
        <div class="app-fila azul"><span class="et">Costo de la bolsa</span><span class="val dato">${c.bolsaPrecio != null ? pesos(c.bolsaPrecio) : 'Sin dato'}</span></div>
      </div>
      <h3>Lecturas del medidor</h3>${tablaT}${boton}`, { ancha: true,
      ayuda: 'Con dos lecturas del medidor y las horas en marcha y paradas que anotó la máquina entre medio se calcula el consumo. El consumo en stand by se mide solo si hay tramos bien distintos (uno con mucha fabricación y otro con el depósito lleno); mientras tanto se usa el cargado a mano o el estimado. Las horas marcadas como «apagada» cuentan como consumo cero.' });
    // 3) por día
    const dias = [];
    for (let d = C.inicioDia(r.desde); d < Math.min(r.hasta, t0); d += C.DIA) {
      const x = C.costosHielo(m, vs, evs, d, d + C.DIA, t0, exC);
      if (x.ventas || x.horas.marcha) dias.push([d, x]);
    }
    if (dias.length > 1) h += tarjeta('Día por día' + titulo, `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Día</th><th class="num">Marcha</th><th class="num">kWh</th><th class="num">Electricidad</th><th class="num">Bolsas</th><th class="num">Ingreso</th><th class="num">Ganancia</th></tr></thead><tbody>${dias.reverse().map(([d, x]) =>
      `<tr><td>${C.fechaTxt(d)}</td><td class="num">${hTxt(x.horas.marcha)}</td><td class="num">${x.kwh != null ? numFmt.format(Math.round(x.kwh)) : '—'}</td><td class="num">${x.costoElec != null ? pesos(x.costoElec) : '—'}</td>
        <td class="num">${x.costoBolsas != null ? pesos(x.costoBolsas) : x.bolsas}</td><td class="num">${pesos(x.ingreso)}</td><td class="num"><b>${pesos(x.ganancia)}</b></td></tr>`).join('')}</tbody></table></div>`, { ancha: true });
  }
  return h + '</div>';
}
// Torta de los costos: en qué se va lo cobrado (electricidad, bolsas y lo que queda de ganancia).
// Si hubo pérdida, la ganancia no entra en una torta: se muestra cómo se reparte el costo y cuánto faltó.
function tortaCostos(c) {
  const elec = c.costoElec ?? 0, bol = c.costoBolsas ?? 0, gan = c.ganancia ?? 0;
  if (!(c.ingreso > 0) && !(elec + bol > 0)) return '';
  const partes = [
    { nombre: 'Electricidad', valor: elec, txt: c.costoElec != null ? pesos(elec) : 'sin dato', clase: 's1' },
    { nombre: 'Bolsas', valor: bol, txt: c.costoBolsas != null ? pesos(bol) : 'sin dato', clase: 's2' },
  ];
  const perdida = gan < 0;
  if (!perdida) partes.push({ nombre: 'Ganancia', valor: gan, txt: pesos(gan), clase: 's3' });
  const nota = [perdida ? `Los costos superaron a lo cobrado en ${pesos(-gan)}: la torta muestra cómo se reparte el costo.` : '',
    !c.completo ? 'Faltan datos de costos: la ganancia real puede ser menor.' : ''].filter(Boolean);
  return `<h3>${perdida ? 'Cómo se reparte el costo' : 'En qué se va lo cobrado'}</h3>
    ${torta(partes, perdida ? { centro: pesos(elec + bol), subcentro: 'costo total' } : { centro: pesos(c.ingreso), subcentro: 'cobrado' })}
    ${nota.map(n => `<p class="ayuda">${esc(n)}</p>`).join('')}`;
}
function formCostos(id) {
  const m = S.maquinas[id] || {}, c = m.costos || {}, v = k => c[k] ?? '', kwDef = C.CONSUMO_DEFECTO;
  const ls = (c.lecturas || []).slice().sort((a, b) => b.ms - a.ms);
  abrirModal(`<h2>Costos · ${esc(m.nombre || id)}</h2>
    <form id="form-costos" class="form" data-id="${esc(id)}">
      <label>Precio del kWh ($)<input name="precio_kwh" inputmode="decimal" value="${esc(v('precio_kwh'))}" placeholder="Ej. 180"></label>
      <label>Costo de una bolsa ($)<input name="costo_bolsa" inputmode="decimal" value="${esc(v('costo_bolsa'))}" placeholder="Ej. 45"></label>
      <h3 style="grid-column:1/-1">Nueva lectura del medidor</h3>
      <label>Fecha y hora<input name="l_ms" type="datetime-local" value=""></label>
      <label>kWh que marca el medidor<input name="l_kwh" inputmode="decimal" placeholder="Ej. 12345,6"></label>
      <label style="grid-column:1/-1">Nota (opcional)<input name="l_nota" maxlength="120" placeholder="Ej. depósito lleno, máquina parada"></label>
      <label class="check" style="grid-column:1/-1"><input type="checkbox" name="l_apagada" value="1"> En los cortes de conexión desde la lectura anterior, la máquina estuvo apagada</label>
      ${ls.length ? `<div style="grid-column:1/-1"><h3>Lecturas cargadas</h3>${ls.map((l, i) => `<p><b>${C.fechaHoraTxt(l.ms)} · ${numFmt.format(l.kwh)} kWh</b>${l.nota ? ' · ' + esc(l.nota) : ''}</p>
        ${i < ls.length - 1 ? `<label class="check"><input type="checkbox" name="apagada" value="${l.ms}"${l.cortes_apagada === true ? ' checked' : ''}> Apagada en los cortes desde la lectura anterior</label>` : ''}
        <label class="check"><input type="checkbox" name="borrar" value="${l.ms}"> Borrar esta lectura</label>`).join('')}</div>` : ''}
      <details data-persist="costos-manual" style="grid-column:1/-1"><summary>Cargar el consumo a mano (opcional)</summary>
        <p class="ayuda">Si lo dejás vacío se calcula con las lecturas. Lo que no se pueda medir usa el estimado de una ICE-450: ${kwDef.kw_marcha.toLocaleString('es-AR')} kW en producción y ${kwDef.kw_standby.toLocaleString('es-AR')} kW en stand by.</p>
        <label>En producción (kW)<input name="kw_marcha" inputmode="decimal" value="${esc(v('kw_marcha'))}"></label>
        <label>En stand by (kW)<input name="kw_standby" inputmode="decimal" value="${esc(v('kw_standby'))}"></label>
      </details>
      <div class="acc"><button class="btn primario">Guardar</button></div><p class="form-msg"></p></form>`);
}

// Cambiar ajustes de la máquina de hielo (como «Function Settings» + «Sync to device» de la app).
// Se manda solo lo que cambió, junto con el bloque leído (base): si la máquina cambió en el medio, el servidor no toca nada.
function formAjustes(id) {
  const m = S.maquinas[id] || {}, cf = m.hielo?.config || {};
  if (cf.formato !== 'ice' || !cf.raw) return avisar('Todavía no se leyeron los ajustes de esta máquina. Probá con «Actualizar ahora».');
  const val = valoresAjustesMaq(m);
  const inp = k => {
    const [tipo, etq, v] = val[k];
    if (/_seleccion$/.test(k)) return `<select name="${k}" aria-label="${esc(etq)}">${v == null ? '<option value="">Sin dato</option>' : ''}${Object.entries(SELECCION_TXT).map(([c, t]) =>
      `<option value="${c}"${String(v) === c ? ' selected' : ''}>${c} · ${t}</option>`).join('')}</select>`;
    return `<input name="${k}" ${tipo === 'hora' ? 'type="time"' : 'inputmode="decimal"'} value="${esc(v ?? '')}" aria-label="${esc(etq)}">`;
  };
  abrirModal(`<h2>Cambiar ajustes · ${esc(m.nombre || id)}</h2>
    <form id="form-ajustes" class="form" data-id="${esc(id)}">
      <div class="sets-aj" style="grid-column:1/-1"><h3>Sets de ajustes guardados</h3>
        <div class="sets-fila"><select id="set-elegido" aria-label="Set guardado"><option value="">Cargando…</option></select>
          <button type="button" class="btn" data-set="cargar">Cargar en el formulario</button>
          <button type="button" class="btn" data-set="guardar">Guardar el formulario como set</button>
          ${S.rol === 'admin' ? '<button type="button" class="btn" data-set="borrar">Borrar el set</button>' : ''}</div>
        <p class="ayuda" id="set-info">Cargar un set solo completa el formulario: no se envía nada hasta que apretás «Enviar a la máquina». Los valores que quedan distintos de los de la máquina se marcan en amarillo.</p></div>
      ${AJ_GENERALES.map(([k, etq]) => `<label>${esc(etq)}${inp(k)}</label>`).join('')}
      ${val.bolsas ? `<label>Sumar bolsas (rollo parcial)<input name="sumar_bolsas" data-no-ajuste inputmode="numeric" placeholder="Ej.: 150" aria-label="Bolsas a sumar">
        <span class="muted" id="sumar-bolsas-txt">Escribí cuántas cargaste y se suman a las ${esc(val.bolsas[2] ?? '0')} que tiene ahora.</span></label>` : ''}
      <div style="grid-column:1/-1"><h3>Canales</h3>${bloqueCanales(id, cfAjustes(cf).canales || [], c => `<tr class="${c.seleccion != null && c.tipo === 0 ? 'sin-uso' : ''}"><td>${esc(nombreCanal(m, c.canal, 'tecnico'))}</td>${AJ_CANAL.map(([k]) => `<td class="${k === 'seleccion' ? '' : 'num'}">${inp(`c${c.canal}_${k}`)}</td>`).join('')}</tr>`, { form: true })}</div>
      <p class="ayuda" style="grid-column:1/-1">Leídos el ${C.fechaHoraTxt(m.hielo.config_ms)}.${bolsasEnVivo(m) != null ? ` Las bolsas son las que informó la máquina el ${C.fechaHoraTxt(m.hielo.estado_ms)} (baja sola con cada venta; si se vende una mientras tanto, el cambio se graba igual).` : ''} Solo se envían los valores que cambies. La máquina los toma en el momento, aunque haya alguien comprando, y también se pone en hora su reloj. Si alguien los cambió en la máquina mientras tanto, no se envía nada. El peso (AD) es la calibración de la balanza: cambialo solo después de medir con hielo y báscula.</p>
      <div class="acc"><button class="btn primario">Enviar a la máquina</button></div><p class="form-msg"></p></form>`);
  cargarSetsAjustes();
}

// ---------- Sets de ajustes (vending_ajustes_sets): juegos completos de ajustes guardados para pasar de una placa a otra ----------
// { nombre, nota?, valores: { clave: valor como en el formulario }, origen?: { maquina_id, maquina, mcn, config_ms }, creado_por, uid, creado_ms }
async function cargarSetsAjustes() {
  const sel = $('#set-elegido'); if (!sel) return;
  try {
    if (DEMO) S.setsAjustes = S.setsAjustes || [];
    else {
      const { collection, getDocs } = fb.fs;
      const snap = await getDocs(collection(fb.db, 'vending_ajustes_sets'));
      S.setsAjustes = []; snap.forEach(d => S.setsAjustes.push({ id: d.id, ...d.data() }));
    }
    S.setsAjustes.sort((a, b) => (b.creado_ms || 0) - (a.creado_ms || 0));
    sel.innerHTML = S.setsAjustes.length ? '<option value="">Elegí un set…</option>' + S.setsAjustes.map(s =>
      `<option value="${esc(s.id)}">${esc(s.nombre)}${s.creado_ms ? ' · ' + C.fechaTxt(s.creado_ms) : ''}</option>`).join('') : '<option value="">Todavía no hay sets guardados</option>';
  } catch (e) { sel.innerHTML = '<option value="">No se pudieron leer los sets</option>'; console.warn('sets', e.code || e); }
}
function marcarDistintos(f) {
  const val = valoresAjustesMaq(S.maquinas[f.dataset.id]);
  let n = 0;
  for (const [k, [tipo, etq, actual]] of Object.entries(val)) {
    const el = f.elements[k]; if (!el) continue;
    let v; try { v = normAjuste(tipo, el.value, etq); } catch { v = '?'; }
    const dist = v != null && v !== actual; el.classList.toggle('aj-distinto', dist); if (dist) n++;
  }
  return n;
}
async function accionSet(que) {
  if (que !== 'cargar') exigirNoSimple('set');
  const f = $('#form-ajustes'), sel = $('#set-elegido'), info = $('#set-info'); if (!f || !sel) return;
  const set = (S.setsAjustes || []).find(s => s.id === sel.value);
  if (que === 'cargar') {
    if (!set) return info.textContent = 'Elegí primero un set de la lista.';
    let puestos = 0;
    for (const [k, v] of Object.entries(set.valores || {})) { const el = f.elements[k]; if (el) { el.value = v; puestos++; } }
    const n = marcarDistintos(f);
    info.textContent = `Set «${set.nombre}» cargado (${puestos} valores${set.origen?.maquina ? ', tomados de ' + set.origen.maquina : ''}). ${n ? n + ' quedan distintos de los de la máquina (en amarillo).' : 'Todos coinciden con los de la máquina.'} Revisalos y, si está bien, apretá «Enviar a la máquina».`
      + (set.nota ? ' Nota del set: ' + set.nota : '');
    return;
  }
  if (que === 'guardar') {
    const nombre = (prompt('Nombre del set (por ejemplo: «Placa repuesto» o «Precios verano 2027»):') || '').trim();
    if (!nombre) return;
    const id = f.dataset.id, m = S.maquinas[id] || {}, val = valoresAjustes(m.hielo?.config || {}), valores = {};
    try { for (const [k, [tipo, etq]] of Object.entries(val)) { const v = normAjuste(tipo, f.elements[k]?.value, etq); if (v != null) valores[k] = v; } }
    catch (er) { return info.textContent = er.message; }
    const datos = { nombre: nombre.slice(0, 80), valores, origen: { maquina_id: id, maquina: m.nombre || id, mcn: m.mcn || (id.startsWith('HIELO-') ? id.slice(6) : ''), config_ms: m.hielo?.config_ms || null },
      creado_por: S.email, uid: S.uid, creado_ms: ahora() };
    if (DEMO) { S.setsAjustes = [{ id: 'demo-' + ahora(), ...datos }, ...(S.setsAjustes || [])]; }
    else {
      try { const { collection, addDoc } = fb.fs; await addDoc(collection(fb.db, 'vending_ajustes_sets'), datos); if (S.rol === 'admin') auditar('set_ajustes_guardado', { nombre, maquina_id: id }).catch(() => {}); }
      catch (er) { return info.textContent = er.code === 'permission-denied' ? 'Tu acceso no permite guardar sets.' : (er.message || String(er)); }
    }
    await cargarSetsAjustes();
    info.textContent = `Guardado el set «${nombre}» con ${Object.keys(valores).length} valores del formulario.`;
    return;
  }
  if (que === 'borrar') {
    if (!set) return info.textContent = 'Elegí primero el set a borrar.';
    if (!confirm(`¿Borrar el set «${set.nombre}»? No cambia nada en las máquinas.`)) return;
    try { if (!DEMO) { const { doc, deleteDoc } = fb.fs; await deleteDoc(doc(fb.db, 'vending_ajustes_sets', set.id)); auditar('set_ajustes_borrado', { nombre: set.nombre }).catch(() => {}); } else S.setsAjustes = S.setsAjustes.filter(s => s.id !== set.id); }
    catch (er) { return info.textContent = er.message || String(er); }
    await cargarSetsAjustes(); info.textContent = `Set «${set.nombre}» borrado.`;
  }
}

// ---------- EVENTOS (máquinas de hielo): marcha y parada de la producción + historial ----------
function vEventos() {
  const r = periodoActual(), t0 = ahora();
  const conQr = maquinasVisibles().filter(m => fichaEsp32(m));
  const maqs = maquinasVisibles().filter(m => C.esHielo(m) || fichaEsp32(m));
  let h = '<div class="grid">';
  const hs = ms => {                                     // 3 h 25 min
    const m = Math.round(ms / 60000);
    if (m >= 1440) return numFmt.format(Math.round(m / 60)) + ' h';
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  };
  const detalleLlenado = p => {
    const c = p.ciclos, rep = p.reposiciones.length ? ` · ${p.reposiciones.length} reposicion${p.reposiciones.length > 1 ? 'es' : ''} de ${hs(p.reposicionMediaMs)} en promedio` : '';
    if (!c.length) return 'Sin llenados desde vacío en el período' + rep;
    if (c.length === 1) return `De ${C.horaTxt(c[0].desde)} a ${C.horaTxt(c[0].hasta)}${c[0].pausa ? ' · incluye ' + hs(c[0].pausa) + ' parada por falla o protección' : ''}${rep}`;
    const pausa = c.reduce((s, x) => s + x.pausa, 0) / c.length;
    return `Promedio de ${c.length} llenados${pausa >= 60000 ? ' · incluye ' + hs(pausa) + ' de paradas en promedio' : ''}${rep}`;
  };
  for (const m of maqs.filter(C.esHielo)) {
    const evsM = eventosDe(m.id);
    const desdeEv = C.desdeOperacion(r.desde, corteDe(m.id));
    const p = C.produccion(evsM, desdeEv, r.hasta, t0, extraHielo(m));
    const titulo = 'Producción de hielo' + (maqs.length > 1 ? ' · ' + (m.nombre || m.id) : '');
    if (!p.tramos.length || p.tot.sin_dato === p.tramos.reduce((s, t) => s + t.hasta - t.desde, 0)) {
      h += tarjeta(titulo, '<div class="vacio">Sin eventos de fabricación de la máquina en el período</div>', { ancha: true });
      h += tarjetaNubeFallos(m, r, maqs.length > 1);
      continue;
    }
    const conDato = p.tot.marcha + p.tot.lleno + p.tot.falla + p.tot.parada;
    const pct = x => conDato ? ' · ' + pctFmt.format(x / conDato) : '';
    const v = (m.hielo || {}).valores || {};
    const ahoraTxt = v.S4 == null ? '' : `<p class="sub">Ahora, según el estado de la máquina: <b>${v.S4 ? 'fabricando hielo' : v.S5 ? 'depósito lleno, sin fabricar' : 'sin fabricar'}</b>${(m.hielo || {}).estado_ms ? ' · leído ' + C.fechaHoraTxt(m.hielo.estado_ms) : ''}</p>`;
    const kpis = `<div class="prod-kpis">
      <div class="prod-kpi marcha"><span>En marcha</span><b>${hs(p.tot.marcha)}</b><span>${pct(p.tot.marcha).slice(3) || '—'} del tiempo con datos</span></div>
      <div class="prod-kpi lleno"><span>Parada · depósito lleno</span><b>${hs(p.tot.lleno)}</b><span>${pct(p.tot.lleno).slice(3) || '—'}</span></div>
      <div class="prod-kpi falla"><span>${esc(C.ESTADO_PRODUCCION.falla)}</span><b>${hs(p.tot.falla)}</b><span>${pct(p.tot.falla).slice(3) || '—'}</span>${fallasDeTramos(p.tramos).map(([k, ms]) => `<span>${puntoFalla(k)}${esc(C.txtTipoFalla(k))}: ${hs(ms)}</span>`).join('')}</div>
      ${p.tot.parada ? `<div class="prod-kpi parada"><span>${esc(C.ESTADO_PRODUCCION.parada)}</span><b>${hs(p.tot.parada)}</b><span>${pct(p.tot.parada).slice(3) || '—'}</span></div>` : ''}
      ${p.tot.sin_conexion ? `<div class="prod-kpi sin_conexion"><span>Sin conexión</span><b>${hs(p.tot.sin_conexion)}</b><span>desenchufada o sin internet: no se cuenta como fabricando</span></div>` : ''}
      <div class="prod-kpi ciclo"><span>Llenado del depósito desde vacío</span><b>${p.llenadoMedioMs ? hs(p.llenadoMedioMs) : '—'}</b><span>${detalleLlenado(p)}</span></div>
    </div>`;
    const dias = C.produccionPorDia(p.tramos, desdeEv, Math.min(r.hasta, t0));
    const sinVenta = tramosVentaDe(m, desdeEv, Math.min(r.hasta, t0), t0), tiposP = fallasDeTramos(p.tramos), tiposV = [...new Set(sinVenta.map(C.tipoDeTramoVenta))];
    const filas = dias.map(d => {
      const segs = d.partes.filter(x => x.estado !== 'sin_dato').map(x => {
        const tip = esc(C.ESTADO_PRODUCCION[x.estado] + ' · ' + C.horaTxt(x.desde) + ' a ' + (x.hasta >= d.dia + C.DIA ? '24:00' : C.horaTxt(x.hasta)) + ' (' + hs(x.hasta - x.desde) + ')' + (x.motivo ? ' · ' + x.motivo : ''));
        return `<s class="${x.estado}${x.falla ? ' f-' + x.falla : ''}" style="left:${(x.ini * 100).toFixed(3)}%;width:${(x.ancho * 100).toFixed(3)}%" data-tip="${tip}"></s>`;
      }).join('');
      // franja de abajo: ratos en que no podía vender (balanza o bolsas), aunque siguiera fabricando
      const finDia = d.dia + C.DIA, franjas = sinVenta.filter(t => t.desde < finDia && t.hasta > d.dia).map(t => {
        const a = Math.max(t.desde, d.dia), b = Math.min(t.hasta, finDia);
        return `<s class="franja f-${C.tipoDeTramoVenta(t)}" style="left:${((a - d.dia) / C.DIA * 100).toFixed(3)}%;width:${((b - a) / C.DIA * 100).toFixed(3)}%" data-tip="${esc('No podía vender: ' + t.txt.toLowerCase() + ' · ' + C.horaTxt(a) + ' a ' + (b >= finDia ? '24:00' : C.horaTxt(b)) + ' (' + hs(b - a) + ')')}"></s>`;
      }).join('');
      const marcaAhora = t0 >= d.dia && t0 < d.dia + C.DIA ? `<i class="ahora" style="left:${((t0 - d.dia) / C.DIA * 100).toFixed(3)}%" title="Ahora"></i>` : '';
      const p0 = C.partesAR(d.dia);
      return `<div class="prod-dia"><span class="d">${C.DIAS_SEM[p0.dow]} ${String(p0.d).padStart(2, '0')}/${String(p0.m).padStart(2, '0')}</span>
        <div class="prod-barra">${segs}${franjas}${marcaAhora}</div><span class="h" title="Horas en marcha ese día">${d.tot.marcha ? hs(d.tot.marcha) : '—'}</span></div>`;
    }).join('');
    const escala = `<div class="prod-escala"><i></i><div>${[0, 6, 12, 18, 24].map(x => `<span style="left:${x / 24 * 100}%">${x} h</span>`).join('')}</div><i></i></div>`;
    const ley = `<div class="prod-ley">${['marcha', 'lleno'].map(k => `<span><i class="${k}"></i>${esc(C.ESTADO_PRODUCCION[k])}</span>`).join('')}${tiposP.map(([k]) => `<span><i class="falla f-${k}"></i>Parada · ${esc(C.txtTipoFalla(k).toLowerCase())}</span>`).join('')}${tiposV.map(k => `<span><i class="franja f-${k}"></i>No podía vender · ${esc(C.txtTipoFalla(k).toLowerCase())} (franja de abajo)</span>`).join('')}${['parada', 'sin_conexion', 'sin_dato'].map(k => `<span><i class="${k}"></i>${esc(C.ESTADO_PRODUCCION[k])}</span>`).join('')}</div>`;
    const lista = p.tramos.filter(t => t.estado !== 'sin_dato').slice().reverse().slice(0, 60);
    const tabla = `<details class="canales" data-persist="tramos-${esc(m.id)}"><summary>Ver los ${p.tramos.filter(t => t.estado !== 'sin_dato').length} tramos</summary><div class="tabla-scroll"><table class="tabla"><thead><tr><th>Desde</th><th>Hasta</th><th>Duración</th><th>Estado</th><th>Motivo</th></tr></thead><tbody>${lista.map(t =>
      `<tr><td>${C.fechaHoraTxt(t.desde)}</td><td>${t.hasta >= t0 - 60000 ? 'sigue' : C.fechaHoraTxt(t.hasta)}</td><td>${hs(t.hasta - t.desde)}</td><td>${esc(C.ESTADO_PRODUCCION[t.estado])}</td><td>${t.falla ? puntoFalla(t.falla) : ''}${esc(t.motivo || '')}</td></tr>`).join('')}</tbody></table></div></details>`;
    const lls = [...p.ciclos.map(c => ({ ...c, tipo: 'Desde vacío' })), ...p.reposiciones.map(c => ({ ...c, tipo: 'Reposición' }))].sort((a, b) => b.desde - a.desde);
    const tablaLl = lls.length ? `<details class="canales" data-persist="llenados-${esc(m.id)}"><summary>Ver los ${lls.length} llenados del depósito</summary><div class="tabla-scroll"><table class="tabla"><thead><tr><th>Empezó</th><th>Se llenó</th><th>Tipo</th><th>Tiempo total</th><th>Fabricando</th><th>Paradas</th></tr></thead><tbody>${lls.slice(0, 60).map(c =>
      `<tr><td>${C.fechaHoraTxt(c.desde)}</td><td>${C.fechaHoraTxt(c.hasta)}</td><td>${c.tipo}</td><td>${hs(c.dur)}</td><td>${hs(c.marcha)}</td><td>${c.pausa ? hs(c.pausa) : '—'}</td></tr>`).join('')}</tbody></table></div></details>` : '';
    h += tarjeta(titulo, ahoraTxt + kpis + ley + escala + `<div class="prod-dias">${filas}</div>` + tablaLl + tabla, { ancha: true,
      ayuda: 'Armado con el historial de la máquina: arranca cuando anota «Fabricando hielo» y para cuando anota «Depósito de hielo lleno» o una falla o protección (alta presión, baja presión de agua, carga de agua, fabricación). Cada falla tiene su color. La franja de abajo marca los ratos en que no podía vender, por la balanza o las bolsas, aunque siguiera fabricando. Si después de una falla sigue sin fabricar, ese tiempo sigue contando como esa falla, no como una parada sin causa. Pasá el dedo o el mouse por la barra para ver cada tramo. El llenado desde vacío cuenta desde que arranca a fabricar después de «Falta hielo» hasta «Depósito lleno», con las paradas del medio incluidas; si vuelve a fabricar después de vender algunas bolsas, es una reposición.' });
    h += tarjetaNubeFallos(m, r, maqs.length > 1);
  }
  for (const m of maqs.filter(m => !C.esHielo(m))) h += tarjetaNubeFallos(m, r, maqs.length > 1);
  // pantalla QR (ESP32): conexión y cobros del período
  const enPeriodo = (ms, id) => !esPuesta(ms, id) && C.enRango(ms, C.desdeOperacion(r.desde, corteDe(id)), r.hasta);
  const evsQr = [];
  for (const m of conQr) {
    const f = fichaEsp32(m);
    const vsM = todasVentas().filter(v => v.maquina_id === m.id && enPeriodo(v.creado_ms || v.fecha_ms, m.id));
    const q = C.resumenQr(vsM);
    evsQr.push(...C.eventosQr(vsM, S.verDinero ? pesos : null).filter(e => enPeriodo(e.ms, m.id)));
    if (esFabricante()) evsQr.push(...C.eventosProgramaQr(f.historial, m.id).filter(e => enPeriodo(e.ms, m.id)));
    const cx = conexionCobro(m, C.tecCobro(m));
    const titulo = 'Pantalla QR' + (conQr.length > 1 || maqs.length > 1 ? ' · ' + (m.nombre || m.id) : '');
    const fila = (k, x) => `<dt>${k}</dt><dd>${x}</dd>`;
    h += tarjeta(titulo, `<dl class="dl">
        ${fila('Conexión', chipConexion(m) + (cx.origen === 'esp32' ? ' <span class="muted">· avisa cada 5 min · último aviso ' + C.fechaHoraTxt(cx.ms) + '</span>' : cx.que ? ' <span class="muted">· ' + esc(cx.que) + '</span>' : ''))}
        ${filaPausaQr(m, fila)}
        ${fila('Pantalla', esc(f.equipo || '—') + (esFabricante() && f.confirmado && f.confirmado.version ? ' <span class="muted">· versión ' + esc(f.confirmado.version) + '</span>' : ''))}
        ${fila('QR pedidos', numFmt.format(q.pedidos))}
        ${fila('Cobrados', numFmt.format(q.cobrados) + (S.verDinero ? ' · ' + pesos(q.monto) : ''))}
        ${fila('Sin pagar', numFmt.format(q.sinPagar) + ' <span class="muted">cancelados, vencidos o rechazados</span>' + (q.esperando ? ' · ' + q.esperando + ' esperando pago' : ''))}
        ${fila('Pulsos', q.cobrados ? (q.incompletas || q.sinConfirmar ? `<span class="chip h-falla">${q.incompletas + q.sinConfirmar} con problema</span> ` : '<span class="chip h-ok">Todos confirmados</span> ')
          + (q.pulsosMed != null ? `<span class="muted">la máquina los confirma en ${C.duracionTxt(q.pulsosMed)} (mediana)</span>` : '') : '—')}
        ${q.cobroMed != null ? fila('Del QR al pago', C.duracionTxt(q.cobroMed) + ' <span class="muted">mediana</span>') : ''}
        ${q.devoluciones ? fila('Devoluciones', numFmt.format(q.devoluciones)) : ''}
      </dl>`, { ayuda: 'La pantalla del QR avisa al servidor cada 5 minutos: así se sabe si está en línea. Los cobros salen de Mercado Pago; «Pulsos» es la confirmación de que la máquina recibió la orden de entregar el hielo. Cada cobro también aparece en el historial de abajo.' });
  }
  // historial: lo que anotó la máquina + los cobros de la pantalla QR
  const ids = new Set(maqs.map(m => m.id));
  const evsMaq = [...S.eventos.values()].filter(e => ids.has(e.maquina_id) && enPeriodo(e.ms, e.maquina_id));
  const evs = [...evsMaq, ...evsQr].sort((a, b) => b.ms - a.ms);
  const cuenta = k => evs.filter(e => e.nivel === k && !C.esFallaVenta(e)).length;
  const cuentaVenta = evs.filter(C.esFallaVenta).length;
  const colOrigen = evsQr.length > 0;
  h += tarjeta('Historial de la máquina', evs.length ? `<p class="sub">${cuenta('falla')} falla${cuenta('falla') === 1 ? '' : 's'} · ${cuentaVenta} falla${cuentaVenta === 1 ? '' : 's'} de venta · ${cuenta('aviso')} aviso${cuenta('aviso') === 1 ? '' : 's'} · ${cuenta('info')} registro${cuenta('info') === 1 ? '' : 's'} informativo${cuenta('info') === 1 ? '' : 's'} en el período${colOrigen ? ` · ${evsQr.length} de la pantalla QR` : ''}</p>
    <div class="tabla-scroll"><table class="tabla"><thead><tr><th>Cuándo</th>${maqs.length > 1 ? '<th>Máquina</th>' : ''}${colOrigen ? '<th>Origen</th>' : ''}<th>Qué pasó</th><th>Tipo</th></tr></thead><tbody>${evs.slice(0, 200).map(e =>
      `<tr><td>${C.fechaHoraTxt(e.ms)}</td>${maqs.length > 1 ? `<td>${esc(nombreMaq(e.maquina_id))}</td>` : ''}${colOrigen ? `<td>${e.origen === 'qr' ? 'Pantalla QR' : 'Máquina'}</td>` : ''}<td>${esc(C.txtEvento(e))}</td><td>${chipEvento(e)}</td></tr>`).join('')}</tbody></table></div>
    ${evs.length > 200 ? `<div class="muted pie">Mostrando 200 de ${evs.length}.</div>` : ''}` : '<div class="vacio">Sin registros de la máquina en el período</div>',
    { ancha: true, ayuda: 'Lo que la máquina anotó en su historial (encendido, falta de hielo o de bolsas, fallas). El servidor lo trae cada 5 minutos.'
      + (conQr.length ? ' Con origen «Pantalla QR»: cada cobro por QR (cobrado, sin pagar, pulsos incompletos y devoluciones)' + (esFabricante() ? ' y los cambios de programa de la pantalla.' : '.') : '') });
  return h + '</div>';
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
  h += tarjeta('Medio de pago', ranking(medios.map(m => ({ nombre: m.nombre, valor: m.ventas, txt: m.ventas + ' · ' + pesos(m.monto), det: det('Pagos con ' + m.nombre, m.lista) }))) + htmlMonedas(com),
    { ayuda: 'En la Vending 1 todo se cobra con el QR de la pantalla. En la Vending 2, si Mercado Pago no informa el medio real se muestra «Point Smart · medio sin dato».'
      + (maquinasVisibles().some(C.esHielo) ? ' Las máquinas de hielo informan monedas, billetes, tarjeta IC o crédito.' : '') });
  const prods = C.agrupar(com, C.claveProducto, nomProd);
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
  if (!maquinasVisibles().every(C.esHielo)) h += tarjeta('Tiempos', `<dl class="dl apilada">
      <dt>Desde que se pide hasta que se cobra</dt><dd>${C.duracionTxt(tm.cobroMed)} <span class="muted">mediana · el 90 % en menos de ${C.duracionTxt(tm.cobroP90)} (${tm.nCobro} ventas)</span></dd>
      <dt>Desde el pago hasta que el ESP32 confirma los pulsos</dt><dd>${C.duracionTxt(tm.pulsosMed)} <span class="muted">mediana · el 90 % en menos de ${C.duracionTxt(tm.pulsosP90)} (${tm.nPulsos} ventas)</span></dd></dl>`,
    { ayuda: 'Solo ventas con las dos marcas de tiempo.' });
  h += '</div>';
  const filtradas = S.filtroLista ? intentos.filter(v => C.pagoSimple(v).clave === S.filtroLista) : intentos;
  const filtroSel = `<select id="filtro-lista"><option value="">Todos</option><option value="pagado"${S.filtroLista === 'pagado' ? ' selected' : ''}>Pagados</option><option value="espera"${S.filtroLista === 'espera' ? ' selected' : ''}>Esperando pago</option><option value="no"${S.filtroLista === 'no' ? ' selected' : ''}>No se pagaron</option></select>`;
  h += tarjeta('Todas las ventas del período', tablaVentas(filtradas, { max: 200 }), { ancha: true, extra: filtroSel + ' <button class="btn" data-exportar="csv">CSV</button> <button class="btn" data-exportar="xlsx">Excel</button>' });
  h += habituales.tarjetaVentas();
  const pruebas = vs.filter(v => v.prueba && C.enRango(v.fecha_ms, r.desde, r.hasta));
  const pruebasCobradas = pruebas.filter(v => v.estado_pago === 'aprobado');
  h += tarjeta('Cobros de prueba', `<p class="ayuda">No cuentan en ventas, kilos, bolsas ni stock. ${pruebasCobradas.length ? `<span data-dato>Movieron dinero real: <b>${pesos(pruebasCobradas.reduce((s, v) => s + v.monto, 0))}</b> en ${pruebasCobradas.length} cobros, para conciliar aparte.</span>` : ''}</p>` + tablaVentas(pruebas, { max: 50 }), { ancha: true });
  return h;
}

// Ventas en monedas de una máquina que cobra con QR: son las que quedaron sin un cobro QR del mismo importe cerca.
// La placa anota como «monedas» cualquier crédito por pulsos, así que se muestran juntas y con la hora para poder reconocerlas.
function htmlMonedas(com) {
  const rs = C.rachasMonedas(com.filter(v => C.cobraConQr(S.maquinas[v.maquina_id])));
  if (!rs.length) return '';
  const n = rs.reduce((s, x) => s + x.n, 0), monto = rs.reduce((s, x) => s + x.monto, 0), varias = !S.elegida && Object.keys(S.maquinas).length > 1;
  return `<details class="canales" data-persist="monedas-sin-qr"><summary>Ver las ${n} ${n === 1 ? 'venta' : 'ventas'} en monedas (${pesos(monto)})</summary>
    <p class="muted">La máquina anota como «monedas» cualquier crédito que le llega por pulsos. Los cobros por QR ya están descontados: estas son las que no tienen ningún pago por QR del mismo importe cerca. Si vienen muchas seguidas y a ritmo parejo, suele ser una carga de crédito a mano o una prueba, no clientes con monedas.</p>
    <div class="tabla-scroll"><table class="tabla"><thead><tr><th>Cuándo</th>${varias ? '<th>Máquina</th>' : ''}<th class="num">Ventas</th><th class="num">Importe</th><th>Ritmo</th></tr></thead><tbody>${rs.map(x =>
      `<tr class="fila" data-det="${det('Ventas en monedas del ' + C.fechaHoraTxt(x.desde), x.lista)}" tabindex="0"><td>${C.fechaHoraTxt(x.desde)}${x.n > 1 ? ' a ' + C.horaTxt(x.hasta) : ''}</td>${varias ? `<td>${esc(nombreMaq(x.lista[0].maquina_id))}</td>` : ''}<td class="num">${x.n}</td><td class="num">${pesos(x.monto)}</td><td>${x.n > 2 ? 'una cada ' + C.duracionTxt(x.cadaMs) : '—'}</td></tr>`).join('')}</tbody></table></div></details>`;
}

// ---------- HORARIOS ----------
function vHorarios() {
  const r = periodoActual();
  const vs = ventasFiltradas();
  const com = vs.filter(v => C.esComercial(v) && C.enRango(v.fecha_ms, r.desde, r.hasta));
  let h = '<div class="grid">';
  const grid = C.mapaCalor(com);
  const dd = C.mapaCalorDias(com, C.desdeOperacion(r.desde, S.elegida ? corteDe(S.elegida) : null), r.finVisto);
  // con más de una semana se puede ver acumulado por día de la semana o cada día por separado (feriados, fines de semana largos)
  const hayDias = dd.dias.length > 7 && dd.dias.length <= 100, porDias = hayDias && S.calorVista === 'dias';
  const selCalor = hayDias ? `<div class="seg-ctrl">${[['semana', 'Por día de la semana'], ['dias', 'Día por día']].map(([k, t]) => `<button data-calor-vista="${k}" class="${porDias === (k === 'dias') ? 'on' : ''}">${t}</button>`).join('')}</div>` : '';
  const diaTxt = ms => { const p = C.partesAR(ms); return C.DIAS_SEM[p.dow] + ' ' + String(p.d).padStart(2, '0') + '/' + String(p.m).padStart(2, '0'); };
  if (porDias) {
    h += tarjeta('Mapa de calor: cada día y hora', calor(dd.grid, dd.dias.map(ms => diaTxt(ms) + (C.feriadoFijo(ms) ? ' *' : '')), { porDia: true, prefijo: 'dia', titulos: dd.dias.map(ms => C.feriadoFijo(ms) ? 'Feriado: ' + C.feriadoFijo(ms) : ''),
      fmtTip: (d, hh, c) => diaTxt(dd.dias[d]) + (C.feriadoFijo(dd.dias[d]) ? ' (feriado)' : '') + ' ' + String(hh).padStart(2, '0') + ' a ' + String(hh + 1).padStart(2, '0') + ' h: ' + c.ventas + ' ventas · ' + pesos(c.monto) }),
      { ancha: true, extra: selCalor, ayuda: 'Una fila por día. Más oscuro = más ventas en esa hora; a la derecha, el total del día. El asterisco marca los feriados nacionales de fecha fija (los que se trasladan no están marcados).' });
    dd.grid.forEach((fila, d) => fila.forEach((c, x) => { if (c.ventas) S.detalles.set('dia:' + d + ':' + x, { titulo: 'Ventas ' + diaTxt(dd.dias[d]) + ' ' + x + ' h', lista: c.lista }); }));
  } else h += tarjeta('Mapa de calor: día de la semana y hora', calor(grid, C.DIAS_SEM, { fmtTip: (d, hh, c) => C.DIAS_SEM[d] + ' ' + String(hh).padStart(2, '0') + ' a ' + String(hh + 1).padStart(2, '0') + ' h: ' + c.ventas + ' ventas · ' + pesos(c.monto) }),
    { ancha: true, extra: selCalor, ayuda: 'Cada cuadro suma las ventas cobradas de esa franja en el período elegido. Más oscuro = más ventas.' });
  for (let d = 0; d < 7; d++) for (let x = 0; x < 24; x++) if (grid[d][x].ventas) S.detalles.set('calor:' + d + ':' + x, { titulo: 'Ventas ' + C.DIAS_SEM[d] + ' ' + x + ' h', lista: grid[d][x].lista });
  const hp = C.horasPico(com), mejor = [...hp].sort((a, b) => b.ventas - a.ventas)[0];
  h += tarjeta('Horas pico', barras(hp.map(x => ({ et: String(x.hora).padStart(2, '0'), valor: x.ventas, tip: String(x.hora).padStart(2, '0') + ' h: ' + x.ventas + ' ventas · ' + pesos(x.monto) })), { ancho: 380, alto: 200, etiquetas: 8 }),
    { ayuda: mejor && mejor.ventas ? `<span data-dato>La hora más fuerte es de <b>${mejor.hora} a ${mejor.hora + 1} h</b> con ${mejor.ventas} ventas.</span>` : '' });
  const rDias = (() => {
    const conFecha = maquinasVisibles();
    if (!conFecha.length || conFecha.some(m => C.instalacionDe(m) == null)) return r;
    return { ...r, desde: C.desdeOperacion(r.desde, Math.min(...conFecha.map(m => C.instalacionDe(m)))) };
  })();
  const ds = C.porDiaSemana(com, rDias), top = [...ds].sort((a, b) => b.promedio - a.promedio)[0];
  h += tarjeta('Promedio por día de la semana', barras(ds.map(x => ({ et: x.nombre, valor: x.promedio, tip: x.nombre + ': ' + numFmt.format(x.promedio) + ' ventas por día (' + x.dias + ' días en el período)' })), { ancho: 380, alto: 200, etiquetas: 7 }),
    { ayuda: top && top.promedio ? `<span data-dato>El día más fuerte es el <b>${top.nombre.toLowerCase()}</b>.</span> Elegí «Este mes» o un período largo para que el promedio sea representativo.` : '' });
  if (esSimple()) return h + '</div>';
  const porDia = new Map();
  for (const v of com) { const d = C.inicioDia(v.fecha_ms); const x = porDia.get(d) || { y: 0, lista: [] }; x.y++; x.lista.push(v); porDia.set(d, x); }
  const puntos = [];
  for (let d = C.inicioDia(rDias.desde); d < r.finVisto; d += C.DIA) if (S.temps[d] != null) { const x = porDia.get(d) || { y: 0, lista: [] }; puntos.push({ x: S.temps[d], y: x.y, dia: d, det: x.lista.length ? det('Ventas del ' + C.fechaTxt(d), x.lista) : null }); }
  const tend = tendencia(puntos);
  const sinCoord = !DEMO && !Object.values(S.maquinas).some(m => m.lat != null && m.lat !== '');
  h += tarjeta('Ventas según la temperatura', sinCoord ? '<div class="vacio">Cargá la ubicación (latitud y longitud) de la máquina en «Máquinas» para cruzar las ventas con el clima.</div>'
    : (tend ? `<p class="ayuda dato">${Math.abs(tend.b) < 0.05 ? 'En este período la temperatura casi no cambia las ventas.' : `Cada grado más de máxima son unas <b>${numFmt.format(Math.abs(tend.b))}</b> ventas por día ${tend.b > 0 ? 'más' : 'menos'}.`}</p>` : '')
      + dispersion(puntos, { fmtTip: (p, t) => C.fechaTxt(p.dia) + ': ' + p.y + ' ventas con ' + numFmt.format(p.x) + ' °C' + (t != null ? ' · la tendencia da ' + numFmt.format(t) : ''),
        fmtTend: (x, y) => 'Con ' + numFmt.format(x) + ' °C la tendencia da ' + numFmt.format(y) + ' ventas por día' }),
    { ancha: true, ayuda: 'Cada punto es un día del período. La línea muestra la tendencia: pasá el mouse o el dedo por cualquier parte para ver cuántas ventas da a esa temperatura. Clima de Open-Meteo para la ubicación de la máquina.' });
  return h + '</div>';
}

// ---------- CIERRES ----------
// ======================= Facturas (ventas por QR, Factura C de ARCA) =======================
const origenPanel = () => location.origin + location.pathname.replace(/\/[^/]*$/, '');
function resumenFacturasActual() {
  const r = periodoActual();
  return Fa.resumenFacturas([...S.facturas.values()], [...S.ventas.values()], { desde: r.desde, hasta: r.hasta, maquina: S.elegida || '', ahora: ahora() });
}
function vFacturas() {
  const res = resumenFacturasActual(), prueba = S.facturasPrueba, conMaq = !S.elegida;
  const verVisitas = (S.rol === 'admin' || DEMO) && !prueba, porOrden = Fa.visitasPorOrden([...S.visitasFactura.values()]), vis = Fa.resumenVisitas(res.lista, porOrden);
  let h = '';
  if (S.rol === 'admin') h += `<label class="check" style="display:block;margin:0 0 10px"><input type="checkbox" id="facturas-prueba" ${prueba ? 'checked' : ''}> Ver las facturas de prueba (homologación de ARCA, sin validez fiscal)</label>`;
  h += `<div class="kpis">
    ${kpi('Facturas emitidas', String(res.emitidas), res.emitidas, undefined, null, res.aCuit || res.notasCredito ? res.aCuit + ' a CUIT · ' + res.notasCredito + (res.notasCredito === 1 ? ' nota de crédito' : ' notas de crédito') : 'Factura C de las ventas cobradas por QR')}
    ${kpi('Total facturado', pesos(res.total), res.total, undefined, null, 'Facturas vigentes del período (sin las anuladas)')}
    ${kpi('Enviadas por mail', String(res.enviadas), res.enviadas, undefined, null, res.mails + (res.mails === 1 ? ' mail pedido' : ' mails pedidos') + ' por los clientes')}
    ${kpi('Ventas por QR sin factura', String(res.sinFactura.length + res.errores.length), res.sinFactura.length, undefined, null, res.errores.length ? res.errores.length + ' rechazadas por ARCA' : 'Devueltas, con entrega fallida o en proceso')}
    ${verVisitas ? kpi('Clientes que abrieron la factura', vis.abiertas + ' de ' + vis.ventas, vis.abiertas, undefined, null, vis.info + (vis.info === 1 ? ' clic' : ' clics') + ' en «Quiero más información sobre las máquinas»') : ''}
  </div>`;
  if (!S.facturas.size) h += `<div class="nota">Todavía no hay facturas${prueba ? ' de prueba' : ''}. Se emiten solas, a los pocos segundos del pago, para las ventas por QR de las máquinas que tienen la facturación activada.</div>`;
  const cab = `<th>Fecha</th><th>Comprobante</th>${conMaq ? '<th>Máquina</th>' : ''}<th>Cliente</th><th>Detalle</th><th class="num">Total</th><th>CAE</th><th class="num">Mails</th>${verVisitas ? '<th>Visitas</th>' : ''}<th>Estado</th><th></th>`;
  const filas = res.lista.map(f => `<tr><td>${esc(Fa.fechaFactura(f.fecha) || C.fechaTxt(f.venta_ms))}${f.venta_ms ? `<br><span class="muted">venta ${C.horaTxt(f.venta_ms)}</span>` : ''}</td>
    <td>${esc(Fa.tipoTxt(f))}<br><span class="muted">${esc(f.numero || '—')}</span>${f.asociado ? `<br><span class="muted">anula ${esc(f.asociado.numero)}</span>` : ''}</td>${conMaq ? `<td>${esc(nombreMaq(f.maquina_id))}</td>` : ''}<td>${esc(Fa.clienteTxt(f))}</td><td>${esc(f.items?.[0]?.descripcion || '')}</td>
    <td class="num">${f.total == null ? '—' : (Fa.esNC(f) ? '− ' : '') + pesos(f.total)}</td><td>${esc(f.cae || '')}${f.cae_vto ? `<br><span class="muted">vence ${esc(Fa.fechaFactura(f.cae_vto))}</span>` : ''}</td>
    <td class="num">${f.envios || 0}</td>${verVisitas ? `<td>${esc(Fa.visitasTxt(f, porOrden))}</td>` : ''}<td>${esc(Fa.ESTADOS[f.estado] || f.estado || '')}${f.error ? `<br><span class="muted">${esc(f.error)}</span>` : ''}</td>
    <td>${Fa.vigente(f) || f.estado === 'anulada' ? `<a href="${esc(DEMO ? origenPanel() + '/factura/?demo=1' : Fa.linkFactura(origenPanel(), f, prueba) + '&p=1')}" target="_blank" rel="noopener">Ver</a>` : ''}</td></tr>`).join('');
  h += tarjeta('Facturas del período', `<div class="tabla-scroll"><table class="tabla"><thead><tr>${cab}</tr></thead><tbody>${filas || `<tr><td colspan="${(conMaq ? 10 : 9) + (verVisitas ? 1 : 0)}" class="vacio">Sin facturas en el período</td></tr>`}</tbody></table></div>`,
    { ancha: true, extra: '<button class="btn" data-exportar-facturas="csv">CSV</button> <button class="btn" data-exportar-facturas="xlsx">Excel</button>',
      ayuda: `Factura C a Consumidor Final, emitida en ARCA con el CUIT de quien cobra el QR. Si el cliente la pide a su CUIT desde la página, sale una factura nueva a su nombre y la de consumidor final se anula con una nota de crédito. «Ver» abre la misma página que ve el cliente al escanear el código de la máquina, donde puede descargarla o pedirla por mail.${verVisitas ? ' «Visitas»: cuántas veces se abrió esa página (desde el 18/12/2026; el «Ver» del panel no cuenta, un celular nuestro sí) y si tocó el botón que lleva a la página de las máquinas vending.' : ''}` });
  const sinMail = S.rol === 'admin' || DEMO ? Fa.mailsSinEnviar([...S.pedidosMail.values()], [...S.facturas.values()], ahora()) : [];
  if (sinMail.length) h += tarjeta('Mails de factura que no salieron', `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Pedido</th><th>Comprobante</th>${conMaq ? '<th>Máquina</th>' : ''}<th>Mail</th><th>Estado</th><th></th></tr></thead><tbody>
    ${sinMail.map(m => `<tr><td>${C.fechaHoraTxt(m.ms)}</td><td>${esc(m.numero || '—')}</td>${conMaq ? `<td>${esc(nombreMaq(m.maquina_id))}</td>` : ''}<td>${esc(m.email)}</td>
      <td>${esc(Fa.ESTADOS_MAIL[m.estado])}${m.error ? `<br><span class="muted">${esc(m.error)}</span>` : ''}</td>
      <td>${m.reenviable ? `<button class="btn" data-reenviar-mail="${esc(m.orden)}">Reenviar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`,
    { ancha: true, ayuda: 'El mail que el cliente dejó en la página de la factura queda guardado en el pedido. Si el correo se corta, el servicio reintenta solo durante 6 horas; si igual no sale, aparece acá y se puede reenviar. Cada factura se manda como máximo 3 veces.' });
  if (res.sinFactura.length) h += tarjeta('Ventas por QR cobradas sin factura', `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Fecha</th>${conMaq ? '<th>Máquina</th>' : ''}<th>Producto</th><th class="num">Importe</th><th>Por qué</th></tr></thead><tbody>
    ${res.sinFactura.map(({ venta: v, motivo }) => `<tr class="fila" data-venta="${esc(v.id)}" tabindex="0"><td>${C.fechaHoraTxt(v.fecha_ms)}</td>${conMaq ? `<td>${esc(nombreMaq(v.maquina_id))}</td>` : ''}<td>${esc(nomProd(v))}</td><td class="num">${pesos(v.monto)}</td><td>${esc(motivo)}</td></tr>`).join('')}</tbody></table></div>`,
    { ancha: true, ayuda: 'Las devueltas y las que tuvieron la entrega fallida no se facturan. Si alguna queda «Pendiente» mucho tiempo, avisá para revisar el servicio.' });
  return h;
}
async function reenviarMail(orden) {
  if (S.rol !== 'admin' || DEMO) return avisar(DEMO ? 'En la demo no se reenvía nada.' : 'Solo los administradores reenvían mails.');
  const m = Fa.mailsSinEnviar([...S.pedidosMail.values()], [...S.facturas.values()], ahora()).find(x => x.orden === orden);
  if (!m?.reenviable) return avisar('Ese mail ya no se puede reenviar.');
  try {
    const { collection, addDoc } = fb.fs;
    await addDoc(collection(fb.db, S.facturasPrueba ? 'vending_facturas_pedidos_prueba' : 'vending_facturas_pedidos'), { orden, email: m.email, ms: Date.now(), estado: 'pendiente' });
    auditar('mail_factura_reenviado', { orden, numero: m.numero }).catch(() => {});
    avisar('Listo: la factura ' + m.numero + ' se vuelve a mandar en unos segundos.');
  } catch (e) { avisar('No se pudo pedir el reenvío (' + (e.code || e.message) + ').'); }
}
async function exportarFacturas(tipo) {
  if (esSimple() || !S.verDinero) return avisar('Tu acceso no incluye las facturas.');
  const r = periodoActual(), filas = Fa.filasExportFacturas(resumenFacturasActual().lista, nombreMaq);
  const base = 'facturas-' + (S.facturasPrueba ? 'prueba-' : '') + (S.elegida ? nombreMaq(S.elegida).toLowerCase().replace(/\W+/g, '-') : 'vending') + '-' + C.claveDia(r.desde);
  if (tipo === 'csv') {
    const celda = x => { const s = x == null ? '' : typeof x === 'number' ? String(x).replace('.', ',') : String(x); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return descargar(base + '.csv', new Blob(['﻿' + filas.map(f => f.map(celda).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' }));
  }
  try {
    const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), 'Facturas');
    descargar(base + '.xlsx', new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  } catch { avisar('No se pudo generar el Excel. Probá con CSV.'); }
}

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
  const lista = cierresEnSeleccion(false);
  const conCierre = maquinasVisibles().filter(m => !C.esHielo(m));
  if (!conCierre.length) h += tarjeta('Efectivo', '<p class="ayuda">Esta máquina de hielo registra cada venta, también las de monedas y billetes, así que el efectivo ya está sumado venta por venta. No hace falta cargar cierres de monedero y billetero.</p>', { ancha: true });
  else h += tarjeta('Cierres de monedero y billetero', `${puedeCargarCierre() ? '<button class="btn primario" data-nuevo-cierre>+ Registrar cierre</button>' : ''}
    ${lista.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Fecha del cierre</th>${!S.elegida ? '<th>Máquina</th>' : ''}<th>Desde</th><th class="num">Billetes</th><th class="num">Monedas</th><th class="num">Total</th><th>Cargó</th></tr></thead><tbody>
      ${lista.map(c => `<tr><td>${C.fechaHoraTxt(c.ms)}</td>${!S.elegida ? `<td>${esc(nombreMaq(c.maquina_id))}</td>` : ''}<td>${C.fechaHoraTxt(c.desde_ms)}</td><td class="num">${pesos(c.billetes)}</td><td class="num">${pesos(c.monedas)}</td><td class="num"><b>${pesos((c.billetes || 0) + (c.monedas || 0))}</b></td><td>${esc(c.quien || '')}${c.nota ? `<br><span class="muted">${esc(c.nota)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="vacio">Todavía no hay cierres cargados.</div>'}`,
    { ancha: true, ayuda: 'Cuando vaciás la máquina, cargá cuánto había en el billetero y en el monedero. Ese efectivo se suma a la facturación del plazo desde el cierre anterior.' });
  const ventasPorId = new Map(todasVentas().map(v => [v.venta_id + '|' + v.maquina_id, v]));
  h += tarjeta('Devoluciones del período', ci.devoluciones.length ? `<table class="tabla"><thead><tr><th>Fecha de la devolución</th><th>Venta original</th><th class="num">Monto</th><th>Tipo</th></tr></thead><tbody>${ci.devoluciones.sort((a, b) => b.ms - a.ms).map(d => {
    const v = ventasPorId.get(d.venta_id + '|' + d.maquina_id);
    return `<tr class="fila"${v ? ` data-venta="${esc(v.id)}"` : ''}><td>${C.fechaHoraTxt(d.ms)}</td><td>${v ? esc(nomProd(v)) + ' · ' + C.fechaHoraTxt(v.fecha_ms) + ' · ' + pesos(v.monto) : esc(d.venta_id) + ' (fuera del período cargado)'}</td><td class="num">− ${pesos(d.monto)}</td><td>${d.total ? 'Total' : 'Parcial'}</td></tr>`;
  }).join('')}</tbody></table>` : '<div class="vacio">Sin devoluciones en el período</div>', { ancha: true });
  h += tarjeta('Comprobantes fiscales', '<div class="vacio">Todavía no hay una fuente fiscal conectada. Los comprobantes se van a llevar aparte del registro de cobros.</div>');
  h += tarjeta('Contracargos y conciliación', '<div class="vacio">Mercado Pago todavía no informa contracargos ni liquidaciones a este panel.</div>');
  return h;
}

// ---------- MÁQUINAS ----------
function textoDolarGuardado(m) {
  const of = C.tipoCambioOficial(m);
  if (of) return `Dólar oficial vendedor del ${C.fechaTxt(of.fechaMs)}: ${pesosFmt.format(of.tipoCambio)}`;
  const man = C.tipoCambioManual(m);
  if (man) return `Tipo de cambio cargado a mano: ${pesosFmt.format(man.tipoCambio)}. Al guardar se vuelve a intentar el dólar oficial.`;
  return 'Al guardar con fecha de instalación se lee el dólar oficial vendedor de ese día.';
}
function htmlRoi(m, roi) {
  if (!C.mostrarRetorno(roi, { demo: DEMO, admin: S.rol === 'admin' })) return '';
  const noRecupera = !!roi.noRecupera;
  const falta = roi.faltaTipoCambio;
  const diasTxt = roi.dias === 1 ? '1 día' : roi.dias + ' días';
  let ritmo, nota;
  if (roi.neto) {
    const c = roi.costos;
    const elec = c.costoElec != null ? pesos(c.costoElec) : 'sin dato';
    const bol = c.costoBolsas != null ? pesos(c.costoBolsas) : 'sin dato';
    const detalle = `cobrado ${pesos(c.bruto)} − comisiones ${pesos(c.comision)} y devoluciones ${pesos(c.devuelto)} − electricidad ${elec} − bolsas ${bol} en el período`;
    const cuando = roi.sinFechaInstalacion
      ? `Al ritmo promedio desde la primera venta comercial (${C.fechaTxt(roi.desde)}, ${diasTxt}; no hay fecha de instalación)`
      : `Al ritmo promedio desde la instalación (${C.fechaTxt(roi.desde)}, ${diasTxt})`;
    ritmo = noRecupera
      ? `${cuando}, descontando comisiones, devoluciones, electricidad y bolsas (${detalle})`
      : `${cuando}, descontando comisiones, devoluciones, electricidad y bolsas: ${pesos(roi.mensual)} por mes netos (${detalle})`;
    nota = 'Estimado sin descontar hielo/agua, mantenimiento ni alquiler.';
  } else {
    ritmo = roi.sinFechaInstalacion
      ? `Al ritmo promedio desde la primera venta comercial (${C.fechaTxt(roi.desde)}, ${diasTxt}: ${pesos(roi.mensual)} por mes; no hay fecha de instalación)`
      : `Al ritmo promedio desde la instalación (${C.fechaTxt(roi.desde)}, ${diasTxt}: ${pesos(roi.mensual)} por mes)`;
    nota = 'Estimado sobre lo cobrado, sin descontar hielo, bolsas ni mantenimiento.';
  }
  let medio = '';
  if (!noRecupera) {
    if (falta) medio = '. <b>Falta el tipo de cambio del día de instalación</b>';
    else if (S.verDinero && !DEMO && !m.ocultar_precio) {
      const base = `USD ${usdFmt.format(roi.usdConIva)} contado con IVA (USD ${usdFmt.format(roi.usdSinIva)} + IVA 10,5%)`;
      const por = roi.oficial
        ? `dólar oficial del ${C.fechaTxt(roi.tcFechaMs)} (${pesos(roi.tipoCambio)})`
        : `tipo de cambio cargado a mano (${pesos(roi.tipoCambio)})`;
      medio = `, sobre ${base} × ${por} = ${pesos(roi.precioArs)}`;
    }
  }
  const paga = noRecupera
    ? '. <b>Con los costos actuales no se recupera la inversión</b>'
    : (roi.meses == null ? '' : `, la máquina se paga en <b>${C.textoMeses(roi.meses)}</b>`);
  const aviso = roi.neto && roi.costos.faltan.length ? `<p class="aviso-c">${esc(C.notaFaltanCostos(roi.costos.faltan))}</p>` : '';
  return `<div class="roi"><b>Retorno de la inversión</b><br>${ritmo}${medio}${paga}. <span class="muted">${nota}</span>${aviso}</div>`;
}
function vMaquinas() {
  const r = periodoActual(), t0 = ahora();
  if (S.rol === 'admin' && !DEMO) for (const m of Object.values(S.maquinas)) asegurarTipoCambio(m);
  const maqs = maquinasVisibles();
  if (!maqs.length) return tarjeta('Máquinas', '<div class="vacio">Todavía no hay máquinas cargadas.</div>' + (S.rol === 'admin' ? '<button class="btn" data-editar-maquina="">Agregar máquina</button>' : ''), { ancha: true });
  let h = S.rol === 'admin' && !S.elegida ? '<div class="barra-acc"><button class="btn" data-editar-maquina="">+ Agregar máquina</button></div>' : '';
  h += '<div class="grid">';
  if (maqs.length > 1) h += tablaSeguimiento(maqs, t0);
  for (const m of maqs) {
    const t = C.tecCobro(m) || {}, hielo = C.esHielo(m);
    const suyas = todasVentas().filter(v => v.maquina_id === m.id && !v.prueba).sort((a, b) => b.fecha_ms - a.fecha_ms);
    const ultCobrada = suyas.find(C.esComercial), ultEntrega = suyas.find(v => ['pulsos_confirmados', 'falla'].includes(v.estado_entrega));
    const disp = t.ultimo_contacto_ms != null ? C.disponibilidad(tramosDe(m.id), r.desde, r.hasta, t0, monitoreoDesde(m)) : null;
    const dos = hielo && C.tieneCobroAparte(m), tm = C.datosConexionMaquina(m) || {};
    const trM = tramosOperacion(m.id, (mm, t) => C.tramoDeMaquina(mm, t));
    const dispM = dos && tm.ultimo_contacto_ms != null ? C.disponibilidad(trM, r.desde, r.hasta, t0, tm.monitoreo_desde_ms ?? null) : null;
    const tr = C.tramosEn(dos ? tramosTodosDe(m.id) : tramosDe(m.id), r.desde, r.hasta, t0);
    const roi = C.retorno(m, suyas, t0, hielo ? { eventos: eventosDe(m.id), extra: extraHielo(m), corte: corteDe(m.id) } : undefined);
    const fila = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    h += tarjeta(m.nombre || m.id, `<div class="sis-lista">${lineasSistemas(m)}</div>
      <dl class="dl ficha">
        ${fila('Cobro', esc(cobroTxt(m) || 'Sin dato'))}
        ${htmlProgramaFicha(m)}
        ${m.valor_pulso ? fila('Valor por pulso', pesos(m.valor_pulso)) : ''}
        ${fila('Cliente', esc(m.cliente || 'Sin dato'))}${fila('Ubicación', esc([m.sede, m.direccion, m.ciudad].filter(Boolean).join(' · ') || 'Sin dato'))}
        ${fila('Identificador', esc(m.id))}${hielo ? fila('Número de máquina (MCN)', esc(m.mcn || tm.equipo || 'Sin dato')) : ''}${C.tieneCobroAparte(m) && !(t.terminal_id || m.terminal_id) ? fila('ESP32', esc((t.equipo !== m.mcn && t.equipo) || m.equipo || 'Sin dato')) : ''}${t.terminal_id || m.terminal_id ? fila('Terminal Point', esc(t.terminal_id || m.terminal_id)) : ''}
        ${filaContacto(m)}
        ${fila('Última venta cobrada', ultCobrada ? C.fechaHoraTxt(ultCobrada.fecha_ms) + ' · ' + esc(nomProd(ultCobrada)) + ' · ' + pesos(ultCobrada.monto) : 'Sin ventas en los datos cargados')}
        ${hielo ? fila('Estado de la máquina', chipHielo(m)) : ''}${C.tieneCobroAparte(m) ? fila('Últimos pulsos', ultEntrega ? esc(C.ESTADO_ENTREGA[ultEntrega.estado_entrega]) + ' · ' + C.fechaHoraTxt(ultEntrega.resultado_ms ?? ultEntrega.fecha_ms) : 'Sin dato') : ''}
        ${fila('Entrega física de hielo', hielo ? 'Pesada por la balanza de la máquina en cada venta' : '<span class="muted">Sin medición (la máquina todavía no tiene sensor)</span>')}
        ${dispM ? fila('Disponibilidad de la máquina', `<b>${pctFmt.format(dispM.pct)}</b> <span class="muted">sin conexión ${C.duracionTxt(dispM.fueraMs)}</span>`) : ''}
        ${fila(dos ? 'Disponibilidad del cobro' : 'Disponibilidad del período', disp ? `<b>${pctFmt.format(disp.pct)}</b> <span class="muted">sin conexión ${C.duracionTxt(disp.fueraMs)}</span>` : 'Sin datos de conexión')}
        ${fila('Instalada', m.instalada_ms ? C.fechaTxt(m.instalada_ms) : 'Sin dato')}
        ${hielo ? filaAgua(m, suyas, t0, fila) : ''}
      </dl>
      ${seccionPoint(m)}
      ${htmlRoi(m, roi)}
      <h3>Desconexiones del período</h3>
      ${tr.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr>${dos ? '<th>Qué</th>' : ''}<th>Desde</th><th>Hasta</th><th class="num">Duración</th></tr></thead><tbody>${tr.slice(0, 15).map(x => `<tr>${dos ? `<td>${C.tramoDeMaquina(m, x) ? 'Máquina' : 'Cobro'}</td>` : ''}<td>${C.fechaHoraTxt(x.desde_ms)}</td><td>${x.hasta_ms ? C.fechaHoraTxt(x.hasta_ms) : 'Sigue sin conexión'}</td><td class="num">${C.duracionTxt(x.dur)}${x.nota ? `<br><span class="muted">${esc(x.nota)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="muted">${t.ultimo_contacto_ms ? 'Sin desconexiones en el período' : 'Sin datos de conexión: esta máquina todavía no informa su conexión al panel.' + (t.ultima_actividad_ms ? ' Arriba se ve su última actividad.' : '')}</div>`}
      ${hielo && !C.tieneCobroAparte(m) ? `<h3>Precios y cantidades</h3><p class="muted">Se ven y se cambian en la pestaña <button class="btn-link" data-tab="estado">Estado</button> («Cambiar ajustes»), o en la pantalla de la máquina; cada venta guarda el importe y los kilos que registró la máquina.</p>` : `<h3>Catálogo vigente</h3>
      ${(t.productos || m.productos || []).length ? `<table class="tabla"><thead><tr><th>Producto</th><th class="num">Precio</th><th class="num">Kg</th><th class="num">Bolsas</th></tr></thead><tbody>${(t.productos || m.productos).map(p => `<tr><td>${esc(p.nombre)} <span class="muted">${esc(p.detalle || '')}</span></td><td class="num">${pesos(p.precio)}</td><td class="num">${p.kg ?? 'Sin dato'}</td><td class="num">${p.bolsas ?? 'Sin dato'}</td></tr>`).join('')}</tbody></table><p class="ayuda">Cada venta guarda el precio, los kilos y las bolsas que correspondían cuando se cobró.</p>` : '<div class="vacio">Sin dato</div>'}`}
      ${esQrFirebase(m) ? bloquePreciosQr(m) : ''}
      ${S.rol === 'admin' || (DEMO && !DEMO_DUENO) ? bloqueNotasMaq(m) : ''}
      ${S.rol === 'admin' ? `<div class="acc-maq"><button class="btn primario" data-renombrar="${esc(m.id)}">✎ Nombre, ubicación y cliente</button> <button class="btn" data-editar-maquina="${esc(m.id)}">Todos los datos de la máquina</button> <button class="btn" data-notas-maq="${esc(m.id)}">Notas, contactos y conexión</button></div>`
        : DEMO && !DEMO_DUENO ? `<div class="acc-maq"><button class="btn" data-notas-maq="${esc(m.id)}">Notas, contactos y conexión</button></div>` : ''}`);
    h += tarjetaNubeFallos(m, r, false);
  }
  return h + '</div>';
}

// ---------- NOTIFICACIONES ----------
// Cada persona elige, para cada máquina que ve, qué avisos recibe y por dónde (email, celular, WhatsApp de Claudio).
// El admin puede ver y cambiar los de cualquier persona con acceso.
function maquinasDeUsuario(email) {
  if (S.rol === 'admin' || S.rol === 'demo') return email === S.email || S.rol === 'demo' ? Object.keys(S.maquinas) : (S.accesos.find(a => a.email === email)?.maquinas || []);
  return misMaquinas() || [];
}
function vNotificaciones() {
  const admin = S.rol === 'admin';
  const usuarios = admin ? [S.email, ...S.accesos.map(a => a.email).filter(e => e !== S.email)] : [S.email || 'demo'];
  const email = admin && usuarios.includes(S.notifUsuario) ? S.notifUsuario : usuarios[0];
  const pref = S.notif.get(email);
  if (pref === undefined) { cargarNotif(email); return tarjeta('Notificaciones', '<div class="vacio">Cargando…</div>', { ancha: true }); }
  if (pref.error) return tarjeta('Notificaciones', `<div class="vacio">No se pudieron leer las notificaciones (${esc(pref.error)}).</div>`, { ancha: true });
  const ids = maquinasDeUsuario(email).filter(id => S.maquinas[id] && enSeleccion(id));
  const borr = S.notifBorr.get(email), base = borr || pref;
  const reglas = base.reglas || {};
  const nombre = e => e === S.email ? e + ' (vos)' : e + (S.accesos.find(a => a.email === e)?.nombre ? ' · ' + S.accesos.find(a => a.email === e).nombre : '');
  let h = `<div class="grid">${tarjetaApp(email)}</div><form id="form-notif" class="grid notif" data-email="${esc(email)}" data-maquinas="${esc(ids.join(','))}">`;
  h += tarjeta('Notificaciones', `
    <p class="ayuda">Elegí qué avisos ${email === S.email || !admin ? 'querés recibir' : 'recibe esta persona'} de cada máquina y por dónde: por email, como notificación en el celular o por WhatsApp de Claudio.</p>
    ${admin ? `<label>Persona<select id="notif-usuario">${usuarios.map(e => `<option value="${esc(e)}" ${e === email ? 'selected' : ''}>${esc(nombre(e))}</option>`).join('')}</select></label>` : ''}
    <div class="notif-datos">
      <label>Email<input value="${esc(email)}" readonly></label>
      <label>WhatsApp para los avisos de Claudio<input name="whatsapp" inputmode="tel" autocomplete="tel" placeholder="Ej. 5493411234567" value="${esc(base.whatsapp || '')}"></label>
    </div>
    <p class="ayuda">WhatsApp con código de país y de área, solo números (Argentina: 549 + característica sin 0 + número sin 15). La notificación en el celular llega a los celulares donde la persona activó los avisos (arriba, «App en el celular»).</p>
    <p class="aviso-suave">Email y celular ya funcionan. WhatsApp de Claudio todavía no: por ahora solo se guarda lo que elijas.</p>`, { ancha: true });
  if (!ids.length) h += tarjeta('Máquinas', '<div class="vacio">Esta persona no tiene máquinas asignadas.</div>', { ancha: true });
  for (const id of ids) {
    const m = S.maquinas[id], r = reglas[id] || {};
    h += tarjeta(m.nombre || m.id, `<div class="tabla-scroll"><table class="tabla notif-tabla"><thead><tr><th>Aviso</th>${C.CANALES_NOTIF.map(c => `<th class="cen">${esc(c.txt)}<br><button type="button" class="btn-link" data-notif-col="${esc(id)}|${c.k}">todas</button></th>`).join('')}</tr></thead><tbody>
      ${C.eventosNotif(m).map(e => `<tr><td>${esc(e.txt)}${e.ayuda ? `<br><span class="muted">${esc(e.ayuda)}</span>` : ''}</td>${C.CANALES_NOTIF.map(c => `<td class="cen"><input type="checkbox" name="n" value="${esc(id)}|${e.k}|${c.k}" aria-label="${esc(e.txt + ' por ' + c.txt)}" ${r[e.k]?.[c.k] ? 'checked' : ''}></td>`).join('')}</tr>`).join('')}
      </tbody></table></div>`, { ancha: true });
  }
  h += `<div class="acc notif-acc"><button class="btn primario">Guardar notificaciones</button>${borr ? ' <b class="sin-guardar">Hay cambios sin guardar</b>' : ''}${pref.editado_ms ? ` <span class="muted">Última vez guardado: ${C.fechaHoraTxt(pref.editado_ms)}${pref.editado_por && pref.editado_por !== email ? ' por ' + esc(pref.editado_por) : ''}</span>` : ''}</div><p class="form-msg notif-acc"></p></form>`;
  return h;
}
// ---------- APP EN EL CELULAR (02/12/2026): el panel se instala como app y recibe avisos (Web Push) ----------
// La suscripción de cada dispositivo se guarda en vending_push/{id} y el servicio polair-avisos (Hetzner) manda
// ahí los avisos tildados en la columna «Celular». La clave pública VAPID es de ese servicio (la privada vive solo allá).
const VAPID_PUBLICA = 'BOwlABCzhrOvOgy-QkKFy5cpzO5As7M-9I8qJPtZya2OVtowCrA_ey2KuQdoTeuQf2v075KkhUZqSs1wkAxCegE';
const APP = { soporta: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, reg: null, sub: undefined, ocupado: false, msg: '', instalar: null };
const esApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { scope: './' })
    .then(async r => { APP.reg = r; APP.sub = (await r.pushManager?.getSubscription()) || null; pedirRender(); })
    .catch(e => { console.warn('sw', e); APP.sub = null; });
  navigator.serviceWorker.addEventListener('message', ev => { if (ev.data?.tipo === 'push-renovar' && APP.sub) activarPush().catch(() => {}); });
} else APP.sub = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); APP.instalar = e; pedirRender(); });
addEventListener('appinstalled', () => { APP.instalar = null; avisar('App instalada. Abrila desde el ícono «Vending Polair».'); pedirRender(); });

const b64aBytes = s => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function idPush(endpoint) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(S.email + '|' + endpoint));
  return [...new Uint8Array(h)].slice(0, 20).map(x => x.toString(16).padStart(2, '0')).join('');
}
function nombreDispositivo() {
  const ua = navigator.userAgent;
  const so = /android/i.test(ua) ? 'Android' : esIOS() ? 'iPhone/iPad' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : 'Otro';
  const nav = /edg\//i.test(ua) ? 'Edge' : /samsungbrowser/i.test(ua) ? 'Samsung Internet' : /chrome|crios/i.test(ua) ? 'Chrome' : /firefox|fxios/i.test(ua) ? 'Firefox' : /safari/i.test(ua) ? 'Safari' : 'navegador';
  return so + ' · ' + nav + (esApp() ? ' · app instalada' : '');
}
async function guardarSuscripcion(sub, extra = {}) {
  const j = sub.toJSON(), { doc, setDoc } = fb.fs;
  await setDoc(doc(fb.db, 'vending_push', await idPush(j.endpoint)),
    { email: S.email, endpoint: j.endpoint, claves: { p256dh: j.keys.p256dh, auth: j.keys.auth }, ua: nombreDispositivo(), creado_ms: ahora(), ...extra });
}
async function activarPush() {
  if (DEMO) throw new Error('En la demo no se activan avisos.');
  if (!APP.reg) APP.reg = await navigator.serviceWorker.ready;
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') throw new Error(permiso === 'denied'
    ? 'Las notificaciones de esta página están bloqueadas en este dispositivo. Habilitalas en los ajustes del navegador (Configuración del sitio → Notificaciones) y probá de nuevo.'
    : 'No se dio permiso para las notificaciones.');
  const sub = (await APP.reg.pushManager.getSubscription()) || await APP.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(VAPID_PUBLICA) });
  await guardarSuscripcion(sub);
  APP.sub = sub;
}
async function desactivarPush() {
  const sub = APP.sub || await APP.reg?.pushManager.getSubscription();
  if (sub) {
    const { doc, deleteDoc } = fb.fs;
    try { await deleteDoc(doc(fb.db, 'vending_push', await idPush(sub.endpoint))); } catch (e) { console.warn('push', e.code); }
    await sub.unsubscribe().catch(() => {});
  }
  APP.sub = null;
}
async function accionApp(que) {
  if (APP.ocupado) return;
  APP.ocupado = true; APP.msg = ''; render();
  try {
    if (que === 'instalar' && APP.instalar) { APP.instalar.prompt(); const r = await APP.instalar.userChoice; if (r.outcome === 'accepted') APP.instalar = null; }
    if (que === 'activar') { await activarPush(); APP.msg = 'Listo: los avisos tildados en la columna «Celular» van a llegar a este dispositivo.'; }
    if (que === 'probar') { await guardarSuscripcion(APP.sub, { prueba_ms: ahora() }); APP.msg = 'Pedida. En menos de un minuto tiene que llegar una notificación de prueba.'; }
    if (que === 'desactivar') { await desactivarPush(); APP.msg = 'Avisos desactivados en este dispositivo.'; }
  } catch (e) { APP.msg = e.code === 'permission-denied' ? 'No se pudo guardar (permiso denegado). Volvé a entrar al panel y probá de nuevo.' : (e.message || String(e)); }
  APP.ocupado = false; render();
}
function tarjetaApp(email) {
  if (S.rol === 'admin' && email !== S.email)
    return tarjeta('App en el celular', '<p class="ayuda">Los avisos en el celular los activa cada persona desde su propio celular, entrando al panel con su cuenta. Acá se eligen qué avisos le llegan.</p>', { ancha: true });
  const dis = APP.ocupado ? ' disabled' : '';
  let h = '';
  if (esApp()) h += '<p><b>Estás usando la app instalada.</b></p>';
  else if (APP.instalar) h += `<p class="ayuda">Instalá el panel como app: queda con su ícono en la pantalla de inicio y se abre sin el navegador.</p><div class="acc"><button type="button" class="btn primario" data-app="instalar"${dis}>Instalar la app</button></div>`;
  else if (esIOS()) h += '<p class="ayuda"><b>Para instalarla en iPhone:</b> abrí esta página en Safari, tocá Compartir (el cuadrado con la flecha hacia arriba) → «Agregar a inicio». Después abrila desde el ícono «Vending Polair».</p>';
  else h += '<p class="ayuda"><b>Para instalarla en Android:</b> en Chrome, menú ⋮ → «Instalar app» (o «Agregar a la pantalla principal»). Queda el ícono «Vending Polair».</p>';
  if (!APP.soporta) h += `<p class="aviso-suave">${esIOS() && !esApp() ? 'En iPhone los avisos funcionan solo desde la app instalada (iOS 16.4 o más nuevo): instalala y activalos desde ahí.' : 'Este navegador no permite notificaciones. Probá con Chrome.'}</p>`;
  else if (APP.sub === undefined) h += '<p class="muted">Revisando los avisos de este dispositivo…</p>';
  else if (APP.sub) h += `<p><b>Avisos activados en este dispositivo</b> <span class="muted">(${esc(nombreDispositivo())})</span>. Llegan los que estén tildados en la columna «Celular».</p>
      <div class="acc"><button type="button" class="btn" data-app="probar"${dis}>Mandarme una notificación de prueba</button><button type="button" class="btn" data-app="desactivar"${dis}>Desactivar en este dispositivo</button></div>`;
  else h += `<p class="ayuda">Activá los avisos para recibir en este dispositivo, como notificación, los que tildes en la columna «Celular». Se activa una vez en cada celular.</p>
      <div class="acc"><button type="button" class="btn primario" data-app="activar"${dis}>Activar avisos en este dispositivo</button></div>`;
  if (APP.soporta && Notification.permission === 'denied') h += '<p class="aviso-suave">Las notificaciones de esta página están bloqueadas en este dispositivo: habilitalas en los ajustes del navegador (Configuración del sitio → Notificaciones).</p>';
  if (APP.msg) h += `<p class="form-msg">${esc(APP.msg)}</p>`;
  return tarjeta('App en el celular', h, { ancha: true });
}

// lo marcado en la solapa (se guarda como borrador en cada cambio y es lo que se envía al guardar)
function leerFormNotif(f) {
  const email = f.dataset.email, ids = f.dataset.maquinas ? f.dataset.maquinas.split(',') : [];
  const base = S.notifBorr.get(email) || S.notif.get(email) || {};
  const reglas = { ...(base.reglas || {}) };
  for (const id of ids) reglas[id] = {};
  for (const el of f.querySelectorAll('input[name=n]')) { const [id, ev, c] = el.value.split('|'); (reglas[id][ev] ||= {})[c] = el.checked; }
  return { whatsapp: f.querySelector('[name=whatsapp]').value, reglas };
}

// ---------- ACCESOS (admin) ----------
// ---------- historial de actualizaciones (solo admin) ----------
function vActualizaciones() {
  if (S.rol !== 'admin' && !verFirmware()) return vInicio();
  return vPantallasFirmware() + vCatalogoFirmware() + (esFabricante() || (DEMO && !DEMO_DUENO) ? vDatosFabricante() : '') + vHistorialActualizaciones();
}
// ---------- OTA de las pantallas ESP32 (17/12/2026) ----------
const fechaHora = ms => ms ? new Date(ms).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const nombrePantalla = f => S.maquinas[f.maquina_id]?.nombre || f.modelo || f.equipo;
const chipFw = e => `<span class="chip ${e.cls}">${esc(e.txt)}</span>`;
const nombrePaquete = c => c ? `${c.nombre} ${c.version} · rev. ${c.compilacion?.release ?? '?'}` : 'programa que ya no está en el catálogo';
function fichasFirmware() {
  const cat = [...S.fw.catalogo.values()], ords = [...S.fw.ordenes.values()];
  const porEquipo = new Map(Fw.PANTALLAS.map(p => [p.equipo, { ...p, id: p.equipo }]));
  for (const e of S.fw.equipos.values()) porEquipo.set(e.id, { ...(porEquipo.get(e.id) || {}), ...e, equipo: e.equipo || e.id });
  return [...porEquipo.values()].map(f => Fw.fichaPantalla(f, ords, cat));
}
function vPantallasFirmware() {
  const filas = fichasFirmware().map(f => {
    const o = f.orden, eo = o ? Fw.ESTADOS_ORDEN[o.estado] || { txt: o.estado, cls: 'h-sin' } : null;
    const hist = (f.historial || []).slice().sort((a, b) => b.ms - a.ms).map(h => `<li>${fechaHora(h.ms)} · ${esc(h.programa || '')} ${esc(h.version || '')} rev. ${esc(h.release ?? '?')}${h.orden ? ' · orden ' + esc(h.orden) : ''}</li>`).join('');
    const ords = f.ordenes.slice(0, 8).map(x => { const e = Fw.ESTADOS_ORDEN[x.estado] || { txt: x.estado, cls: 'h-sin' };
      const p = S.fw.catalogo.get(x.paquete);
      return `<li>${fechaHora(x.creado_ms)} · ${esc(nombrePaquete(p))} · ${chipFw(e)} · pidió ${esc(x.operador || '')}${x.motivo ? ' · ' + esc(x.motivo) : ''}</li>`; }).join('');
    return `<div class="fw-ficha">
      <div class="fw-cab"><b>${esc(nombrePantalla(f))}</b> <span class="muted">${esc(f.modelo || '')} · pantalla ${esc(f.equipo)} · ID de firmware ${esc(f.firmware_id || '—')}</span></div>
      <dl class="dl">
        <dt>Placa</dt><dd>${esc(f.placa_txt || f.placa || '—')}</dd>
        <dt>Programa confirmado</dt><dd>${f.sinConfirmar ? '<span class="chip h-aviso">Versión sin confirmar</span> <span class="muted">la placa todavía no informó qué programa arrancó</span>' : esc(f.confirmadoTxt)}</dd>
        <dt>Último cambio</dt><dd>${f.cambio_ms ? fechaHora(f.cambio_ms) : '—'}</dd>
        <dt>Última conexión</dt><dd>${f.ultima_conexion_ms ? fechaHora(f.ultima_conexion_ms) : 'sin informe todavía'}</dd>
        <dt>Versión pedida</dt><dd>${o ? `${esc(nombrePaquete(f.pedida))} ${chipFw(eo)} <span class="muted">pedida el ${fechaHora(o.creado_ms)} por ${esc(o.operador || '')}</span>` : '—'}</dd>
      </dl>
      <div class="acc-maq">${o ? (Fw.puedeCancelar(o) ? `<button class="btn" data-fw-cancelar="${esc(o.id)}">Cancelar la orden</button>` : '<span class="muted">La placa ya empezó a instalar: no se puede cancelar.</span>')
        : `<button class="btn primario" data-fw-enviar="${esc(f.equipo)}">Enviar actualización</button>`}</div>
      ${ords || hist ? `<details><summary>Historial</summary>${ords ? `<p class="ayuda">Órdenes</p><ul class="fw-hist">${ords}</ul>` : ''}${hist ? `<p class="ayuda">Programas que confirmó la placa</p><ul class="fw-hist">${hist}</ul>` : ''}</details>` : ''}
    </div>`;
  }).join('');
  return `<div class="grid">${tarjeta('Pantallas y programas', filas, { ancha: true,
    ayuda: 'Qué programa tiene cada pantalla del QR. «Programa confirmado» es lo que la placa informó al arrancar; la versión pedida es la orden en curso. Una orden queda pendiente mientras la pantalla esté desconectada o vendiendo, y se puede cancelar hasta que empiece a instalar. Pasa a «Instalada» solo cuando la placa confirma que arrancó bien con ese programa.' })}</div>`;
}
function vCatalogoFirmware() {
  const grupos = Fw.agruparCatalogo([...S.fw.catalogo.values()]);
  const altasAbiertas = new Set([...S.fw.altas.values()].filter(a => a.estado === 'pendiente').map(a => a.paquete));
  const cuerpo = grupos.length ? grupos.map(g => `<h3>${esc(g.aplicacion)}</h3>` + g.versiones.map(v => `
    <div class="fw-version"><div class="fw-cab"><b>${esc(v.nombre)}</b> <span class="chip">v${esc(v.version)}</span> <span class="muted">publicada ${fechaHora(v.publicada_ms)}</span></div>
      <p class="ayuda dato">Funciones: ${esc((v.funciones || []).join(', ') || '—')}</p>
      <div class="tabla-scroll"><table class="tabla"><thead><tr><th>Compilación</th><th>Placa</th><th>Revisión</th><th>Tamaño</th><th>Pantallas compatibles</th><th>Instalación</th><th>Estado</th><th></th></tr></thead><tbody>
      ${v.compilaciones.map(c => { const b = c.compilacion || {}, a = Fw.ASIGNACION[b.asignacion] || Fw.ASIGNACION['legacy-manual'], ea = Fw.estadoAlta(c);
        const accion = altasAbiertas.has(c.id) ? '<span class="muted">el servidor lo está verificando…</span>'
          : c.disponible && !c.retirada ? `<button class="btn" data-fw-retirar="${esc(c.id)}">Retirar</button>`
          : c.verificacion?.ok === false ? `<span class="muted">${esc(c.verificacion.motivo || '')}</span>`
          : `<button class="btn primario" data-fw-alta="${esc(c.id)}">Dar de alta</button>`;
        return `<tr><td>${esc(b.id || '')}</td><td>${esc(b.placa || '')}</td><td>${esc(b.release ?? '')}</td><td>${b.tamano ? (b.tamano / 1048576).toFixed(2) + ' MB' : ''}</td>
          <td>${(b.equipos || []).map(e => esc(e)).join(', ')}</td><td title="${esc(a.ayuda)}">${esc(a.txt)}</td><td>${chipFw(ea)}</td><td>${accion}</td></tr>`; }).join('')}
      </tbody></table></div></div>`).join('')).join('')
    : '<p class="muted">Todavía no hay programas en el catálogo. El servidor los toma de la carpeta de programas firmados de Hetzner.</p>';
  const ants = Fw.ordenarAnteriores([...S.fw.anteriores.values()]);
  const anteriores = ants.length ? `<h3>Versiones anteriores guardadas</h3>
    <p class="ayuda">Copias de los programas que tuvieron las pantallas, guardadas en el servidor para recuperar una placa o como historial. No se instalan por OTA: se cargan por USB en el banco (o, si hiciera falta, se vuelven a firmar con una revisión nueva).</p>
    <div class="tabla-scroll"><table class="tabla"><thead><tr><th>Programa</th><th>Versión</th><th>Qué es</th><th>Archivos</th><th>Hash</th><th>OTA</th></tr></thead><tbody>
    ${ants.map(a => `<tr><td>${esc(a.programa)}</td><td><b>${esc(a.version)}</b></td><td>${esc(Fw.CLASE_ANTERIOR[a.clase] || a.clase || '')}${a.notas ? `<br><span class="muted">${esc(a.notas)}</span>` : ''}</td>
      <td>${(a.archivos || []).map(f => esc(f.nombre)).join(', ')}</td><td>${chipFw(a.verificado ? { txt: 'Verificado', cls: 'h-ok' } : { txt: 'No coincide', cls: 'h-falla' })}</td><td>${a.seleccionable_ota ? 'Sí' : 'No'}</td></tr>`).join('')}
    </tbody></table></div>` : '';
  return `<div class="grid">${tarjeta('Catálogo de programas', cuerpo + anteriores, { ancha: true,
    ayuda: 'Programas firmados para las pantallas del QR, guardados en el servidor de Hetzner. Cada versión puede tener varias compilaciones (una por placa o por pantalla, porque la firma incluye la máquina). Antes de dar de alta, el servidor revisa firma, tamaño, hash y manifiesto; si algo no coincide, no la ofrece. Retirar deja de ofrecerla para órdenes nuevas.' })}</div>`;
}
function formOrdenFirmware(equipo) {
  const f = fichasFirmware().find(x => x.equipo === equipo);
  if (!f) return avisar('No encuentro esa pantalla.');
  const ops = Fw.compilacionesPara([...S.fw.catalogo.values()], equipo, f);
  const lista = ops.length ? ops.map((x, i) => `<label class="fw-op${x.motivo ? ' fw-off' : ''}"><input type="radio" name="paquete" value="${esc(x.paquete.id)}" ${x.motivo ? 'disabled' : ''} ${!x.motivo && !ops.slice(0, i).some(y => !y.motivo) ? 'checked' : ''}>
      <span><b>${esc(x.paquete.nombre)}</b> v${esc(x.paquete.version)} · compilación ${esc(x.paquete.compilacion?.id)} · revisión ${esc(x.paquete.compilacion?.release)}
      ${x.motivo ? `<br><span class="muted">${esc(x.motivo)}</span>` : ''}</span></label>`).join('')
    : '<p class="muted">No hay programas disponibles para esta pantalla.</p>';
  abrirModal(`<form id="form-fw-orden" data-equipo="${esc(equipo)}"><h2>Enviar actualización · ${esc(nombrePantalla(f))} (${esc(equipo)})</h2>
    <p class="ayuda">Tiene: ${esc(f.confirmadoTxt)}. Elegí el programa. La pantalla lo instala cuando esté conectada y sin una venta en curso, y avisa cuando arrancó bien.</p>
    <div class="fw-ops">${lista}</div>
    <p class="form-msg"></p>
    <div class="acc-maq"><button type="submit" class="btn primario" ${ops.some(x => !x.motivo) ? '' : 'disabled'}>Enviar actualización</button> <button type="button" class="btn" data-cerrar>Cancelar</button></div></form>`);
}
async function crearOrdenFirmware(equipo, paqueteId) {
  const f = fichasFirmware().find(x => x.equipo === equipo), paquete = S.fw.catalogo.get(paqueteId);
  const motivo = Fw.validarNuevaOrden({ equipo, paquete, ficha: f, ordenes: [...S.fw.ordenes.values()] });
  if (motivo) throw new Error(motivo);
  if (!confirm(`Instalar ${nombrePaquete(paquete)} en ${nombrePantalla(f)} (${equipo}).\n\nLa pantalla deja de vender mientras se reinicia. ¿Enviar la orden?`)) return false;
  if (DEMO) { avisar('En la demo no se envían órdenes a ninguna pantalla.'); return true; }
  const { collection, addDoc, serverTimestamp } = fb.fs;
  await addDoc(collection(fb.db, Fw.COL.ordenes), { equipo, maquina_id: f.maquina_id || null, paquete: paqueteId, estado: 'pendiente',
    operador: String(S.email || '').toLowerCase(), uid: S.uid, creado: serverTimestamp() });
  auditar('firmware_orden', { equipo, paquete: paqueteId }).catch(() => {});
  avisar('Orden registrada. El estado se ve en «Pantallas y programas».');
  return true;
}
async function cancelarOrdenFirmware(id) {
  const o = S.fw.ordenes.get(id);
  if (!Fw.puedeCancelar(o)) return avisar('Esa orden ya no se puede cancelar.');
  if (!confirm('¿Cancelar la orden de actualización de ' + o.equipo + '?')) return;
  if (DEMO) return avisar('En la demo no se cancela nada.');
  try {
    const { doc, updateDoc, serverTimestamp } = fb.fs;
    await updateDoc(doc(fb.db, Fw.COL.ordenes, id), { estado: 'cancelada', cancelada_por: String(S.email || '').toLowerCase(), cancelada: serverTimestamp() });
    auditar('firmware_orden_cancelada', { id, equipo: o.equipo }).catch(() => {});
    avisar('Orden cancelada.');
  } catch (e) { avisar(e.code === 'permission-denied' ? 'La placa ya empezó a instalar: no se puede cancelar.' : 'No se pudo cancelar (' + (e.code || e.message) + ').'); }
}
async function pedirAltaFirmware(paquete, accion) {
  const c = S.fw.catalogo.get(paquete);
  if (!c) return;
  const txt = accion === 'alta' ? `¿Dar de alta ${nombrePaquete(c)}? El servidor revisa firma, tamaño y hash antes de ofrecerla.` : `¿Retirar ${nombrePaquete(c)} del catálogo? Deja de ofrecerse en órdenes nuevas.`;
  if (!confirm(txt)) return;
  if (DEMO) return avisar('En la demo no se cambia el catálogo.');
  try {
    const { collection, addDoc, serverTimestamp } = fb.fs;
    await addDoc(collection(fb.db, Fw.COL.altas), { paquete, accion, estado: 'pendiente', por: String(S.email || '').toLowerCase(), creado: serverTimestamp() });
    auditar('firmware_' + accion, { paquete }).catch(() => {});
    avisar(accion === 'alta' ? 'Pedido de alta enviado: en unos segundos el servidor la verifica.' : 'Pedido de retiro enviado.');
  } catch (e) { avisar('No se pudo pedir (' + (e.code || e.message) + ').'); }
}
function vHistorialActualizaciones() {
  if (S.rol !== 'admin' && !DEMO) return '';
  const items = ACTUALIZACIONES.map(a => `<li class="act-item">
      <div class="act-cab"><b>${esc(a.fecha)}${a.hora ? ' ' + esc(a.hora) : ''}</b>${a.version ? ` <span class="chip h-ok">v${esc(a.version)}</span>` : ''}
        ${(a.partes || []).map(p => `<span class="chip">${esc(p)}</span>`).join(' ')}</div>
      <div class="act-tit">${esc(a.titulo)}</div>
      <details class="info" data-persist="act-${esc(a.version || a.fecha)}-${esc(a.titulo)}"><summary>${(a.cambios || []).length === 1 ? 'Ver el cambio' : `Ver los ${(a.cambios || []).length} cambios`}</summary><ul>${(a.cambios || []).map(c => `<li>${esc(c)}</li>`).join('')}</ul></details>
      ${a.respaldo ? `<p class="ayuda dato">Respaldo previo: ${esc(a.respaldo)}</p>` : ''}</li>`).join('');
  return `<div class="grid">${tarjeta('Historial de actualizaciones', `<ul class="act-lista">${items}</ul>`,
    { ancha: true, ayuda: `Qué se cambió en el sistema vending y cuándo: panel, servidor de las máquinas, avisos, facturación y reglas de acceso. Antes de cada cambio se hace un respaldo completo. <span data-dato>Versión del panel en uso: ${VERSION_PANEL}.</span> Solo lo ven los administradores de Polair.` })}</div>`;
}
function vAccesos() {
  if (S.rol !== 'admin') return '';
  return tarjeta('Accesos: quién puede entrar', `<p class="ayuda">Cargá el email de la persona y elegí qué máquinas ve y si entra a la vista completa o a la simple. Entra con Google usando ese email (o con un link al email si lo habilitás). Cada cambio queda registrado con tu usuario. Si el acceso no tiene vista cargada, se toma como completa.</p>
    <button class="btn primario" data-editar-acceso="">+ Dar acceso</button>
    <div class="tabla-scroll"><table class="tabla"><thead><tr><th>Email</th><th>Nombre</th><th>Máquinas</th><th>Rol</th><th>Vista</th><th>Importes</th><th>Ingreso</th><th></th></tr></thead><tbody>
    ${S.accesos.map(a => `<tr><td>${esc(a.email)}</td><td>${esc(a.nombre || '')}</td><td>${(a.maquinas || []).map(id => esc(nombreMaq(id))).join(', ')}</td><td>${esc(ROLES[a.rol] || a.rol)}</td><td>${V.etiquetaVista(a)}</td><td>${a.ver_dinero === false ? 'Ocultos' : 'Visibles'}</td><td>${a.permitir_link ? 'Google o email y clave' : 'Solo Google'}</td><td><button class="btn" data-editar-acceso="${esc(a.email)}">Editar</button></td></tr>`).join('') || '<tr><td colspan="8" class="vacio">Todavía no diste accesos</td></tr>'}
    </tbody></table></div>
    <p class="ayuda">Roles: <b>Dueño</b>, <b>Empleado</b> y <b>Técnico</b> pueden registrar cierres de monedero y billetero. <b>Solo lectura</b> mira y no carga nada. La vista <b>Completa</b> es el panel entero. La <b>Simple</b> muestra estado, hielo, ventas y avisos, y no deja cambiar la configuración ni los accesos.</p>`, { ancha: true });
}

// ======================= detalle y formularios =======================
function abrirModal(html) { $('#modal-cuerpo').innerHTML = html; compactarVista($('#modal-cuerpo')); $('#modal').showModal(); }
function detalleLista(titulo, lista) {
  const com = lista.filter(C.esComercial);
  abrirModal(`<h2>${esc(titulo)}</h2><p class="muted">${lista.length} registros · ${com.length} pagados · ${pesos(com.reduce((s, v) => s + v.monto, 0))} · ${numFmt.format(com.reduce((s, v) => s + (v.kg || 0), 0))} kg</p>${tablaVentas(lista, { max: 300 })}`);
}
function detalleVenta(id) {
  const v = ventaPorId(id); if (!v) return;
  if (esSimple()) {
    const fila = (k, x) => `<dt>${k}</dt><dd>${x}</dd>`;
    abrirModal(`<h2>${esc(nomProd(v))}</h2>
      <p>${chipPago(v)} <b>${pesos(v.monto)}</b></p>
      <dl class="dl">
        ${fila('Cuándo', C.fechaHoraTxt(v.fecha_ms))}
        ${fila('Máquina', esc(nombreMaq(v.maquina_id)))}
        ${fila('Medio', esc(medioTxt(v)))}
        ${v.kg != null ? fila('Kilos', numFmt.format(v.kg) + ' kg') : ''}
        ${v.devuelto ? fila('Devuelto', pesos(v.devuelto)) : ''}
      </dl>`);
    return;
  }
  const nombres = { orden_creada: 'Orden creada en Mercado Pago', en_terminal: 'Cobro visible en la Point', pagado: 'Pago confirmado', asignado: 'El ESP32 empezó a enviar los pulsos',
    entregado: 'Pulsos confirmados por el ESP32', falla_entrega: 'Tanda de pulsos incompleta', rechazado: 'Pago rechazado', cancelado: 'Cobro cancelado', vencido: 'El cobro venció sin pagarse', revision: 'Pago por confirmar' };
  const pasos = [...(v.pasos || [])];
  if (!pasos.length) { if (v.creado_ms) pasos.push({ tipo: 'orden_creada', ms: v.creado_ms }); if (v.pagado_ms) pasos.push({ tipo: 'pagado', ms: v.pagado_ms }); }
  for (const d of v.devoluciones || []) pasos.push({ tipo: 'devolucion', ms: d.ms, txt: 'Devolución de ' + pesos(d.monto) });
  pasos.sort((a, b) => (a.ms ?? 0) - (b.ms ?? 0));
  const fila = (k, x) => `<dt>${k}</dt><dd>${x}</dd>`, hie = v.origen === 'pukuicloud';
  abrirModal(`<h2>${esc(nomProd(v))} · ${pesos(v.monto)}</h2>
    <p>${chipPago(v)} ${v.prueba ? '<span class="chip prueba">Cobro de prueba</span>' : ''}</p>
    <h3>Pasos</h3><ol class="crono">${pasos.map(p => `<li><b>${C.fechaHoraTxt(p.ms, true)}</b> ${esc(p.txt || nombres[p.tipo] || p.tipo)}</li>`).join('')}</ol>
    <h3>Registro separado</h3><dl class="dl">
      ${fila('Pago', esc(C.ESTADO_PAGO[v.estado_pago] || 'Sin dato'))}
      ${hie ? '' : fila('Pulsos del ESP32', esc(C.ESTADO_ENTREGA[v.estado_entrega] || 'Sin dato') + (v.pulsos_enviados != null ? ' · ' + v.pulsos_enviados + ' pulsos' : ''))}
      ${fila('Entrega física de hielo', (hie || v.consolidada) && v.kg != null ? numFmt.format(v.kg) + ' kg pesados por la máquina' : esc(C.ENTREGA_FISICA[v.entrega_fisica] || 'Sin medición'))}
      ${v.consolidada ? fila('Registro de la máquina', 'La máquina la anotó como venta en monedas a las ' + C.fechaHoraTxt(v.registro_maquina.fecha_ms, true)
        + (v.registro_maquina.canal != null ? ' · ' + esc(nombreCanal(S.maquinas[v.maquina_id], v.registro_maquina.canal, v)) : '') + ' · se cuenta una sola vez, como cobro de Mercado Pago') : ''}
      ${v.sin_registro_maquina ? fila('Registro de la máquina', '<b>No apareció</b> una venta en monedas de la máquina con este importe en los 20 minutos siguientes al cobro') : ''}
    </dl>
    <h3>Datos</h3><dl class="dl">
      ${fila('Máquina', esc(nombreMaq(v.maquina_id)))}${fila('Venta', esc(v.venta_id))}${hie ? '' : fila('Orden Mercado Pago', esc(v.order_id || 'Sin dato')) + fila('Pago Mercado Pago', esc(v.pago_id || 'Sin dato'))}
      ${fila('Medio', esc(medioTxt(v)) + (v.cuotas ? ' · ' + v.cuotas + ' cuota' + (v.cuotas > 1 ? 's' : '') : ''))}
      ${fila('Precio al momento', pesos(v.precio))}${fila(hie || v.consolidada ? 'Kilos' : 'Kilos previstos', v.kg == null ? 'Sin dato' : numFmt.format(v.kg) + ' kg' + (hie || v.kg_origen === 'maquina' ? ' <span class="muted">(balanza de la máquina)</span>' : v.kg_origen !== 'catalogo' ? ' <span class="muted">(inferido del nombre)</span>' : ''))}
      ${fila(hie ? 'Bolsas' : 'Bolsas previstas', v.bolsas == null ? 'Sin dato' : v.bolsas + (!hie && v.bolsas_origen !== 'catalogo' ? ' <span class="muted">(inferido)</span>' : ''))}
      ${fila('Devuelto', v.devuelto ? pesos(v.devuelto) : '—')}${fila('Comisión / neto', v.comision != null ? pesos(v.comision) + ' / ' + pesos(v.neto) : 'Sin dato (falta la liquidación)')}
      ${v.motivo_falla ? fila('Detalle de la tanda', esc(v.motivo_falla)) : ''}
      ${fila('Origen del registro', v.consolidada ? 'Cobro QR de Mercado Pago + venta registrada por la máquina de hielo (PukuiCloud)' : v.origen === 'mercadopago_point' ? (v.medio === 'tarjeta' ? 'Cobro con tarjeta en la Point Smart' : 'Cobro QR de Mercado Pago (Point Smart)') : C.esHielo(S.maquinas[v.maquina_id] || {}) && !hie ? 'Cobro QR de Mercado Pago' : { importado: 'Historial importado (algunos pasos sin hora)', demo: 'Datos de muestra', firebase_qr: 'Firebase QR (Vending 1)', servidor: 'Servidor Point Smart', pukuicloud: 'Registro de la máquina de hielo (PukuiCloud)' }[v.origen] || 'Servidor de vending')}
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
      ${String(id).startsWith('HIELO-') ? `<label>Número de máquina de hielo (MCN)<input value="${esc(m.mcn || '')}" readonly></label>`
        : `<label>Número de máquina de hielo (MCN)<input name="mcn" value="${esc(m.mcn || '')}" maxlength="40" autocomplete="off" spellcheck="false" placeholder="Ej. ABF7F4CAC80596A2" style="text-transform:uppercase"></label>
      <p class="ayuda" style="grid-column:1/-1">Solo si la máquina tiene la placa PukuiCloud. El MCN está en la máquina, en Setting → Machine. Al guardarlo, en menos de un minuto el servidor empieza a traer las ventas, los eventos y el estado de la placa a esta máquina, y aparece la solapa Estado. Dejalo vacío si no tiene.</p>`}
      ${campo('cliente', 'Cliente')}${campo('sede', 'Ubicación')}${campo('direccion', 'Dirección')}${campo('ciudad', 'Ciudad')}
      ${campo('lat', 'Latitud (para el clima)', 'number', 'step="any"')}${campo('lon', 'Longitud', 'number', 'step="any"')}
      ${campo('precio_usd', 'Precio contado sin IVA (USD, para el retorno; se le suma IVA 10,5%)', 'number', 'step="1" placeholder="23500"')}
      <label>Fecha de instalación<input name="instalada" type="date" value="${m.instalada_ms ? C.claveDia(m.instalada_ms) : ''}"></label>
      <p class="ayuda" id="tipo-cambio-vista" style="grid-column:1/-1">${esc(textoDolarGuardado(m))}</p>
      <p id="tipo-cambio-error" hidden style="color:var(--critico);grid-column:1/-1;margin:0"></p>
      <label id="tipo-cambio-manual" hidden>Tipo de cambio a mano ($ por USD, si no se pudo leer el dólar oficial)<input name="tipo_cambio" type="number" step="0.01" min="100" placeholder="Ej. 1585"></label>
      <p class="ayuda" style="grid-column:1/-1">Desde este día se cuentan las ventas, los gráficos, los horarios, el stock, los avisos, los eventos, los cierres y las exportaciones. Lo anterior queda como puesta en marcha y solo lo ves vos: no se mezcla con los números.</p>
      <label class="check"><input name="ocultar_precio" type="checkbox" ${m.ocultar_precio ? 'checked' : ''}> No mostrar el precio de compra</label>
      <p class="ayuda" style="grid-column:1/-1">El precio es el contado en dólares sin IVA: al retorno se le suma el 10,5 %. El dólar es el oficial vendedor del día de instalación; si ese día no hay cotización, se usa la de hasta 7 días antes. El ritmo es el promedio desde la instalación. En las de hielo descuenta comisiones, devoluciones, electricidad y bolsas. En las máquinas reales el retorno solo se muestra si se paga en menos de un año; si con esos costos no se recupera, se avisa igual.</p>
      <div class="acc"><button class="btn primario">Guardar</button></div><p class="form-msg"></p></form>`);
}
function filaAgua(m, vs, t0, fila) {
  const a = C.mantenimientoAgua(m, vs, t0);
  if (!a) return '';
  const resto = a.vencido ? '<b style="color:var(--critico)">Ya toca cambiar el filtro</b>' : `faltan ${numFmt.format(Math.round(a.faltanKg))} kg` + (a.dias != null ? ` (~${numFmt.format(Math.round(a.dias))} días al ritmo de esta semana)` : '');
  return fila('Mantenimiento del agua', `${numFmt.format(Math.round(a.kg))} de ${numFmt.format(a.cadaKg)} kg desde ${a.desdeMs ? C.fechaTxt(a.desdeMs) : 'siempre'} · ${resto}`);
}
// ---------- tabla de seguimiento: todas las máquinas de un vistazo (solapa Máquinas) ----------
function tablaSeguimiento(maqs, t0) {
  const hoy = C.inicioDia(t0);
  const filas = maqs.map(m => {
    const est = textoEstadoSimple(m), vs = todasVentas().filter(v => v.maquina_id === m.id && !v.prueba);
    const deHoy = vs.filter(v => C.esComercial(v) && v.fecha_ms >= hoy), plata = deHoy.reduce((s, v) => s + (v.monto || 0), 0);
    const ult = vs.filter(C.esComercial).sort((a, b) => b.fecha_ms - a.fecha_ms)[0];
    const hielo = hieloActual(m), hl = m.hielo || {};
    let bolsas = '—', claseB = '';
    if (C.esHielo(m) && hl.bolsas != null) {
      const aut = C.autonomiaBolsas(vs, hl.bolsas, t0), av = C.avisoBolsas(m, aut);
      bolsas = numFmt.format(hl.bolsas) + (aut && !aut.sinVentas && Number.isFinite(aut.horasMin) ? ` <span class="muted">· ~${horasTxt(aut.horasMin)}</span>` : '');
      if (av.bajas || av.poca_autonomia) claseB = ' class="seg-alerta"';
    }
    const falla = eventosDe(m.id).filter(e => e.nivel === 'falla' && e.ms >= t0 - C.DIA).sort((a, b) => b.ms - a.ms)[0];
    return `<tr><td><b>${esc(m.nombre || m.id)}</b><br><span class="muted">${esc(m.sede || '')}</span></td>
      <td><span class="chip h-${est.clave}">${esc(est.txt)}</span></td>
      <td>${lineasConexionSimple(m).map(([k, t]) => `${esc(k)}: ${esc(t)}`).join('<br>')}</td>
      <td>${hielo ? esc(V.textoHielo(hielo.sinDato ? { desconocido: hielo.desconocido } : hielo)) : '—'}</td>
      <td class="num"${claseB}>${bolsas}</td>
      <td class="num">${deHoy.length}${S.verDinero && deHoy.length ? ' · ' + pesos(plata) : ''}</td>
      <td>${ult ? C.fechaHoraTxt(ult.fecha_ms) : 'Sin ventas'}</td>
      <td>${falla ? esc(C.txtEvento(falla)) + ' <span class="muted">' + C.horaTxt(falla.ms) + '</span>' : '<span class="muted">Ninguna</span>'}</td></tr>`;
  }).join('');
  return tarjeta('Seguimiento de todas las máquinas', `<div class="tabla-scroll"><table class="tabla tabla-seg"><thead><tr><th>Máquina</th><th>Estado</th><th>Conexión</th><th>Hielo</th><th class="num">Bolsas</th><th class="num">Ventas hoy</th><th>Última venta</th><th>Falla (24 h)</th></tr></thead><tbody>${filas}</tbody></table></div>`,
    { ancha: true, ayuda: 'Bolsas: las que informó la máquina y para cuánto alcanzan si se vende como el mejor día de las últimas 4 semanas. En rojo, las que están por debajo de su aviso de bolsas (solapa Stock). Falla: la última que avisó la máquina en las últimas 24 horas.' });
}
// ---------- notas y contactos internos (solo Polair) ----------
const ROLES_CONTACTO = ['Dueño', 'Encargado', 'Técnico', 'Proveedor de bolsas', 'Otro'];
// conexión de la máquina (14/12/2026): número de chip, WiFi y su clave. Van con las notas porque solo las ve Polair.
function bloqueConexionMaq(n) {
  const c = n.conexion || {};
  if (!c.chip && !c.wifi && !c.wifi_clave) return '';
  const fila = (k, x) => `<dt>${k}</dt><dd>${x}</dd>`;
  return `<dl class="dl">${fila('Número de chip', c.chip ? esc(c.chip) : '<span class="muted">Sin cargar</span>')}${fila('WiFi', c.wifi ? esc(c.wifi) : '<span class="muted">Sin cargar</span>')}
    ${fila('Clave del WiFi', c.wifi_clave ? `<details class="clave-wifi"><summary>Ver clave</summary><code>${esc(c.wifi_clave)}</code></details>` : '<span class="muted">Sin cargar</span>')}</dl>`;
}
// cobro con Mercado Pago (14/12/2026): identificadores públicos del QR de cada máquina (equipo, ruta, cuenta, caja).
// Nunca tokens ni claves: eso queda en el servidor de cobro.
const CAMPOS_COBRO_MP = [['equipo', 'Equipo QR (ID en Firebase)', 'Ej. fire-002'], ['firmware', 'ID que manda el firmware', 'Ej. fire-002'],
  ['cuenta', 'Cuenta que cobra (titular)', ''], ['vendedor', 'Vendedor de Mercado Pago (sellerId)', ''], ['sucursal', 'Sucursal de Mercado Pago', ''],
  ['store_id', 'ID de la sucursal (storeId)', ''], ['caja', 'Caja QR (nombre)', ''], ['pos', 'Caja QR (POS interno)', ''], ['external_id', 'Caja QR (external_id)', ''],
  ['ruta_revision', 'Revisión de la ruta', '']];
const ESTADO_RUTA = { activa: 'Activa', inactiva: 'Inactiva (no cobra en esta cuenta)', sin_verificar: 'Sin verificar' };
function bloqueCobroMp(n) {
  const c = n.cobro_mp || {};
  if (!CAMPOS_COBRO_MP.some(([k]) => c[k]) && !c.ruta && !c.nota) return '';
  const fila = (k, x) => `<dt>${k}</dt><dd>${x}</dd>`;
  return `<h3>Cobro con Mercado Pago (QR)</h3><dl class="dl">
    ${c.ruta ? fila('Ruta de cobro', `<b>${esc(ESTADO_RUTA[c.ruta] || c.ruta)}</b>`) : ''}
    ${CAMPOS_COBRO_MP.filter(([k]) => c[k]).map(([k, t]) => fila(esc(t), esc(c[k]))).join('')}</dl>
    ${c.nota ? `<p class="notas-maq" style="white-space:pre-wrap">${esc(c.nota)}</p>` : ''}`;
}
function bloqueNotasMaq(m) {
  const n = S.notasMaq[m.id] || {}, cs = (n.contactos || []).filter(c => c.nombre || c.telefono || c.email), cx = bloqueConexionMaq(n);
  const mp = bloqueCobroMp(n);
  if (!n.notas && !cs.length && !cx) return '<h3>Notas internas <span class="muted">(solo Polair)</span></h3><p class="muted">Sin notas, contactos ni datos de conexión cargados.</p>' + mp;
  const tel = t => { const d = String(t || '').replace(/\D/g, ''); return d ? `<a href="https://wa.me/${esc(d)}" target="_blank" rel="noopener">${esc(t)}</a>` : ''; };
  return `<h3>Notas internas <span class="muted">(solo Polair)</span></h3>
    ${cx}
    ${n.notas ? `<p class="notas-maq" style="white-space:pre-wrap">${esc(n.notas)}</p>` : ''}
    ${cs.length ? `<table class="tabla"><thead><tr><th>Contacto</th><th>Rol</th><th>Teléfono</th><th>Email</th></tr></thead><tbody>${cs.map(c => `<tr><td>${esc(c.nombre || '')}</td><td>${esc(c.rol || '')}</td><td>${tel(c.telefono)}</td><td>${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
    ${mp}
    ${n.editado_ms ? `<p class="ayuda dato">Última edición: ${C.fechaHoraTxt(n.editado_ms)}${n.editado_por ? ' · ' + esc(n.editado_por) : ''}</p>` : ''}`;
}
function formNotasMaq(id) {
  const m = S.maquinas[id] || {}, n = S.notasMaq[id] || {}, cs = [...(n.contactos || []), {}, {}, {}].slice(0, Math.max(3, (n.contactos || []).length + 2));
  const cx = n.conexion || {}, mp = n.cobro_mp || {};
  abrirModal(`<h2>Notas, contactos y conexión · ${esc(m.nombre || id)}</h2>
    <form id="form-notas-maq" class="form" data-id="${esc(id)}">
      <label>Número de chip<input name="chip" maxlength="40" autocomplete="off" spellcheck="false" value="${esc(cx.chip || '')}" placeholder="Número de línea o del chip (SIM)"></label>
      <label>WiFi (nombre de la red)<input name="wifi" maxlength="64" autocomplete="off" spellcheck="false" value="${esc(cx.wifi || '')}"></label>
      <label>Clave del WiFi<input name="wifi_clave" type="password" maxlength="64" autocomplete="new-password" spellcheck="false" value="${esc(cx.wifi_clave || '')}"></label>
      <label class="check"><input type="checkbox" data-ver-clave> Mostrar la clave</label>
      <label style="grid-column:1/-1">Notas (solo las ve Polair)<textarea name="notas" rows="6" maxlength="4000" placeholder="Ej.: llave del gabinete la tiene el encargado de la playa; el rollo de bolsas lo trae Juan los lunes">${esc(n.notas || '')}</textarea></label>
      <div style="grid-column:1/-1"><h3>Contactos</h3><table class="tabla"><thead><tr><th>Nombre</th><th>Rol</th><th>Teléfono</th><th>Email</th></tr></thead><tbody>
        ${cs.map((c, i) => `<tr><td><input name="c${i}_nombre" maxlength="80" value="${esc(c.nombre || '')}" aria-label="Nombre"></td>
          <td><select name="c${i}_rol" aria-label="Rol">${['', ...ROLES_CONTACTO].map(r => `<option${(c.rol || '') === r ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></td>
          <td><input name="c${i}_telefono" maxlength="30" inputmode="tel" value="${esc(c.telefono || '')}" aria-label="Teléfono"></td>
          <td><input name="c${i}_email" type="email" maxlength="120" value="${esc(c.email || '')}" aria-label="Email"></td></tr>`).join('')}
      </tbody></table><p class="ayuda">Para borrar un contacto dejá la fila vacía. Para sumar más de los que entran, guardá y volvé a abrir.</p></div>
      <div style="grid-column:1/-1"><h3>Cobro con Mercado Pago (QR)</h3></div>
      <label>Ruta de cobro<select name="mp_ruta">${[['', 'Sin cargar'], ...Object.entries(ESTADO_RUTA)].map(([k, t]) => `<option value="${k}"${(mp.ruta || '') === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      ${CAMPOS_COBRO_MP.map(([k, t, ph]) => `<label>${esc(t)}<input name="mp_${k}" maxlength="80" autocomplete="off" spellcheck="false" value="${esc(mp[k] || '')}"${ph ? ` placeholder="${esc(ph)}"` : ''}></label>`).join('')}
      <label style="grid-column:1/-1">Nota del cobro<textarea name="mp_nota" rows="3" maxlength="1000">${esc(mp.nota || '')}</textarea></label>
      <p class="ayuda" style="grid-column:1/-1">Solo identificadores: nunca cargues acá tokens, claves ni la firma del webhook.</p>
      <p class="ayuda" style="grid-column:1/-1">Esto no lo ven los clientes ni las personas con acceso a la máquina: solo los administradores de Polair.</p>
      <div class="acc"><button class="btn primario">Guardar</button></div><p class="form-msg"></p></form>`);
}
function formAcceso(email) {
  const a = S.accesos.find(x => x.email === email) || { maquinas: [], rol: 'dueno', ver_dinero: true };
  const vista = V.vistaDe(a);
  abrirModal(`<h2>${email ? 'Acceso de ' + esc(email) : 'Dar acceso'}</h2>
    <form id="form-acceso" class="form" data-email="${esc(email)}">
      <label>Email<input name="email" type="email" required value="${esc(email)}" ${email ? 'readonly' : ''}></label>
      <label>Nombre<input name="nombre" value="${esc(a.nombre || '')}"></label>
      <fieldset><legend>Máquinas que puede ver</legend>${Object.values(S.maquinas).map(m => `<label class="check"><input type="checkbox" name="maq" value="${esc(m.id)}" ${(a.maquinas || []).includes(m.id) ? 'checked' : ''}> ${esc(m.nombre || m.id)}</label>`).join('') || '<span class="muted">No hay máquinas cargadas</span>'}</fieldset>
      <label>Rol<select name="rol">${Object.entries(ROLES).map(([k, t]) => `<option value="${k}" ${a.rol === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <fieldset><legend>Qué panel ve</legend>
        <label class="check"><input type="radio" name="vista" value="completa" ${vista !== 'simple' ? 'checked' : ''}> Completa: ve todo el panel</label>
        <label class="check"><input type="radio" name="vista" value="simple" ${vista === 'simple' ? 'checked' : ''}> Simple: estado, hielo, ventas y avisos</label>
      </fieldset>
      <p class="ayuda" style="grid-column:1/-1">La simple no muestra la parte técnica ni deja cambiar la configuración o los accesos. Si no elegís, queda completa.</p>
      <label class="check"><input type="checkbox" name="ver_dinero" ${a.ver_dinero !== false ? 'checked' : ''}> Puede ver importes</label>
      <label class="check"><input type="checkbox" name="permitir_link" ${(email ? a.permitir_link : true) ? 'checked' : ''}> Puede entrar con email y clave (o link al email), además de Google</label>
      <p class="ayuda" style="grid-column:1/-1">La clave la crea la persona: en la pantalla de ingreso escribe su email y toca «Crear mi clave». Le llega un mail para elegirla.</p>
      <div class="acc"><button class="btn primario">Guardar</button>${email ? ' <button type="button" class="btn peligro" data-quitar-acceso="' + esc(email) + '">Quitar acceso</button>' : ''}</div><p class="form-msg"></p></form>`);
}
const aLocal = ms => { const p = C.partesAR(ms), z = n => String(n).padStart(2, '0'); return p.y + '-' + z(p.m) + '-' + z(p.d) + 'T' + z(p.h) + ':' + z(p.mi); };
const deLocal = txt => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(txt || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + 3 * 3600000 : null; };
function ultimoCierre(maqId, antesDe = Infinity) { return [...S.cierres.values()].filter(c => c.maquina_id === maqId && c.ms < antesDe).sort((a, b) => b.ms - a.ms)[0]; }
function formCierre() {
  const ids = (misMaquinas() || Object.keys(S.maquinas)).filter(id => (!S.elegida || id === S.elegida) && !C.esHielo(S.maquinas[id]));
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
  if (e.target.id === 'notif-usuario') { S.notifUsuario = e.target.value; render(); return; }
  const fn = e.target.closest?.('#form-notif'); if (fn) S.notifBorr.set(fn.dataset.email, leerFormNotif(fn));
  const fa = e.target.closest?.('#form-ajustes'); if (fa && e.target.id !== 'set-elegido') marcarDistintos(fa);
});
// Rollo parcial: «Sumar bolsas» pone en «Cantidad de bolsas» lo que tiene la máquina ahora + lo cargado.
document.addEventListener('input', e => {
  if (e.target.name !== 'sumar_bolsas') return;
  const f = e.target.closest('#form-ajustes'), txt = $('#sumar-bolsas-txt'); if (!f || !f.elements.bolsas) return;
  const actual = Number(valoresAjustesMaq(S.maquinas[f.dataset.id]).bolsas?.[2] ?? 0), s = e.target.value.trim();
  if (s === '') { f.elements.bolsas.value = String(actual); txt.textContent = `Escribí cuántas cargaste y se suman a las ${actual} que tiene ahora.`; }
  else if (!/^\d{1,5}$/.test(s)) txt.textContent = 'Poné un número entero.';
  else { f.elements.bolsas.value = String(actual + Number(s)); txt.textContent = `${actual} + ${Number(s)} = ${actual + Number(s)} bolsas. Apretá «Enviar a la máquina».`; }
  marcarDistintos(f);
});
document.addEventListener('input', e => { const fq = e.target.closest?.('#form-precios-qr'); if (fq) { pulsosPreciosQr(fq); fq.querySelector('.form-msg').textContent = ''; } });
document.addEventListener('input', e => { const fn =e.target.name === 'whatsapp' && e.target.closest?.('#form-notif'); if (fn) S.notifBorr.set(fn.dataset.email, leerFormNotif(fn)); });
document.addEventListener('submit', async e => {
  const f = e.target;
  if (!['form-maquina', 'form-acceso', 'form-cierre', 'form-renombrar', 'form-costos', 'form-ajustes', 'form-stock', 'form-notif', 'form-precios-qr', 'form-notas-maq', 'form-fw-orden', 'form-clave-orden', 'form-clave-cambio', 'form-pausa-qr'].includes(f.id)) return;
  e.preventDefault();
  const msg = f.querySelector('.form-msg'), fd = new FormData(f);
  if (f.id === 'form-clave-orden' || f.id === 'form-clave-cambio') {
    const btn = f.querySelector('button[type=submit]');
    try {
      btn.disabled = true; msg.textContent = 'Verificando…';
      if (f.id === 'form-clave-orden') await enviarOrdenConClave(f.dataset.maq, f.dataset.dato, fd.get('clave'));
      else await cambiarClaveFabricante(fd.get('actual'), fd.get('nueva'), fd.get('repetida'));
      $('#modal').close();
    } catch (er) { msg.textContent = er.code === 'permission-denied' ? 'Tu acceso no permite enviar esa orden.' : (er.message || String(er)); }
    finally { btn.disabled = false; }
    return;
  }
  if (f.id === 'form-pausa-qr') {
    const btn = f.querySelector('button[type=submit]');
    try {
      btn.disabled = true;
      await enviarPausaQr(f.dataset.id, f.dataset.activa === '1', String(fd.get('motivo') || '').trim().slice(0, 120));
      $('#modal').close();
    } catch (er) { msg.textContent = er.code === 'permission-denied' ? 'Tu acceso no permite pausar ni reanudar las ventas.' : (er.message || String(er)); }
    finally { btn.disabled = false; }
    return;
  }
  if (f.id === 'form-fw-orden') {
    try {
      if (!verFirmware()) throw new Error('Solo los administradores envían actualizaciones.');
      const paquete = fd.get('paquete');
      if (!paquete) throw new Error('Elegí un programa.');
      if (await crearOrdenFirmware(f.dataset.equipo, paquete)) $('#modal').close();
    } catch (er) { msg.textContent = er.code === 'permission-denied' ? 'El servidor no aceptó la orden: revisá que el programa sea compatible con esa pantalla.' : (er.message || String(er)); }
    return;
  }
  if (f.id === 'form-precios-qr') {
    try {
      const id = f.dataset.id, pq = S.maquinas[id]?.precios_qr || {}, vp = Number(f.dataset.vp), precios = leerPreciosQr(f);
      const v = C.validarPreciosQr(precios, vp);
      if (!v.ok) throw new Error(v.error);
      const lineas = C.PRODUCTOS_QR.filter(([k]) => precios[k] !== pq[k]).map(([k, t]) =>
        `${t}: ${pesosFmt.format(pq[k] || 0)} → ${pesosFmt.format(precios[k])} (${v.detalle[k].pulsos} pulsos${v.detalle[k].sobran ? ', sobran ' + pesosFmt.format(v.detalle[k].sobran) : ''})`);
      if (!lineas.length) throw new Error('No cambiaste ningún precio');
      if (Object.values(v.detalle).some(x => x.sobran) && !confirm('Hay precios que no son múltiplo del valor por pulso: la máquina entrega los pulsos enteros y lo que sobra se cobra igual. ¿Seguir?')) return;
      if (!confirm(`Cambiar los precios del QR de ${nombreMaq(id)}:\n\n${lineas.join('\n')}\n\nValen desde la próxima compra. ¿Enviar?`)) return;
      if (DEMO) { avisar('En la demo no se cambian precios.'); $('#modal').close(); return; }
      exigirNoSimple('precios');
      const { collection, addDoc } = fb.fs;
      await addDoc(collection(fb.db, 'vending_comandos_qr'), { maquina_id: id, accion: 'precios', precios, version_esperada: Number(f.dataset.version),
        quien: String(S.email || '').toLowerCase(), uid: S.uid, ms: ahora(), estado: 'pendiente' });
      auditar('precios_qr', { maquina_id: id, precios, antes: Object.fromEntries(C.PRODUCTOS_QR.map(([k]) => [k, pq[k] ?? null])) }).catch(() => {});
      avisar('Precios enviados. En unos 15 segundos el resultado aparece en «Últimos cambios de precios».');
      $('#modal').close();
    } catch (er) { msg.textContent = er.code === 'permission-denied' ? 'Tu acceso no permite cambiar los precios.' : (er.message || String(er)); }
    return;
  }
  if (f.id === 'form-ajustes') {
    try {
      const id = f.dataset.id, cf = S.maquinas[id]?.hielo?.config || {}, val = valoresAjustesMaq(S.maquinas[id]), cambios = {}, lineas = [];
      for (const [k, [tipo, etq, antes]] of Object.entries(val)) {
        const nuevo = normAjuste(tipo, fd.get(k), etq);
        if (nuevo == null || nuevo === antes) continue;
        cambios[k] = nuevo; lineas.push(`${etq}: ${antes ?? 'sin dato'} → ${nuevo}`);
      }
      if (!lineas.length) throw new Error('No cambiaste ningún valor');
      if (!confirm(`Cambiar en ${nombreMaq(id)}:\n\n${lineas.join('\n')}\n\nLa máquina lo toma en el momento. ¿Enviar?`)) return;
      await enviarComando(id, { accion: 'ajustes', cambios, base: cf.raw });
      $('#modal').close();
    } catch (er) { msg.textContent = er.code === 'permission-denied' ? 'Tu acceso no permite cambiar los ajustes.' : (er.message || String(er)); }
    return;
  }
  try {
    if (DEMO) throw new Error('En la demo no se guardan cambios');
    if (f.id === 'form-stock') {
      const stock = {};
      for (const [k, etq] of C.VARIABLES_STOCK) {
        const v = String(fd.get(k) ?? '').trim().replace(',', '.');
        if (v === '') { stock[k] = null; continue; }
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0) throw new Error('Revisá el valor de ' + etq.toLowerCase());
        stock[k] = n;
      }
      if (stock.capacidad_kg === 0) throw new Error('La capacidad del depósito no puede ser 0');
      stock.ciudad = String(fd.get('ciudad') ?? '').trim() || null;
      const ub = String(fd.get('ubicacion') ?? '').trim();
      if (ub === '') { stock.lat = null; stock.lon = null; }
      else {
        const m2 = ub.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)\s*$/);
        if (!m2 || Math.abs(+m2[1]) > 90 || Math.abs(+m2[2]) > 180) throw new Error('Revisá la ubicación: latitud, longitud (ej.: -32.95, -60.66)');
        stock.lat = +m2[1]; stock.lon = +m2[2];
      }
      const bolsas_aviso = {};
      for (const k of ['umbral_bolsas', 'umbral_horas']) {
        const v = String(fd.get(k) ?? '').trim();
        if (v === '') { bolsas_aviso[k] = null; continue; }
        if (!/^\d{1,5}$/.test(v)) throw new Error('El aviso de bolsas va en números enteros');
        bolsas_aviso[k] = Number(v);
      }
      const cadaTxt = String(fd.get('agua_cada_kg') ?? '').trim(), ultTxt = String(fd.get('agua_ultimo') ?? '').trim();
      if (cadaTxt !== '' && !/^\d{1,7}$/.test(cadaTxt)) throw new Error('El cambio de filtro va en kg enteros');
      const ultimo_ms = ultTxt ? C.inicioFecha(...ultTxt.split('-').map(Number)) : null;
      if (ultimo_ms != null && ultimo_ms > ahora()) throw new Error('El último cambio de filtro no puede ser futuro');
      const mantenimiento_agua = { cada_kg: cadaTxt === '' ? null : Number(cadaTxt), ultimo_ms };
      await guardarMaquina(f.dataset.id, { stock, bolsas_aviso, mantenimiento_agua });
    } else if (f.id === 'form-costos') {
      const id = f.dataset.id, ant = S.maquinas[id]?.costos || {};
      const num = k => { const v = String(fd.get(k) ?? '').trim().replace(',', '.'); if (v === '') return null; const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new Error('Revisá el valor de ' + k.replace(/_/g, ' ')); return n; };
      const borrar = new Set(fd.getAll('borrar').map(Number));
      const apagada = new Set(fd.getAll('apagada').map(Number));
      const lecturas = (ant.lecturas || []).filter(l => !borrar.has(l.ms)).map(l => ({ ...l, cortes_apagada: apagada.has(l.ms) }));
      const ms = deLocal(fd.get('l_ms')), kwh = num('l_kwh');
      if (kwh != null || fd.get('l_ms')) {
        if (ms == null || kwh == null) throw new Error('Para agregar una lectura cargá la fecha, la hora y los kWh del medidor');
        if (ms > ahora() + 5 * 60000) throw new Error('La lectura no puede ser futura');
        if (lecturas.some(l => l.ms === ms)) throw new Error('Ya hay una lectura con esa fecha y hora');
        lecturas.push({ ms, kwh, nota: String(fd.get('l_nota') || '').trim().slice(0, 120), quien: S.email, cargado_ms: ahora(), cortes_apagada: fd.get('l_apagada') === '1' });
      }
      lecturas.sort((a, b) => a.ms - b.ms);
      await guardarMaquina(id, { costos: { precio_kwh: num('precio_kwh'), costo_bolsa: num('costo_bolsa'), kw_marcha: num('kw_marcha'), kw_standby: num('kw_standby'), lecturas } });
    } else if (f.id === 'form-notif') {
      const email = f.dataset.email, x = leerFormNotif(f), w = C.normalizarWhatsapp(x.whatsapp);
      if (!w.ok) throw new Error(w.error);
      const suyas = new Set(maquinasDeUsuario(email));
      const reglas = Object.fromEntries(Object.entries(x.reglas).filter(([id]) => suyas.has(id)));
      const conWhatsapp = Object.values(reglas).some(r => Object.values(r).some(c => c.whatsapp));
      if (conWhatsapp && !w.numero) throw new Error('Marcaste avisos por WhatsApp: cargá el número.');
      await guardarNotif(email, { whatsapp: w.numero, reglas });
      S.notifBorr.delete(email);
      avisar('Notificaciones guardadas'); render();
      return;
    } else if (f.id === 'form-notas-maq') {
      if (S.rol !== 'admin') throw new Error('Solo los administradores cargan notas');
      const id = f.dataset.id, contactos = [];
      for (let i = 0; f.elements['c' + i + '_nombre']; i++) {
        const c = {}; for (const k of ['nombre', 'rol', 'telefono', 'email']) c[k] = String(fd.get('c' + i + '_' + k) || '').trim();
        if (c.nombre || c.telefono || c.email) contactos.push(c);
      }
      if (contactos.length > 20) throw new Error('Hasta 20 contactos por máquina');
      const { doc, setDoc } = fb.fs;
      const conexion = { chip: String(fd.get('chip') || '').trim().slice(0, 40), wifi: String(fd.get('wifi') || '').trim().slice(0, 64), wifi_clave: String(fd.get('wifi_clave') || '').slice(0, 64) };
      const cobro_mp = { ruta: Object.hasOwn(ESTADO_RUTA, String(fd.get('mp_ruta') || '')) ? String(fd.get('mp_ruta')) : '', nota: String(fd.get('mp_nota') || '').trim().slice(0, 1000) };
      for (const [k] of CAMPOS_COBRO_MP) cobro_mp[k] = String(fd.get('mp_' + k) || '').trim().slice(0, 80);
      await setDoc(doc(fb.db, 'vending_maquinas_notas', id), { notas: String(fd.get('notas') || '').trim().slice(0, 4000), contactos, conexion, cobro_mp, editado_por: S.email, editado_ms: ahora() });
      // el texto, el chip y la clave no van a la auditoría: solo si están cargados
      await auditar('notas_maquina_editadas', { id, contactos: contactos.length, chip: !!conexion.chip, wifi: !!conexion.wifi, wifi_clave: !!conexion.wifi_clave });
    } else if (f.id === 'form-renombrar') {
      const nombre = String(fd.get('nombre') || '').trim();
      if (!nombre) throw new Error('Poné un nombre');
      await guardarMaquina(f.dataset.id, { nombre, sede: String(fd.get('sede') || '').trim(), cliente: String(fd.get('cliente') || '').trim() });
    } else if (f.id === 'form-maquina') {
      const id = f.dataset.id || String(fd.get('id')).trim();
      const num = k => fd.get(k) === '' ? null : Number(fd.get(k));
      // MCN de la placa PukuiCloud (02/12/2026): el servidor de hielo la toma sola y trae sus datos a esta máquina
      let extraMcn = {};
      if (fd.has('mcn')) {
        const ant = S.maquinas[id] || {}, mcn = String(fd.get('mcn') || '').replace(/\s+/g, '').toUpperCase();
        if (mcn && !/^[A-Z0-9]{8,40}$/.test(mcn)) throw new Error('Revisá el MCN: son letras y números, sin espacios ni guiones (ej. ABF7F4CAC80596A2)');
        if (mcn !== (ant.mcn || '')) {
          const otra = Object.values(S.maquinas).find(x => x.id !== id && !x.id.startsWith('HIELO-') && x.mcn === mcn);
          if (mcn && otra) throw new Error('Ese MCN ya está cargado en ' + (otra.nombre || otra.id) + '. Sacalo de esa máquina primero.');
          const propia = mcn && S.maquinas['HIELO-' + mcn];
          const nom = fd.get('nombre') || id;
          const aviso = !mcn ? `Sacar el MCN ${ant.mcn} de ${nom}: el servidor deja de traer los datos de esa placa a esta máquina (lo ya traído queda). ¿Seguir?`
            : propia ? `El MCN ${mcn} hoy es la máquina «${propia.nombre || propia.id}». Desde ahora sus ventas, eventos y estado nuevos van a ${nom}, y «${propia.nombre || propia.id}» deja de mostrarse (lo que ya tenía queda guardado). ¿Seguir?`
            : `Cargar el MCN ${mcn} en ${nom}: el servidor empieza a traer las ventas, los eventos y el estado de esa placa a esta máquina. ¿Seguir?`;
          if (!confirm(aviso)) return;
          extraMcn = mcn ? { mcn, tipo: 'hielo', mcn_desde_ms: ahora() } : { mcn: null, tipo: null, mcn_desde_ms: null };
        }
      }
      const instalada_ms = fd.get('instalada') ? C.diaDesdeTxt(fd.get('instalada')) : null;
      let cotizacion = {};
      if (instalada_ms != null) {
        msg.textContent = 'Leyendo el dólar oficial del día de instalación…';
        const cot = await C.dolarOficial(instalada_ms);
        msg.textContent = '';
        if (cot.ok) cotizacion = { tipo_cambio: cot.tipo_cambio, tipo_cambio_fecha: cot.tipo_cambio_fecha, tipo_cambio_fuente: cot.tipo_cambio_fuente };
        else {
          const box = f.querySelector('#tipo-cambio-manual'), err = f.querySelector('#tipo-cambio-error');
          const aviso = cot.error || 'No se pudo leer el dólar oficial';
          if (box) box.hidden = false;
          if (err) { err.hidden = false; err.textContent = aviso; }
          const n = Number(fd.get('tipo_cambio'));
          if (!(n >= 100)) throw new Error(aviso + ' Podés cargar el tipo de cambio a mano.');
          cotizacion = { tipo_cambio: n, tipo_cambio_fecha: C.claveDia(instalada_ms), tipo_cambio_fuente: C.TIPO_CAMBIO_MANUAL };
        }
      }
      await guardarMaquina(id, { ...extraMcn, nombre: fd.get('nombre'), modelo: fd.get('modelo'), programa: fd.get('programa'), version: fd.get('version'), version_fecha: fd.get('version_fecha'),
        valor_pulso: num('valor_pulso'), cliente: fd.get('cliente'), sede: fd.get('sede'), direccion: fd.get('direccion'), ciudad: fd.get('ciudad'),
        lat: num('lat'), lon: num('lon'), precio_usd: num('precio_usd'), ...cotizacion,
        instalada_ms, ocultar_precio: fd.get('ocultar_precio') === 'on' });
    } else if (f.id === 'form-acceso') {
      const email = String(fd.get('email')).trim().toLowerCase();
      const maquinas = fd.getAll('maq');
      if (!maquinas.length) throw new Error('Elegí al menos una máquina');
      await guardarAcceso(email, { nombre: fd.get('nombre') || '', maquinas, rol: fd.get('rol'), vista: V.vistaDe({ vista: fd.get('vista') }), ver_dinero: fd.get('ver_dinero') === 'on', permitir_link: fd.get('permitir_link') === 'on' });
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
    ['Máquina', S.elegida ? nombreMaq(S.elegida) : 'Todas' + (S.f.sede ? ' · sede ' + S.f.sede : '')], ['Producto', S.f.producto || 'Todos'],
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
      nomProd(v), v.tipo_venta === 'bolsa' ? 'En bolsa' : v.tipo_venta === 'granel' ? 'A granel' : '', v.precio, v.monto, v.devuelto || 0, v.kg ?? 'Sin dato', v.bolsas ?? 'Sin dato', C.MEDIOS[v.medio] || 'Sin dato',
      C.ESTADO_PAGO[v.estado_pago] || v.estado_pago, C.ESTADO_ENTREGA[v.estado_entrega] || v.estado_entrega, C.ENTREGA_FISICA[v.entrega_fisica] || 'Sin medición', v.comision ?? 'Sin dato', v.neto ?? 'Sin dato', v.prueba ? 'Sí' : 'No', (v.sin_dato || []).join(' ')])];
  const devs = [['Fecha devolución', 'Máquina', 'Venta', 'Monto', 'Tipo'], ...ci.devoluciones.map(d => [C.fechaHoraTxt(d.ms), nombreMaq(d.maquina_id), d.venta_id, d.monto, d.total ? 'Total' : 'Parcial'])];
  const efe = [['Fecha del cierre', 'Máquina', 'Desde', 'Billetes', 'Monedas', 'Total del cierre', 'Parte en el período', 'Cargó'],
    ...ci.efectivo.cierres.map(({ cierre: c, enPeriodo }) => [C.fechaHoraTxt(c.ms), nombreMaq(c.maquina_id), C.fechaHoraTxt(c.desde_ms), c.billetes, c.monedas, (c.billetes || 0) + (c.monedas || 0), enPeriodo, c.quien || ''])];
  return { Resumen: resumen, 'Cierre por día': dias, Ventas: det, Devoluciones: devs, Efectivo: efe };
}
function descargar(nombre, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
async function exportar(tipo) {
  if (esSimple()) return avisar('Esta vista no incluye la exportación.');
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
function errComando(er) { avisar(er.code === 'permission-denied' ? 'Tu acceso no permite enviar esa orden.' : 'No se pudo enviar: ' + (er.message || er)); }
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
  if (b.dataset.notifCol) {   // marca o desmarca toda la columna de un canal en una máquina
    const [id, c] = b.dataset.notifCol.split('|'), f = b.closest('#form-notif');
    const cajas = [...f.querySelectorAll('input[name=n]')].filter(x => x.value.startsWith(id + '|') && x.value.endsWith('|' + c));
    const marcar = cajas.some(x => !x.checked); cajas.forEach(x => { x.checked = marcar; });
    S.notifBorr.set(f.dataset.email, leerFormNotif(f)); render(); return;
  }
  if (b.dataset.app) return accionApp(b.dataset.app);
  if (b.dataset.irAccesos !== undefined) { S.elegida = ''; S.tab = 'accesos'; render(); return; }
  if (b.dataset.tab) { S.tab = b.dataset.tab; render(); window.scrollTo({ top: 0 }); return; }
  if (b.dataset.p) { S.periodo = b.dataset.p; if (S.periodo === 'custom' && !S.desdeTxt) { S.desdeTxt = S.hastaTxt = C.claveDia(ahora()); $('#c-desde').value = S.desdeTxt; $('#c-hasta').value = S.hastaTxt; } suscribirPeriodo(); render(); return; }
  if (b.dataset.serie) { S.serieVal = b.dataset.serie; render(); return; }
  if (b.dataset.tipoFalla !== undefined) { S.tipoFalla = b.dataset.tipoFalla; render(); return; }
  if (b.dataset.calorVista) { S.calorVista = b.dataset.calorVista; localStorage.setItem('panelVendingCalor', S.calorVista); render(); return; }
  if (b.dataset.tempStock !== undefined) {
    S.verTempStock = !S.verTempStock;
    localStorage.setItem('panelVendingTempStock', S.verTempStock ? '1' : '0');
    render(); return;
  }
  if (b.dataset.exportar) return exportar(b.dataset.exportar);
  if (b.dataset.exportarFacturas) return exportarFacturas(b.dataset.exportarFacturas);
  if (b.dataset.reenviarMail) return reenviarMail(b.dataset.reenviarMail);
  if (b.dataset.nuevoCierre !== undefined) return formCierre();
  if (b.dataset.renombrar) return formRenombrar(b.dataset.renombrar);
  if (b.dataset.editarMaquina !== undefined) return formMaquina(b.dataset.editarMaquina);
  if (b.dataset.costos) return formCostos(b.dataset.costos);
  if (b.dataset.ajustes) return formAjustes(b.dataset.ajustes);
  if (b.dataset.preciosQr) return formPreciosQr(b.dataset.preciosQr);
  if (b.dataset.pausaQr) return formPausaQr(b.dataset.pausaQr, b.dataset.activa === '1');
  if (b.dataset.set) return accionSet(b.dataset.set);
  if (b.dataset.stock) return formStock(b.dataset.stock);
  if (b.dataset.notasMaq) return formNotasMaq(b.dataset.notasMaq);
  if (b.dataset.fwEnviar) return verFirmware() && formOrdenFirmware(b.dataset.fwEnviar);
  if (b.dataset.fwCancelar) return verFirmware() && cancelarOrdenFirmware(b.dataset.fwCancelar);
  if (b.dataset.fwAlta) return verFirmware() && pedirAltaFirmware(b.dataset.fwAlta, 'alta');
  if (b.dataset.fwRetirar) return verFirmware() && pedirAltaFirmware(b.dataset.fwRetirar, 'retirar');
  if (b.dataset.simRecargar !== undefined) return abrirSimulador(true);
  if (b.dataset.simVentana !== undefined) return simuladorEnVentana();
  if (b.dataset.editarAcceso !== undefined) return formAcceso(b.dataset.editarAcceso);
  if (b.dataset.quitarAcceso) { if (confirm('¿Quitar el acceso de ' + b.dataset.quitarAcceso + '? Deja de ver el panel.')) borrarAcceso(b.dataset.quitarAcceso).then(() => { $('#modal').close(); avisar('Acceso quitado'); }).catch(er => avisar(er.message)); return; }
  if (b.dataset.actualizar) return enviarComando(b.dataset.actualizar, { accion: 'actualizar' }).catch(errComando);
  if (b.dataset.comando) {
    const c = CONTROLES_HIELO.find(x => x.dato === b.dataset.comando);
    if (c?.clave) return pedirClaveOrden(b.dataset.maq, c);
    if (!c || !confirm(`${c.txt}: ${nombreMaq(b.dataset.maq)}.${c.pregunta ? '\nLa máquina lo hace en el momento, aunque haya alguien comprando.' : ''}\n¿Enviar la orden?`)) return;
    return enviarComando(b.dataset.maq, { accion: 'control', dato: c.dato }).catch(errComando);
  }
  if (b.dataset.remoto) {
    const id = b.dataset.remoto;
    const canal = Math.round(Number(document.getElementById('canal-' + id)?.value));
    if (!(canal >= 1)) return avisar('Elegí un canal en uso.');
    const nombre = nombreCanal(S.maquinas[id], canal);
    if (!confirm(`¿Entregar ${nombre} sin cobro?`)) return;
    return enviarComando(id, { accion: 'remoto', canal }).catch(errComando);
  }
  if (b.dataset.venta) return detalleVenta(b.dataset.venta);
  if (b.dataset.det) { const d = S.detalles.get(b.dataset.det); if (d) detalleLista(d.titulo, d.lista); }
}
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset?.venta) detalleVenta(e.target.dataset.venta); });
document.addEventListener('change', e => {
  if (e.target.matches('[data-ver-clave]')) { const c = e.target.form?.elements.wifi_clave; if (c) c.type = e.target.checked ? 'text' : 'password'; return; }
  const id = e.target.id;
  if (id.startsWith('f-')) { S.f[id.slice(2)] = e.target.value; render(); }
  if (id === 'filtro-lista') { S.filtroLista = e.target.value; render(); }
  if (id === 'facturas-prueba' && S.rol === 'admin') { S.facturasPrueba = e.target.checked; suscribirFacturas(); render(); }
  if (id === 'c-desde' || id === 'c-hasta') { S.desdeTxt = $('#c-desde').value; S.hastaTxt = $('#c-hasta').value || S.desdeTxt; suscribirPeriodo(); render(); }
});
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').close(); });
$('#btn-quiero').href = 'https://wa.me/' + WHATSAPP_BOT + '?text=' + encodeURIComponent('Hola, vi el panel de ventas de la máquina vending de hielo y quiero información de la máquina autoexpendedora');
