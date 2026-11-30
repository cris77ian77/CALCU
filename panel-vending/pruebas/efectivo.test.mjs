// node --test panel-vending/pruebas/efectivo.test.mjs  (desde la raíz del repo CALCU)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../calculos.js';

const AR = (txt) => Date.parse(txt + '-03:00');
const venta = (o) => ({ prueba: false, estado_pago: 'aprobado', estado_entrega: 'pulsos_confirmados', monto: 2000, kg: 2, bolsas: 1, maquina_id: 'VENDING-1', ...o });

test('el efectivo de un cierre se reparte en los días desde el cierre anterior según las ventas electrónicas', () => {
  const cierre = { maquina_id: 'VENDING-1', desde_ms: AR('2026-11-23T10:00:00'), ms: AR('2026-11-25T10:00:00'), billetes: 9000, monedas: 1000 };
  const ventas = [venta({ fecha_ms: AR('2026-11-23T15:00:00') }), venta({ fecha_ms: AR('2026-11-24T12:00:00') }),
    venta({ fecha_ms: AR('2026-11-24T18:00:00') }), venta({ fecha_ms: AR('2026-11-24T19:00:00') })];
  const ef = C.efectivoEn([cierre], ventas, AR('2026-11-23T00:00:00'), AR('2026-11-26T00:00:00'));
  assert.equal(ef.total, 10000);
  assert.equal(ef.porDia.get('2026-11-23'), 2500);   // 1 de 4 ventas
  assert.equal(ef.porDia.get('2026-11-24'), 7500);   // 3 de 4 ventas
  assert.equal(ef.porDia.get('2026-11-25') ?? 0, 0);
  // si se mira solo un día, se lleva su parte
  assert.equal(C.efectivoEn([cierre], ventas, AR('2026-11-24T00:00:00'), AR('2026-11-25T00:00:00')).total, 7500);
});

test('sin ventas electrónicas en el plazo, el efectivo se reparte por tiempo', () => {
  const cierre = { maquina_id: 'VENDING-2', desde_ms: AR('2026-11-20T00:00:00'), ms: AR('2026-11-22T00:00:00'), billetes: 4000, monedas: 0 };
  const ef = C.efectivoEn([cierre], [], AR('2026-11-20T00:00:00'), AR('2026-11-21T00:00:00'));
  assert.equal(ef.total, 2000);
});

test('el cierre por día suma electrónico neto y efectivo', () => {
  const v = venta({ venta_id: 'A', fecha_ms: AR('2026-11-24T12:00:00'), monto: 3000 });
  const dev = { venta_id: 'A', maquina_id: 'VENDING-1', monto: 1000, ms: AR('2026-11-24T13:00:00') };
  const c = { maquina_id: 'VENDING-1', desde_ms: AR('2026-11-24T00:00:00'), ms: AR('2026-11-25T00:00:00'), billetes: 5000, monedas: 500 };
  const ci = C.cierre([v], [dev], AR('2026-11-24T00:00:00'), AR('2026-11-25T00:00:00'), [c]);
  assert.deepEqual([ci.total.bruto, ci.total.devuelto, ci.total.efectivo, ci.total.total], [3000, 1000, 5500, 7500]);
});

test('estado de pago simple: pagado, esperando o no se pagó', () => {
  assert.equal(C.pagoSimple({ estado_pago: 'aprobado' }).txt, 'Pagado');
  assert.equal(C.pagoSimple({ estado_pago: 'pendiente' }).txt, 'Esperando pago');
  for (const e of ['rechazado', 'cancelado', 'vencido', 'error']) assert.equal(C.pagoSimple({ estado_pago: e }).txt, 'No se pagó');
});

test('ritmo de facturación: última venta y cada cuánto', () => {
  const ahora = AR('2026-11-30T12:00:00'), r = C.periodo('hoy', ahora);
  const vs = [venta({ fecha_ms: AR('2026-11-30T09:00:00') }), venta({ fecha_ms: AR('2026-11-30T11:30:00') })];
  const rt = C.ritmo(vs, r, ahora);
  assert.equal(rt.haceMs, 30 * 60000);
  assert.equal(rt.cadaMs, 5 * 3600000 / 2);       // de 7 a 12 h = 5 h activas, 2 ventas
});
