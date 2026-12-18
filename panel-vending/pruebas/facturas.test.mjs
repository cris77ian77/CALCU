import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as Fa from '../facturas.js';
import * as V from '../vista.js';

const MIN = 60000, H = 60 * MIN;
const T0 = Date.UTC(2026, 11, 15, 15, 0);   // 15/12 12:00 AR
const venta = (id, ms, extra = {}) => ({ id: 'HIELO-X_' + id, order_id: id, venta_id: id, maquina_id: 'HIELO-X', origen: 'firebase_qr', estado_pago: 'aprobado', estado_entrega: 'pulsos_confirmados', monto: 3000, fecha_ms: ms, ...extra });
const factura = (id, ms, extra = {}) => ({ id, order_id: id, maquina_id: 'HIELO-X', estado: 'emitida', venta_ms: ms, emitida_ms: ms + 5000, total: 3000, fecha: '20261215', numero: '00002-00000001', envios: 0, ...extra });

test('resumen: cuenta emitidas, total, mails y rechazadas del período', () => {
  const fs_ = [factura('ORD1', T0, { envios: 2 }), factura('ORD2', T0 + H, { total: 4500 }), factura('ORD3', T0 + 2 * H, { estado: 'error', error: 'rechazo 10016', total: 3000 }),
    factura('ORD0', T0 - 3 * 24 * H)];   // fuera del período
  const r = Fa.resumenFacturas(fs_, [], { desde: T0 - H, hasta: T0 + 24 * H, ahora: T0 + 3 * H });
  assert.equal(r.lista.length, 3);
  assert.equal(r.emitidas, 2);
  assert.equal(r.total, 7500);
  assert.equal(r.enviadas, 1);
  assert.equal(r.mails, 2);
  assert.equal(r.errores.length, 1);
  assert.deepEqual(r.lista.map(f => f.id), ['ORD3', 'ORD2', 'ORD1']);   // la más nueva arriba
});

test('ventas sin factura: solo QR cobradas, desde la primera facturada, con el motivo', () => {
  const ventas = [
    venta('ANTES', T0 - H),                                  // antes de arrancar a facturar: no aparece
    venta('ORD1', T0),                                       // tiene factura
    venta('DEV', T0 + H, { devuelto: 3000 }),
    venta('FALLA', T0 + 2 * H, { estado_entrega: 'falla' }),
    venta('VIEJA', T0 + 3 * H),                              // hace rato y sin factura
    venta('RECIEN', T0 + 5 * H - 2 * MIN),                   // recién cobrada
    venta('EFECTIVO', T0 + 3 * H, { origen: 'pukuicloud' }),  // no es QR
    venta('VENCIDA', T0 + 3 * H, { estado_pago: 'vencido' }),
    venta('PRUEBA', T0 + 3 * H, { prueba: true }),
    venta('OTRA', T0 + 3 * H, { maquina_id: 'HIELO-SIN-FACTURA' }),
  ];
  const r = Fa.resumenFacturas([factura('ORD1', T0)], ventas, { desde: T0 - 24 * H, hasta: T0 + 24 * H, ahora: T0 + 5 * H });
  const motivos = Object.fromEntries(r.sinFactura.map(x => [x.venta.order_id, x.motivo]));
  assert.deepEqual(Object.keys(motivos).sort(), ['DEV', 'FALLA', 'RECIEN', 'VIEJA']);
  assert.match(motivos.DEV, /Devuelta/);
  assert.match(motivos.FALLA, /entrega falló/);
  assert.match(motivos.RECIEN, /En proceso/);
  assert.match(motivos.VIEJA, /Pendiente/);
});

test('filtro por máquina', () => {
  const fs_ = [factura('A', T0), factura('B', T0, { maquina_id: 'HIELO-Y' })];
  assert.equal(Fa.resumenFacturas(fs_, [], { desde: 0, hasta: T0 + H, maquina: 'HIELO-Y', ahora: T0 }).lista.length, 1);
  assert.equal(Fa.resumenFacturas(fs_, [], { desde: 0, hasta: T0 + H, maquina: '', ahora: T0 }).lista.length, 2);
});

test('link a la página de la factura y exportación', () => {
  assert.equal(Fa.linkFactura('https://vending.polair.com.ar', factura('ORD1', T0, { entorno: 'produccion' }), false), 'https://vending.polair.com.ar/factura/?o=ORD1');
  assert.equal(Fa.linkFactura('https://x', factura('ORD1', T0, { entorno: 'homologacion' }), false), 'https://x/factura/?o=ORD1&prueba=1');
  const filas = Fa.filasExportFacturas([factura('ORD1', T0, { cae: '76123456789012', cae_vto: '20261225', emisor: { razon_social: 'X', cuit: '20123456789' }, items: [{ descripcion: 'Hielo 4 kg en bolsa' }] })], () => 'ICE-450-07');
  assert.equal(filas.length, 2);
  assert.deepEqual(filas[1].slice(0, 9), ['15/12/2026', 'Factura C', '', '', '00002-00000001', 'ICE-450-07', 'Hielo 4 kg en bolsa', 3000, '76123456789012']);
  assert.equal(filas[1][9], '25/12/2026');
});

