// Página de la factura de una compra por QR: vending.polair.com.ar/factura/?o=ORDEN (con &prueba=1 en homologación).
// La factura la emite el servicio polair-facturas (Hetzner) a los pocos segundos del pago; acá solo se lee y, si el cliente quiere,
// se deja el pedido de mandarla por mail. Sin login: la factura se lee por su número de orden (no se pueden listar).
import { firebaseConfig } from '../firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getFirestore, doc, getDoc, collection, addDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-lite.js';

const $ = s => document.querySelector(s);
const q = new URLSearchParams(location.search);
const orden = (q.get('o') || '').trim();
const PRUEBA = q.get('prueba') === '1';
const COL = PRUEBA ? 'vending_facturas_prueba' : 'vending_facturas';
const COL_PEDIDOS = PRUEBA ? 'vending_facturas_pedidos_prueba' : 'vending_facturas_pedidos';
const COL_CUIT = PRUEBA ? 'vending_facturas_cuit_prueba' : 'vending_facturas_cuit';
const DIA = 86400000, DIAS_CUIT = 7;
const db = getFirestore(initializeApp(firebaseConfig));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pesos = n => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 }).format(n);
const fecha = f => f ? f.slice(6, 8) + '/' + f.slice(4, 6) + '/' + f.slice(0, 4) : '';
const estado = html => { $('#estado').hidden = false; $('#estado').innerHTML = html; };
const esperando = t => estado(`<div class="espera"><div class="rueda"></div><div>${t}</div></div>`);
if (PRUEBA) $('#banda-prueba').hidden = false;
const MAIL_RE = /^[^@\s<>"']+@[^@\s<>"']+\.[a-z]{2,}$/i;
// Visitas (1.3.0): cada apertura de la página y cada clic en «Quiero más información» queda en vending_facturas_visitas
// (solo crear; lo lee el admin en la solapa Facturas). No cuenta la demo, las de prueba ni el «Ver» del panel (&p=1).
// Una visita por orden y por pestaña: recargar no suma.
const CUENTA = !PRUEBA && q.get('demo') !== '1' && q.get('p') !== '1' && /^[A-Za-z0-9_-]{10,64}$/.test(orden);
function registrar(evento) {
  if (!CUENTA) return Promise.resolve();
  return addDoc(collection(db, 'vending_facturas_visitas'), { orden, evento, ms: Date.now() }).catch(() => {});
}
try { const k = 'visita-factura-' + orden; if (CUENTA && !sessionStorage.getItem(k)) { sessionStorage.setItem(k, '1'); registrar('visita'); } } catch { registrar('visita'); }
// El clic se guarda antes de salir (como mucho 1 s de espera, para no trabar al cliente).
$('#btn-info').addEventListener('click', e => {
  if (!CUENTA || e.ctrlKey || e.metaKey || e.shiftKey || e.button) { registrar('info'); return; }
  e.preventDefault();
  const ir = () => { location.href = $('#btn-info').href; };
  Promise.race([registrar('info'), new Promise(r => setTimeout(r, 1000))]).then(ir, ir);
});
// Mail escrito mientras se generaba la factura: se pide solo apenas la factura está emitida (la regla exige que exista).
let mailPendiente = '';

const cuitTxt = c => { const s = String(c); return s.length === 11 ? s.slice(0, 2) + '-' + s.slice(2, 10) + '-' + s.slice(10) : s; };
function cuitValido(c) {
  const s = String(c || '').replace(/\D/g, '');
  if (!/^(20|23|24|25|26|27|30|33|34)\d{9}$/.test(s)) return false;
  let dv = 11 - [5, 4, 3, 2, 7, 6, 5, 4, 3, 2].reduce((t, p, i) => t + p * Number(s[i]), 0) % 11;
  if (dv === 11) dv = 0;
  return dv !== 10 && dv === Number(s[10]);
}
function clienteHtml(f) {
  const r = f.receptor || {};
  if (!r.doc_label) return '<div class="fila"><span>Cliente</span><span>Consumidor Final</span></div>';
  return `<div class="fila"><span>Cliente</span><span style="text-align:right"><b>${esc(r.nombre || 'Consumidor Final')}</b><br>${esc(r.doc_label)} ${esc(cuitTxt(r.doc_nro))} · ${esc(r.condicion_iva)}${r.domicilio ? '<br>' + esc(r.domicilio) : ''}</span></div>`;
}
// La primera factura (al documento que informó Mercado Pago o a consumidor final) se puede rehacer a otro CUIT una vez, dentro de los 7 días.
let original = null;
function puedeCuit(f) {
  return f === original && f.estado === 'emitida' && (f.tipo ?? 11) === 11 && !f.reemplazo
    && Date.now() - (f.venta_ms || f.emitida_ms || 0) <= DIAS_CUIT * DIA && (f.cuit_intentos || 0) < 3;
}

function mostrar(f) {
  $('#estado').hidden = true;
  const it = (f.items || [])[0] || {};
  $('#factura').innerHTML = `
    <div class="fac-cab">
      <div class="emisor"><b>${esc(f.emisor.razon_social)}</b>${esc(f.emisor.domicilio)}<br>${esc(f.emisor.condicion_iva)}</div>
      <div class="letra"><b>C</b><small>COD. 011</small></div>
      <div class="comp"><b>${esc(f.titulo || 'Factura')} ${esc(f.numero)}</b>Fecha: ${esc(fecha(f.fecha))}<br>CUIT: ${esc(f.emisor.cuit)}<br>IIBB: ${esc(f.emisor.iibb || f.emisor.cuit)}<br>Inicio act.: ${esc(f.emisor.inicio_actividades || '-')}</div>
    </div>
    ${clienteHtml(f)}
    <div class="fila"><span>${esc(it.descripcion)} × ${esc(it.cantidad)}</span><span>${pesos(it.subtotal)}</span></div>
    <div class="fila"><span>Forma de pago</span><span>${esc(f.medio_pago)}</span></div>
    <div class="total"><span>Total</span><span>${pesos(f.total)}</span></div>
    <div class="pie"><div class="qr">${f.qr_svg || ''}</div>
      <div><b>Comprobante autorizado por ARCA</b><br>CAE: ${esc(f.cae)}<br>Vencimiento del CAE: ${esc(fecha(f.cae_vto))}${f.lugar ? '<br>' + esc(f.lugar) : ''}</div></div>`;
  $('#factura').hidden = false; $('#acciones').hidden = false;
  $('#cuit').hidden = !puedeCuit(f);
  $('#btn-abrir-cuit').textContent = f.receptor && f.receptor.doc_label ? '¿La necesitás a otro CUIT?' : '¿Necesitás la factura a tu CUIT?';
  document.title = (f.titulo || 'Factura') + ' C ' + f.numero;
}

async function buscar() {
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(orden)) return estado('<b>No encontramos la compra.</b><p class="muted">Volvé a escanear el código de la pantalla de la máquina.</p>');
  const inicio = Date.now();
  for (;;) {
    let d;
    try { d = await getDoc(doc(db, COL, orden)); }
    catch (e) {
      if (e.code === 'permission-denied') return estado('<b>No pudimos abrir la factura.</b><p class="muted">Volvé a escanear el código en unos minutos.</p>');
      esperando('Sin conexión. Reintentando…'); await new Promise(r => setTimeout(r, 4000)); continue;
    }
    const f = d.exists() ? d.data() : null;
    if (f?.estado === 'anulada' && f.reemplazo) return mostrarReemplazo(f);
    if (f?.estado === 'emitida') { original = f; mostrar(f); return mandarPendiente(); }
    if (f?.estado === 'error') { finEspera(); return estado('<b>No pudimos generar la factura automáticamente.</b><p class="muted">Ya quedó registrado y la revisamos. Si la necesitás, volvé a escanear el código más tarde.</p>'); }
    if (Date.now() - inicio > (mailPendiente ? 15 : 3) * 60000) { finEspera(); return estado('<b>La factura todavía no está lista.</b><p class="muted">Suele tardar unos segundos después del pago. Volvé a escanear el código en unos minutos.</p>'); }
    esperando('Estamos generando tu factura. Tarda unos segundos…');
    $('#mail-espera').hidden = false;
    await new Promise(r => setTimeout(r, 3000));
  }
}

