// node --test panel-vending/pruebas/  (desde la raíz del repo CALCU)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../calculos.js';

const AR = (txt) => Date.parse(txt + '-03:00');          // hora de Argentina -> ms
const venta = (o) => ({ prueba: false, estado_pago: 'aprobado', estado_entrega: 'pulsos_confirmados', monto: 2000, precio: 2000,
  kg: 2, kg_origen: 'catalogo', bolsas: 1, tipo_venta: 'bolsa', medio: 'point_sin_dato', maquina_id: 'M1', producto_id: 1, producto: '2 kg', ...o });

test('corte de medianoche en hora de Argentina', () => {
  const ahora = AR('2026-11-29T00:30:00');               // 03:30 UTC del 29
  const hoy = C.periodo('hoy', ahora);
  assert.equal(hoy.desde, AR('2026-11-29T00:00:00'));
  assert.equal(hoy.hasta, AR('2026-11-30T00:00:00'));
  const antes = venta({ fecha_ms: AR('2026-11-28T23:59:59') }), despues = venta({ fecha_ms: AR('2026-11-29T00:00:00') });
  const t = C.totales([antes, despues], [], hoy.desde, hoy.hasta, ahora);
  assert.equal(t.ventas, 1);
  const ayer = C.periodo('ayer', ahora);
  assert.equal(C.totales([antes, despues], [], ayer.desde, ayer.hasta, ahora).ventas, 1);
  // una venta a las 22:00 AR (01:00 UTC del día siguiente) es del día AR
  assert.equal(C.claveDia(AR('2026-11-28T22:00:00')), '2026-11-28');
});

test('semanas de lunes a domingo en hora de Argentina', () => {
  const domingoNoche = AR('2026-11-29T23:30:00');        // domingo 29/11/2026
  const s = C.periodo('semana', domingoNoche);
  assert.equal(s.desde, AR('2026-11-23T00:00:00'));     // lunes 23
  assert.equal(s.hasta, AR('2026-11-30T00:00:00'));
  const lunes = C.periodo('semana', AR('2026-11-30T00:05:00'));
  assert.equal(lunes.desde, AR('2026-11-30T00:00:00'));
  const ant = C.periodo('semana_ant', AR('2026-11-30T00:05:00'));
  assert.equal(ant.desde, AR('2026-11-23T00:00:00'));
  assert.equal(ant.prevDesde, AR('2026-11-16T00:00:00'));
  assert.equal(C.partesAR(AR('2026-11-23T00:00:00')).dow, 0);
});

test('mes y comparación con el período anterior equivalente', () => {
  const ahora = AR('2026-11-10T12:00:00');
  const m = C.periodo('mes', ahora);
  assert.equal(m.desde, AR('2026-11-01T00:00:00'));
  assert.equal(m.prevDesde, AR('2026-10-01T00:00:00'));
  assert.equal(m.prevHasta, AR('2026-10-10T12:00:00'));   // mes anterior hasta la misma altura
  const h = C.periodo('hoy', ahora);
  assert.equal(h.prevHasta, AR('2026-11-09T12:00:00'));   // ayer a esta hora
  const ma = C.periodo('mes_ant', AR('2026-01-15T10:00:00'));
  assert.equal(ma.desde, AR('2025-12-01T00:00:00'));
  const cu = C.periodo('custom', ahora, '2026-11-01', '2026-11-07');
  assert.equal(cu.hasta - cu.desde, 7 * C.DIA);
  assert.equal(cu.prevDesde, AR('2026-10-25T00:00:00'));
});

test('pago de $2.000 de 2 kg en bolsa: una venta, $2.000, 2 kg, 1 bolsa; entrega pendiente y luego confirmada', () => {
  const ahora = AR('2026-11-29T12:00:00'), r = C.periodo('hoy', ahora);
  const v = venta({ fecha_ms: ahora - 20000, pagado_ms: ahora - 20000, estado_entrega: 'pendiente' });
  let t = C.totales([v], [], r.desde, r.hasta, ahora);
  assert.deepEqual([t.ventas, t.bruto, t.kg, t.bolsas, t.revision], [1, 2000, 2, 1, 0]);
  // si el ESP32 no confirma en 2 minutos, pide atención aunque el pago entró
  t = C.totales([v], [], r.desde, r.hasta, ahora + 3 * 60000);
  assert.equal(t.revision, 1);
  assert.match(C.atencion(v, ahora + 3 * 60000), /sin confirmación de pulsos/);
  const confirmada = { ...v, estado_entrega: 'pulsos_confirmados' };
  assert.equal(C.totales([confirmada], [], r.desde, r.hasta, ahora + 3 * 60000).revision, 0);
});

