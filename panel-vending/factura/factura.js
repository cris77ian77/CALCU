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
const db = getFirestore(initializeApp(firebaseConfig));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pesos = n => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 }).format(n);
const fecha = f => f ? f.slice(6, 8) + '/' + f.slice(4, 6) + '/' + f.slice(0, 4) : '';
const estado = html => { $('#estado').hidden = false; $('#estado').innerHTML = html; };
const esperando = t => estado(`<div class="espera"><div class="rueda"></div><div>${t}</div></div>`);
if (PRUEBA) $('#banda-prueba').hidden = false;

function mostrar(f) {
  $('#estado').hidden = true;
  const it = (f.items || [])[0] || {};
  $('#factura').innerHTML = `
    <div class="fac-cab">
      <div class="emisor"><b>${esc(f.emisor.razon_social)}</b>${esc(f.emisor.domicilio)}<br>${esc(f.emisor.condicion_iva)}</div>
      <div class="letra"><b>C</b><small>COD. 011</small></div>
      <div class="comp"><b>Factura ${esc(f.numero)}</b>Fecha: ${esc(fecha(f.fecha))}<br>CUIT: ${esc(f.emisor.cuit)}<br>IIBB: ${esc(f.emisor.iibb || f.emisor.cuit)}<br>Inicio act.: ${esc(f.emisor.inicio_actividades || '-')}</div>
    </div>
    <div class="fila"><span>Cliente</span><span>Consumidor Final</span></div>
    <div class="fila"><span>${esc(it.descripcion)} × ${esc(it.cantidad)}</span><span>${pesos(it.subtotal)}</span></div>
    <div class="fila"><span>Forma de pago</span><span>${esc(f.medio_pago)}</span></div>
    <div class="total"><span>Total</span><span>${pesos(f.total)}</span></div>
    <div class="pie"><div class="qr">${f.qr_svg || ''}</div>
      <div><b>Comprobante autorizado por ARCA</b><br>CAE: ${esc(f.cae)}<br>Vencimiento del CAE: ${esc(fecha(f.cae_vto))}${f.lugar ? '<br>' + esc(f.lugar) : ''}</div></div>`;
  $('#factura').hidden = false; $('#acciones').hidden = false;
  document.title = 'Factura C ' + f.numero;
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
    if (f?.estado === 'emitida') return mostrar(f);
    if (f?.estado === 'error') return estado('<b>No pudimos generar la factura automáticamente.</b><p class="muted">Ya quedó registrado y la revisamos. Si la necesitás, volvé a escanear el código más tarde.</p>');
    if (Date.now() - inicio > 3 * 60000) return estado('<b>La factura todavía no está lista.</b><p class="muted">Suele tardar unos segundos después del pago. Volvé a escanear el código en unos minutos.</p>');
    esperando('Estamos generando tu factura. Tarda unos segundos…');
    await new Promise(r => setTimeout(r, 3000));
  }
}

// ?demo=1: factura de muestra para ver cómo queda la página (no lee ni escribe nada)
const DEMO = q.get('demo') === '1' && {
  estado: 'emitida', numero: '00002-00000016', fecha: '20261215', cae: '76123456789012', cae_vto: '20261225', total: 5000, medio_pago: 'Mercado Pago (QR)',
  lugar: 'ICE-450-07 · Shell El Paso', items: [{ descripcion: 'Hielo 4 kg en bolsa', cantidad: 1, subtotal: 5000 }],
  emisor: { razon_social: 'NOMBRE Y APELLIDO', domicilio: 'Domicilio fiscal, Ciudad', condicion_iva: 'Responsable Monotributo', cuit: '20000000000', inicio_actividades: '01/01/2020' },
  qr_svg: '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#eee"/><text x="5" y="5.6" font-size="1.6" text-anchor="middle" fill="#888">QR ARCA</text></svg>',
};

$('#btn-imprimir').addEventListener('click', () => window.print());
$('#form-mail').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('#mail').value.trim().toLowerCase(), msg = $('#msg-mail'), btn = $('#btn-mail');
  if (!/^[^@\s<>"']+@[^@\s<>"']+\.[a-z]{2,}$/i.test(email)) { msg.className = 'mal'; msg.textContent = 'Revisá el mail: parece que está mal escrito.'; return; }
  btn.disabled = true; msg.className = ''; msg.textContent = 'Enviando…';
  if (DEMO) { msg.className = 'ok'; msg.textContent = 'Muestra: acá se pediría el mail a ' + email + '.'; return; }
  try {
    await addDoc(collection(db, COL_PEDIDOS), { orden, email, ms: Date.now(), estado: 'pendiente' });
    msg.className = 'ok'; msg.textContent = 'Listo. En unos minutos te llega a ' + email + '. Si no la ves, revisá en spam.';
  } catch {
    msg.className = 'mal'; msg.textContent = 'No se pudo pedir el mail. Revisá la hora de tu celular o probá de nuevo en un rato.';
    btn.disabled = false;
  }
});
if (DEMO) { $('#banda-prueba').hidden = false; $('#banda-prueba').textContent = 'Factura de muestra: datos inventados.'; mostrar(DEMO); } else buscar();