// Si se rehízo a un CUIT, la original quedó anulada: se muestra la nueva.
async function mostrarReemplazo(f) {
  original = null;
  try {
    const d = await getDoc(doc(db, COL, f.reemplazo));
    if (d.exists() && d.data().estado === 'emitida') {
      mostrar(d.data()); mandarPendiente();
      $('#msg-cuit').className = 'ok'; $('#msg-cuit').textContent = '';
      $('#nota-reemplazo')?.remove();
      $('#factura').insertAdjacentHTML('afterbegin', `<p id="nota-reemplazo" class="muted no-imprimir" style="margin:0 0 10px">Esta factura reemplaza a la de consumidor final ${esc(f.numero)}, anulada con una nota de crédito.</p>`);
      return;
    }
  } catch {}
  estado('<b>Tu factura a CUIT se está terminando de generar.</b><p class="muted">Volvé a escanear el código en unos minutos.</p>');
}

$('#btn-abrir-cuit').addEventListener('click', () => { $('#cuit-form-caja').hidden = !$('#cuit-form-caja').hidden; if (!$('#cuit-form-caja').hidden) $('#c-cuit').focus(); });
$('#form-cuit').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('#msg-cuit'), btn = $('#btn-cuit');
  const cuit = $('#c-cuit').value.replace(/\D/g, ''), nombre = $('#c-nombre').value.trim().replace(/\s+/g, ' '), condicion = $('#c-cond').value;
  const email = $('#c-mail').value.trim().toLowerCase();
  const mal = t => { msg.className = 'mal'; msg.textContent = t; };
  if (!cuitValido(cuit)) return mal('Revisá el CUIT: tiene que tener 11 números y el último no coincide.');
  if (nombre.length < 2) return mal('Escribí tu nombre o razón social.');
  if (!condicion) return mal('Elegí tu condición frente al IVA.');
  if (email && !/^[^@\s<>"']+@[^@\s<>"']+\.[a-z]{2,}$/i.test(email)) return mal('Revisá el mail: parece que está mal escrito.');
  btn.disabled = true; msg.className = ''; msg.textContent = 'Enviando…';
  if (DEMO) { msg.className = 'ok'; msg.textContent = `Muestra: acá se pediría la factura a CUIT ${cuitTxt(cuit)}.`; return; }
  const enviado = Date.now();
  try {
    await addDoc(collection(db, COL_CUIT), { orden, cuit, nombre, condicion, ...(email ? { email } : {}), ms: enviado, estado: 'pendiente' });
  } catch {
    btn.disabled = false;
    return mal('No se pudo pedir. Puede que esta factura ya no se pueda cambiar, o que la hora de tu celular esté mal.');
  }
  $('#cuit-form-caja').hidden = true;
  msg.className = ''; msg.innerHTML = '<span class="espera"><span class="rueda"></span><span>Generando tu factura a CUIT. Tarda unos segundos…</span></span>';
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 3000));
    let f; try { const d = await getDoc(doc(db, COL, orden)); f = d.exists() ? d.data() : null; } catch { continue; }
    if (f?.reemplazo) return mostrarReemplazo(f);
    if (f?.cuit_rechazo && (f.cuit_rechazo_ms || 0) >= enviado - 60000) {
      original = f; btn.disabled = false; $('#cuit-form-caja').hidden = !puedeCuit(f);
      return mal(f.cuit_rechazo + (puedeCuit(f) ? '' : ' Te queda la factura de consumidor final de arriba.'));
    }
  }
  msg.className = ''; msg.textContent = 'Está tardando más de lo normal. Volvé a escanear el código en unos minutos: si salió, vas a ver la factura nueva.';
});