test('factura rehecha a CUIT: la anulada y la nota de crédito no suman, la nueva sí', () => {
  const fs_ = [factura('ORD1', T0, { estado: 'anulada', reemplazo: 'ORD1-R' }),
    factura('ORD1-NC', T0, { order_id: 'ORD1', tipo: 13, asociado: { numero: '00002-00000001', fecha: '20261215' } }),
    factura('ORD1-R', T0, { order_id: 'ORD1', tipo: 11, receptor: { cuit: '30712345671', doc_label: 'CUIT', doc_nro: '30712345671', nombre: 'Hielería SA' }, envios: 1 }),
    factura('ORD2', T0 + H, { total: 4500 })];
  const r = Fa.resumenFacturas(fs_, [venta('ORD1', T0)], { desde: T0 - H, hasta: T0 + 24 * H, ahora: T0 + 3 * H });
  assert.equal(r.emitidas, 2);
  assert.equal(r.total, 7500);
  assert.equal(r.aCuit, 1);
  assert.equal(r.notasCredito, 1);
  assert.equal(r.sinFactura.length, 0);
  const filas = Fa.filasExportFacturas(r.lista, () => 'M');
  const nc = filas.find(f => f[1] === 'Nota de crédito C');
  assert.equal(nc[7], -3000);
  assert.equal(nc[15], '00002-00000001');
  assert.equal(Fa.clienteTxt(fs_[2]), 'Hielería SA · CUIT 30712345671');
  assert.equal(Fa.clienteTxt(fs_[3]), 'Consumidor final');
  // en la demo hay un caso rehecho a CUIT
  const demo = Fa.facturasDemo([venta('A', T0), venta('B', T0 + H)], T0 + 5 * H);
  assert.deepEqual(demo.map(f => f.id + ':' + f.estado), ['A:emitida', 'B:anulada', 'B-NC:emitida', 'B-R:emitida']);
});

test('la solapa Facturas no está en la vista simple y existe en el panel', () => {
  assert.ok(!V.TABS_SIMPLE.includes('facturas'));
  assert.ok(V.TABS_OCULTAS_EN_SIMPLE.includes('facturas'));
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /data-tab="facturas"[^>]*hidden/);
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /facturas: simple \|\| !S\.verDinero/);
});

test('mails que no salieron: último pedido de cada orden', () => {
  const fs_ = [factura('A', T0), factura('B', T0, { numero: '00002-00000002' }), factura('C', T0, { numero: '00002-00000003' })];
  const ped = [
    { orden: 'A', email: 'a@x.com', ms: T0, estado: 'error', error: 'Connection closed unexpectedly' },
    { orden: 'B', email: 'b@x.com', ms: T0, estado: 'error' }, { orden: 'B', email: 'b@x.com', ms: T0 + MIN, estado: 'enviado' },
    { orden: 'C', email: 'c@x.com', ms: T0 + 10 * MIN, estado: 'pendiente' },
  ];
  const l = Fa.mailsSinEnviar(ped, fs_, T0 + 13 * MIN);
  assert.deepEqual(l.map(m => [m.orden, m.estado, m.reenviable]), [['C', 'pendiente', false], ['A', 'error', true]]);
  assert.equal(Fa.mailsSinEnviar(ped, fs_, T0 + 10.5 * MIN).length, 1);   // un pendiente recién creado no se muestra
});

test('visitas: agrupa por orden, resume el período y arma el texto de la columna (3.26.0)', () => {
  const fs_ = [factura('ORD1', T0), factura('ORD2', T0 + H), factura('ORD3', T0 + 2 * H),
    factura('ORD2-NC', T0 + 3 * H, { order_id: 'ORD2', tipo: 13 }), factura('ORD2-R', T0 + 3 * H, { order_id: 'ORD2' })];
  const vis = [{ orden: 'ORD1', evento: 'visita', ms: T0 + MIN }, { orden: 'ORD1', evento: 'visita', ms: T0 + 2 * MIN }, { orden: 'ORD1', evento: 'info', ms: T0 + 3 * MIN },
    { orden: 'ORD2', evento: 'visita', ms: T0 + H + MIN }, { orden: 'OTRA', evento: 'visita', ms: T0 }];
  const p = Fa.visitasPorOrden(vis);
  assert.deepEqual(p.get('ORD1'), { visitas: 2, info: 1, primera_ms: T0 + MIN });
  const r = Fa.resumenVisitas(fs_, p);
  assert.deepEqual(r, { ventas: 3, abiertas: 2, visitas: 3, info: 1, conInfo: 1 });   // la NC y la rehecha no cuentan como venta aparte
  assert.equal(Fa.visitasTxt(fs_[0], p), '2 veces · tocó «más información»');
  assert.equal(Fa.visitasTxt(fs_[1], p), '1 vez');
  assert.equal(Fa.visitasTxt(fs_[2], p), 'No la abrió');
  assert.equal(Fa.visitasTxt(fs_[3], p), '');
  assert.equal(Fa.visitasTxt(fs_[4], p), '');
  assert.ok(Fa.visitasDemo(fs_).length > 0);
});