test('cobros de prueba fuera de ventas, kilos y bolsas', () => {
  const ahora = AR('2026-11-29T12:00:00'), r = C.periodo('hoy', ahora);
  const vs = [venta({ fecha_ms: ahora - 1000 }), venta({ fecha_ms: ahora - 2000, prueba: true, estado_entrega: 'prueba_sin_entrega' })];
  const t = C.totales(vs, [{ monto: 2000, ms: ahora - 500, prueba: true }], r.desde, r.hasta, ahora);
  assert.deepEqual([t.ventas, t.bruto, t.kg, t.bolsas, t.devuelto], [1, 2000, 2, 1, 0]);
  assert.equal(C.cierre(vs, [], r.desde, r.hasta).total.ventas, 1);
});

test('devolución parcial: la venta queda el día del cobro y la devolución el día en que ocurrió', () => {
  const v = venta({ venta_id: 'A', fecha_ms: AR('2026-11-27T15:00:00'), monto: 3000 });
  const dev = { venta_id: 'A', maquina_id: 'M1', monto: 1000, ms: AR('2026-11-28T10:00:00'), prueba: false };
  const ci = C.cierre([v], [dev], AR('2026-11-27T00:00:00'), AR('2026-11-29T00:00:00'));
  assert.deepEqual(ci.filas.map(f => [f.dia, f.bruto, f.devuelto, f.neto]), [['2026-11-27', 3000, 0, 3000], ['2026-11-28', 0, 1000, -1000]]);
  assert.deepEqual([ci.total.bruto, ci.total.devuelto, ci.total.neto], [3000, 1000, 2000]);
  assert.ok(ci.faltan[0].includes('sin comisión'));
});

test('precios históricos: cada venta conserva su importe', () => {
  const r = { desde: 0, hasta: Infinity };
  const vs = [venta({ fecha_ms: 1, monto: 1800, precio: 1800 }), venta({ fecha_ms: 2, monto: 2000, precio: 2000 })];
  assert.equal(C.totales(vs, [], r.desde, r.hasta, 3).bruto, 3800);
});

test('disponibilidad y tramos sin conexión', () => {
  const a = AR('2026-11-29T00:00:00'), b = a + C.DIA, ahora = a + 12 * 3600000;
  const tramos = [{ desde_ms: a - 3600000, hasta_ms: a + 3600000 }, { desde_ms: ahora - 1800000, hasta_ms: null }];
  const d = C.disponibilidad(tramos, a, b, ahora);
  assert.equal(d.fueraMs, 3600000 + 1800000);              // recorta al período y el tramo abierto llega a "ahora"
  assert.equal(d.observadoMs, 12 * 3600000);
  assert.equal(C.estadoConexion({}, ahora).txt, 'Sin datos de conexión');
  assert.equal(C.estadoConexion({ tec: { ultimo_contacto_ms: ahora - 5000, en_linea: true, servidor_visto_ms: ahora - 1000, umbral_s: 60 } }, ahora).clave, 'en_linea');
  assert.equal(C.estadoConexion({ tec: { ultimo_contacto_ms: ahora - 600000, en_linea: false, servidor_visto_ms: ahora - 1000, umbral_s: 60 } }, ahora).clave, 'fuera');
});

test('máquinas de hielo: el servidor publica cada 3 min y no cuenta como caído', () => {
  const ahora = AR('2026-12-01T12:00:00');
  const hielo = { tipo: 'hielo', tec: { ultimo_contacto_ms: ahora - 50000, en_linea: true, servidor_visto_ms: ahora - 5 * 60000, umbral_s: 300, servidor_cada_s: 180 } };
  assert.equal(C.esHielo(hielo), true);
  assert.equal(C.esHielo({ tec: {} }), false);
  assert.equal(C.estadoConexion(hielo, ahora).clave, 'en_linea');                     // 5 min < 2 x 3 min + 1 min
  assert.equal(C.estadoConexion({ ...hielo, tec: { ...hielo.tec, servidor_visto_ms: ahora - 8 * 60000 } }, ahora).clave, 'sin_datos');
  // una vending común sigue igual: 5 min sin el servidor = sin datos
  assert.equal(C.estadoConexion({ tec: { ...hielo.tec, servidor_cada_s: undefined } }, ahora).clave, 'sin_datos');
  // las ventas de la máquina de hielo no entran en los tiempos de cobro (pedido y cobro son el mismo instante)
  const t = C.tiempos([venta({ creado_ms: 1, pagado_ms: 1, origen: 'pukuicloud' }), venta({ creado_ms: 1000, pagado_ms: 31000 })]);
  assert.equal(t.nCobro, 1); assert.equal(t.cobroMed, 30000);
  assert.equal(C.MEDIOS.billetes, 'Billetes');
});