// ?demo=1: factura de muestra para ver cómo queda la página (no lee ni escribe nada)
const DEMO = q.get('demo') === '1' && {
  estado: 'emitida', numero: '00002-00000016', fecha: '20261215', cae: '76123456789012', cae_vto: '20261225', total: 5000, medio_pago: 'Mercado Pago (QR)',
  lugar: 'ICE-450-07 · Shell El Paso', items: [{ descripcion: 'Hielo 4 kg en bolsa', cantidad: 1, subtotal: 5000 }],
  emisor: { razon_social: 'NOMBRE Y APELLIDO', domicilio: 'Domicilio fiscal, Ciudad', condicion_iva: 'Responsable Monotributo', cuit: '20000000000', inicio_actividades: '01/01/2020' },
  qr_svg: '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#eee"/><text x="5" y="5.6" font-size="1.6" text-anchor="middle" fill="#888">QR ARCA</text></svg>',
};

$('#btn-imprimir').addEventListener('click', () => window.print());
$('#form-mail').addEventListener('submit', e => {
  e.preventDefault();
  const email = $('#mail').value.trim().toLowerCase(), msg = $('#msg-mail');
  if (!MAIL_RE.test(email)) { msg.className = 'mal'; msg.textContent = 'Revisá el mail: parece que está mal escrito.'; return; }
  pedirMail(email);
});
// Mientras se genera: se guarda el mail y se pide cuando la factura aparece.
$('#form-mail-espera').addEventListener('submit', e => {
  e.preventDefault();
  const email = $('#mail-espera-in').value.trim().toLowerCase(), msg = $('#msg-mail-espera');
  if (!MAIL_RE.test(email)) { msg.className = 'mal'; msg.textContent = 'Revisá el mail: parece que está mal escrito.'; return; }
  mailPendiente = email;
  $('#form-mail-espera').hidden = true;
  msg.className = 'ok'; msg.textContent = 'Listo. Apenas esté la factura te la mandamos a ' + email + '. Dejá esta pantalla abierta unos segundos.';
});
function finEspera() {
  $('#mail-espera').hidden = true;
  if (mailPendiente) { $('#msg-mail-espera').textContent = ''; mailPendiente = ''; }
}
function mandarPendiente() {
  $('#mail-espera').hidden = true;
  if (!mailPendiente) return;
  const email = mailPendiente; mailPendiente = '';
  $('#mail').value = email;
  pedirMail(email);
}
async function pedirMail(email) {
  const msg = $('#msg-mail'), btn = $('#btn-mail');
  btn.disabled = true; msg.className = ''; msg.textContent = 'Enviando…';
  if (DEMO) { msg.className = 'ok'; msg.textContent = 'Muestra: acá se pediría el mail a ' + email + '.'; return; }
  try {
    await addDoc(collection(db, COL_PEDIDOS), { orden, email, ms: Date.now(), estado: 'pendiente' });
    msg.className = 'ok'; msg.textContent = 'Listo. En unos minutos te llega a ' + email + '. Si no la ves, revisá en spam.';
  } catch {
    msg.className = 'mal'; msg.textContent = 'No se pudo pedir el mail. Revisá la hora de tu celular o probá de nuevo en un rato.';
    btn.disabled = false;
  }
}
if (DEMO) {
  $('#banda-prueba').hidden = false; $('#banda-prueba').textContent = 'Factura de muestra: datos inventados.';
  // ?demo=1&cuit=1: cómo queda la factura ya hecha a un CUIT
  if (q.get('cuit') === '1') { DEMO.receptor = { cuit: '30712345671', doc_label: 'CUIT', doc_nro: '30712345671', nombre: 'HIELERÍA DE MUESTRA SA', condicion_iva: 'IVA Responsable Inscripto', domicilio: 'San Martín 100, Rosario, Santa Fe' }; DEMO.numero = '00002-00000017'; }
  DEMO.venta_ms = Date.now() - 60000; original = DEMO;
  if (q.get('espera') === '1') {
    esperando('Estamos generando tu factura. Tarda unos segundos…'); $('#mail-espera').hidden = false;
    setTimeout(() => { mostrar(DEMO); mandarPendiente(); }, 8000);
  } else mostrar(DEMO);
} else buscar();
