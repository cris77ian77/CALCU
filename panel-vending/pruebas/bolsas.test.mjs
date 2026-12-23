// Autonomía de bolsas y avisos por máquina: node --test panel-vending/pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../calculos.js';

const AR = (txt) => Date.parse(txt + '-03:00');
const v = (fecha, bolsas = 1) => ({ prueba: false, estado_pago: 'aprobado', kg: 4, kg_origen: 'maquina', bolsas, fecha_ms: AR(fecha), maquina_id: 'M1' });

test('autonomía: promedio de la semana y día pico, repartidos en las horas de venta', () => {
  const ahora = AR('2026-12-13T08:00:00');
  // 12 días: 10 bolsas por día, todas entre las 12 y las 13; el 10/12 un pico de 30
  const vs = [];
  for (let d = 1; d <= 12; d++) for (let i = 0; i < (d === 10 ? 30 : 10); i++) vs.push(v(`2026-12-${String(d).padStart(2, '0')}T12:${String(i).padStart(2, '0')}:00`));
  const a = C.autonomiaBolsas(vs, 25, ahora);
  assert.ok(Math.abs(a.promedioDia - 90 / 7) < 1e-9);
  assert.equal(a.picoDia, 30);
  assert.equal(C.fechaTxt(a.picoFecha).slice(0, 5), '10/12');
  // todo se vende de 12 a 13: con el ritmo pico (30 por día) las 25 se terminan hoy entre las 12 y las 13
  assert.ok(a.agotaPicoMs > AR('2026-12-13T12:00:00') && a.agotaPicoMs < AR('2026-12-13T13:00:00'));
  // con el promedio (12,9 por día) se terminan el 14/12 a esa misma hora (12,9 hoy + 12,1 mañana)
  assert.ok(a.agotaPromedioMs > AR('2026-12-14T12:00:00') && a.agotaPromedioMs < AR('2026-12-14T13:00:00'));
  assert.equal(a.horasMin, a.horasPico);
});

test('autonomía: sin dato de bolsas, sin ventas y ventas de prueba', () => {
  assert.equal(C.autonomiaBolsas([], null), null);
  assert.equal(C.autonomiaBolsas([v('2026-12-12T12:00:00')], 50, AR('2026-12-13T08:00:00')).sinVentas, undefined);
  assert.equal(C.autonomiaBolsas([{ ...v('2026-12-12T12:00:00'), prueba: true }], 50, AR('2026-12-13T08:00:00')).sinVentas, true);
  assert.equal(C.autonomiaBolsas([v('2026-10-01T12:00:00')], 50, AR('2026-12-13T08:00:00')).sinVentas, true);
});

test('aviso de bolsas: umbral por máquina y por autonomía', () => {
  const aut = { bolsas: 40, horasMin: 30 };
  assert.deepEqual([C.avisoBolsas({}, aut).bajas, C.avisoBolsas({}, aut).poca_autonomia], [false, false]);
  assert.equal(C.avisoBolsas({ bolsas_aviso: { umbral_bolsas: 50 } }, aut).bajas, true);         // máquina con umbral 50
  assert.equal(C.avisoBolsas({ bolsas_aviso: { umbral_bolsas: 30 } }, aut).bajas, false);        // otra con 30
  assert.equal(C.avisoBolsas({ bolsas_aviso: { umbral_horas: 48 } }, aut).poca_autonomia, true);
  assert.deepEqual(C.avisoBolsas({ bolsas_aviso: { umbral_bolsas: null, umbral_horas: null } }, aut).cfg, C.BOLSAS_AVISO_DEF);   // vacío = por defecto
  assert.equal(C.avisoBolsas({ bolsas_aviso: { umbral_horas: 0 } }, { bolsas: 40, horasMin: 1 }).poca_autonomia, false);        // 0 h = no avisar por horas
});
test('mantenimiento del agua: kg pesados desde el último cambio', () => {
  const ahora = AR('2026-12-13T08:00:00');
  const vs = [v('2026-12-01T12:00:00'), v('2026-12-10T12:00:00'), v('2026-12-12T12:00:00'), { ...v('2026-12-12T13:00:00'), prueba: true }];
  assert.equal(C.mantenimientoAgua({ id: 'M1' }, vs, ahora), null);                       // sin cargar: no se sigue
  const a = C.mantenimientoAgua({ id: 'M1', mantenimiento_agua: { cada_kg: 10, ultimo_ms: AR('2026-12-05T00:00:00') } }, vs, ahora);
  assert.equal(a.kg, 8);                                                                  // 2 ventas de 4 kg (la del 01/12 es anterior; la de prueba no cuenta)
  assert.equal(a.faltanKg, 2);
  assert.equal(a.vencido, false);
  assert.equal(C.mantenimientoAgua({ id: 'M1', mantenimiento_agua: { cada_kg: 12 } }, vs, ahora).vencido, true);
});