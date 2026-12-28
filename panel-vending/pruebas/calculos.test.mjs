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

test('máquina con MCN y Mercado Pago: 3 en monedas según la máquina y 2 por Mercado Pago -> 2 MP + 1 monedas', () => {
  const t = AR('2026-12-01T12:00:00'), M = 'HIELO-X';
  const maq = (id, ms, monto, extra = {}) => venta({ id, venta_id: id, maquina_id: M, origen: 'pukuicloud', medio: 'monedas', monto, fecha_ms: ms, pagado_ms: ms, canal: 2, kg: 4.1, estado_entrega: 'no_corresponde', ...extra });
  const mp = (id, ms, monto, extra = {}) => venta({ id, venta_id: id, maquina_id: M, origen: 'firebase_qr', medio: 'qr', monto, fecha_ms: ms, pagado_ms: ms, resultado_ms: ms + 8000, canal: 2, kg: 4, ...extra });
  const ventas = [
    mp('MP1', t, 3000), maq('R1', t + 40000, 3000),                       // QR de $3.000 y la máquina lo anota 40 s después
    mp('MP2', t + 3600000, 2000), maq('R2', t + 3600000 + 90000, 2000),    // otro QR de $2.000
    maq('R3', t + 1800000, 3000),                                          // monedas de verdad (no hay QR cerca)
    maq('R4', t + 7200000, 2000, { medio: 'billetes' }),                   // los billetes nunca se emparejan
  ];
  const r = C.consolidarMaquinas(ventas, t + 10 * 3600000);
  assert.equal(r.emparejadas, 2);
  const ids = r.ventas.map(v => v.id).sort();
  assert.deepEqual(ids, ['MP1', 'MP2', 'R3', 'R4']);
  const mp1 = r.ventas.find(v => v.id === 'MP1');
  assert.equal(mp1.consolidada, true); assert.equal(mp1.kg, 4.1); assert.equal(mp1.kg_catalogo, 4); assert.equal(mp1.registro_maquina.id, 'R1');
  const tot = C.totales(r.ventas, [], t - 1, t + 10 * 3600000, t + 10 * 3600000);
  assert.deepEqual([tot.ventas, tot.bruto], [4, 3000 + 2000 + 3000 + 2000]);
  // otras máquinas no se tocan
  const solo = C.consolidarMaquinas([mp('A', t, 2000, { maquina_id: 'VENDING-1' })], t);
  assert.equal(solo.ventas.length, 1); assert.equal(solo.emparejadas, 0);
});

test('producción: marcha y parada con los eventos reales de la máquina del 01/12', () => {
  const ev = (h, codigo, txt) => ({ ms: AR('2026-12-01T' + h + ':00'), codigo, txt });
  const evs = [ev('11:34', '021', 'Venta detenida'), ev('11:34', '061', 'Falta hielo'), ev('11:36', '041', 'Fabricando hielo'), ev('12:11', '031', 'Vendiendo'),
    ev('13:42', '121', 'Protección por alta presión'), ev('14:27', '041', 'Fabricando hielo'), ev('16:39', '051', 'Depósito de hielo lleno'),
    ev('20:57', '041', 'Fabricando hielo'), ev('21:18', '051', 'Depósito de hielo lleno')];
  const desde = AR('2026-12-01T00:00:00'), hasta = desde + C.DIA;
  const p = C.produccion(evs, desde, hasta, hasta + 3600000);
  const H = 3600000, M = 60000;
  assert.deepEqual(p.tramos.map(t => t.estado), ['sin_dato', 'marcha', 'falla', 'marcha', 'lleno', 'marcha', 'lleno']);
  assert.equal(p.tot.marcha, (2 * H + 6 * M) + (2 * H + 12 * M) + 21 * M);
  assert.equal(p.tot.falla, 45 * M);
  assert.equal(p.tot.lleno, (4 * H + 18 * M) + (2 * H + 42 * M));
  assert.equal(p.tot.sin_dato, 11 * H + 36 * M);
  // llenado desde vacío: «Falta hielo» 11:34, arranca 11:36, protección 13:42 a 14:27 (pausa), lleno 16:39
  assert.equal(p.ciclos.length, 1);
  assert.deepEqual(p.ciclos[0], { desde: AR('2026-12-01T11:36:00'), hasta: AR('2026-12-01T16:39:00'), dur: 5 * H + 3 * M, pausa: 45 * M, marcha: 4 * H + 18 * M });
  assert.equal(p.llenadoMedioMs, 5 * H + 3 * M);
  // 20:57 → 21:18 es una reposición (volvió a fabricar después de vender, sin vaciarse)
  assert.deepEqual(p.reposiciones.map(c => c.dur), [21 * M]);
  assert.equal(p.actual, 'lleno');
  // el día siguiente arranca con el estado que dejó el último evento
  const p2 = C.produccion(evs, hasta, hasta + C.DIA, hasta + 2 * H);
  assert.deepEqual(p2.tramos.map(t => [t.estado, t.hasta - t.desde]), [['lleno', 2 * H]]);
  // por día: una barra que suma 24 h
  const dias = C.produccionPorDia(p.tramos, desde, hasta);
  assert.equal(dias.length, 1);
  assert.equal(Math.round(dias[0].partes.reduce((s, x) => s + x.ancho, 0) * 1000), 1000);
});

test('costos: consumo en marcha y stand by desde las lecturas del medidor', () => {
  const H = 3600000, t0 = AR('2026-12-01T00:00:00');
  // marcha de 0 a 4 h, lleno de 4 a 10 h, marcha de 10 a 12 h, lleno de 12 a 24 h
  const evs = [{ ms: t0, codigo: '041' }, { ms: t0 + 4 * H, codigo: '051' }, { ms: t0 + 10 * H, codigo: '041' }, { ms: t0 + 12 * H, codigo: '051' }];
  const kw = { M: 2, S: 0.2 }, kwhEn = ms => {          // medidor simulado
    const p = C.produccion(evs, t0, ms, ms); return 1000 + (p.tot.marcha * kw.M + (p.tot.lleno + p.tot.falla) * kw.S) / H;
  };
  const lect = [t0, t0 + 8 * H, t0 + 24 * H].map(ms => ({ ms, kwh: kwhEn(ms) }));
  const m = C.modeloConsumo({ lecturas: lect }, evs);
  assert.equal(m.metodo, 'medido'); assert.equal(m.validos, 2);
  assert.ok(Math.abs(m.kwMarcha - 2) < 1e-9 && Math.abs(m.kwStandby - 0.2) < 1e-9);
  // un solo tramo: sin stand by cargado se usa el estimado; con stand by cargado, ese
  const m0 = C.modeloConsumo({ lecturas: lect.slice(0, 2) }, evs);
  assert.equal(m0.fuente.standby, 'estimado'); assert.equal(m0.fuente.marcha, 'medido'); assert.ok(Math.abs(m0.kwMarcha - 2) < 1e-9);
  assert.match(m0.aviso, /stand by no está medido/);
  const m1 = C.modeloConsumo({ lecturas: lect.slice(0, 2), kw_standby: 0.2 }, evs);
  assert.equal(m1.metodo, 'medido_con_standby'); assert.ok(Math.abs(m1.kwMarcha - 2) < 1e-9);
  // costos del día: 6 h marcha · 2 kW + 18 h parada · 0,2 kW = 15,6 kWh
  const ventas = [venta({ id: 'a', maquina_id: 'H', fecha_ms: t0 + 5 * H, monto: 3000, kg: 3, bolsas: 1, comision: 30 }), venta({ id: 'b', maquina_id: 'H', fecha_ms: t0 + 6 * H, monto: 3000, kg: 3, bolsas: 1 })];
  const c = C.costosHielo({ costos: { lecturas: lect, precio_kwh: 100, costo_bolsa: 50 } }, ventas, evs, t0, t0 + 24 * H, t0 + 30 * H);
  assert.ok(Math.abs(c.kwh - 15.6) < 1e-9);
  assert.ok(Math.abs(c.costoElec - 1560) < 1e-6);
  assert.equal(c.costoBolsas, 100); assert.equal(c.ingreso, 5970);
  assert.ok(Math.abs(c.ganancia - (5970 - 1660)) < 1e-6);
  assert.ok(Math.abs(c.porKg.costo - 1660 / 6) < 1e-6);
});

test('consumo: sin lecturas usa el estimado de una ICE-450 y lo avisa', () => {
  const H = 3600000, t0 = AR('2026-12-01T00:00:00'), evs = [{ ms: t0, codigo: '041' }, { ms: t0 + 4 * H, codigo: '051' }];
  for (const costos of [null, {}, { precio_kwh: 100 }]) {
    const m = C.modeloConsumo(costos, evs);
    assert.deepEqual([m.kwMarcha, m.kwStandby], [C.CONSUMO_DEFECTO.kw_marcha, C.CONSUMO_DEFECTO.kw_standby]);
    assert.deepEqual(m.fuente, { marcha: 'estimado', standby: 'estimado' }); assert.match(m.aviso, /estimado/);
  }
  const c = C.costosHielo({ costos: { precio_kwh: 100 } }, [], evs, t0, t0 + 24 * H, t0 + 30 * H);
  assert.ok(Math.abs(c.kwh - (4 * 2.85 + 20 * 0.2)) < 1e-9);
});

test('consumo: los cortes de conexión marcados como apagada cuentan cero; sin marcar, el tramo no sirve', () => {
  const H = 3600000, t0 = AR('2026-12-01T00:00:00'), evs = [{ ms: t0, codigo: '041' }];
  const extra = { cortes: [{ desde_ms: t0 + 10 * H, hasta_ms: t0 + 20 * H }] };
  const con = ap => C.modeloConsumo({ kw_standby: 0.2, lecturas: [{ ms: t0, kwh: 0 }, { ms: t0 + 24 * H, kwh: 42, cortes_apagada: ap }] }, evs, extra);
  const si = con(true), no = con(undefined);
  assert.equal(si.validos, 1); assert.equal(si.tramos[0].hApagada, 10); assert.equal(si.tramos[0].hMarcha, 14); assert.ok(Math.abs(si.kwMarcha - 3) < 1e-9);
  assert.equal(no.validos, 0); assert.match(no.tramos[0].motivo, /estuvo apagada/); assert.equal(no.fuente.marcha, 'estimado');
});

test('consumo: un tramo con la máquina encendida menos de 3 horas no se usa', () => {
  const H = 3600000, t0 = AR('2026-12-01T00:00:00'), evs = [{ ms: t0, codigo: '041' }];
  const m = C.modeloConsumo({ kw_standby: 0.2, lecturas: [{ ms: t0, kwh: 0 }, { ms: t0 + H, kwh: 1 }, { ms: t0 + 21 * H, kwh: 61 }] }, evs);
  assert.equal(m.validos, 1); assert.match(m.tramos[0].motivo, /muy pocas horas/); assert.ok(Math.abs(m.kwMarcha - 3) < 1e-9);
});

test('consumo: con proporciones parecidas no inventa el stand by; unas horas con el depósito lleno alcanzan para medirlo', () => {
  const H = 3600000, t0 = AR('2026-12-01T00:00:00'), evs = [], lect = [{ ms: t0, kwh: 0 }];
  let t = t0, kwh = 0;
  const tramo = (marcha, parada, medido) => {
    evs.push({ ms: t, codigo: '041' }); if (parada) evs.push({ ms: t + marcha * H, codigo: '051' });
    t += (marcha + parada) * H; kwh += medido; lect.push({ ms: t, kwh });
  };
  tramo(49.4, 81.3, 148.9); tramo(76.8, 157, 257.5);          // los dos tramos reales de la 07
  const m = C.modeloConsumo({ lecturas: lect }, evs);
  assert.equal(m.kwStandbyCalc, null); assert.equal(m.fuente.standby, 'estimado'); assert.equal(m.kwStandby, 0.2);
  assert.ok(m.kwMarcha > 2.75 && m.kwMarcha < 2.95, String(m.kwMarcha));
  const manual = C.modeloConsumo({ lecturas: lect, kw_marcha: 2, kw_standby: 0.2 }, evs);
  assert.equal(manual.kwMarcha, 2); assert.match(manual.aviso, /el medidor da 2,8\d kW y está cargado 2,00 a mano/);
  evs.push({ ms: t, codigo: '051' }); lect.push({ ms: t + 5 * H, kwh: kwh + 1.5 });   // 5 h con el depósito lleno a 0,3 kW
  const f = C.modeloConsumo({ lecturas: lect }, evs);
  assert.equal(f.fuente.standby, 'medido'); assert.ok(Math.abs(f.kwStandby - 0.3) < 0.03, String(f.kwStandby)); assert.ok(f.kwMarcha > 2.5 && f.kwMarcha < 2.85, String(f.kwMarcha));
});

test('consolidar: importe distinto o fuera de tiempo no se empareja; cobro sin registro pide atención', () => {
  const t = AR('2026-12-01T12:00:00'), M = 'HIELO-X';
  const maq = (id, ms, monto) => venta({ id, venta_id: id, maquina_id: M, origen: 'pukuicloud', medio: 'monedas', monto, fecha_ms: ms });
  const mp = (id, ms, monto) => venta({ id, venta_id: id, maquina_id: M, origen: 'point', medio: 'debito', monto, fecha_ms: ms, pagado_ms: ms });
  const r = C.consolidarMaquinas([mp('MP1', t, 2000), maq('R1', t + 60000, 3000), maq('R2', t + 25 * 60000, 2000), maq('R3', t - 5 * 60000, 2000)], t + 3600000);
  assert.equal(r.emparejadas, 0);
  assert.equal(r.ventas.length, 4);
  const mp1 = r.ventas.find(v => v.id === 'MP1');
  assert.equal(mp1.sin_registro_maquina, true);
  assert.match(C.atencion(mp1, t + 3600000), /no registró/);
  // dos registros posibles: se queda con el más cercano
  const r2 = C.consolidarMaquinas([mp('MP1', t, 2000), maq('R1', t + 15 * 60000, 2000), maq('R2', t + 30000, 2000)], t + 3600000);
  assert.deepEqual(r2.ventas.map(v => v.id).sort(), ['MP1', 'R1']);
});

// Estas cuentas a mano son con derretimiento fijo por hora (como era hasta el 13/12) e igual fabricando que parada; el proporcional a los kg
// y el de la marcha se prueban aparte
const conAjuste = (cambios, fn) => () => { const antes = { ...C.AJUSTE_PROD }; Object.assign(C.AJUSTE_PROD, cambios); try { fn(); } finally { Object.assign(C.AJUSTE_PROD, antes); } };
const conDerretimientoFijo = fn => conAjuste({ derretimientoProporcional: false, derretimientoMarcha: 1 }, fn);
test('stock de hielo: balance con los eventos reales del 01/12 y valores por defecto', conDerretimientoFijo(() => {
  const ev = (h, codigo, txt) => ({ ms: AR('2026-12-01T' + h + ':00'), codigo, txt });
  const evs = [ev('11:34', '021', 'Venta detenida'), ev('11:34', '061', 'Falta hielo'), ev('11:36', '041', 'Fabricando hielo'),
    ev('13:42', '121', 'Protección por alta presión'), ev('14:27', '041', 'Fabricando hielo'), ev('16:39', '051', 'Depósito de hielo lleno'),
    ev('20:57', '041', 'Fabricando hielo'), ev('21:18', '051', 'Depósito de hielo lleno')];
  const par = C.parametrosStock({});
  assert.deepEqual([par.capacidad_kg, par.produccion_kg_dia, par.derretimiento_kg_h, par.produccion_kg_h, par.kg_tanda], [75, 450, 4, 18.75, 6.1]);
  assert.equal(par.fuente.capacidad_kg, 'por_defecto');
  assert.equal(par.fuente.kg_tanda, 'por_defecto');
  assert.equal(C.parametrosStock({ stock: { capacidad_kg: 120, derretimiento_kg_h: '' } }).capacidad_kg, 120);
  const desde = AR('2026-12-01T00:00:00'), hasta = desde + C.DIA, ahora = AR('2026-12-01T22:18:00');
  const venta5 = { kg: 5, kg_origen: 'maquina', fecha_ms: AR('2026-12-01T18:00:00'), bolsas: 1, estado_pago: 'aprobado', prueba: false };
  const st = C.stockHielo(par, evs, [venta5, { kg: 3, kg_origen: 'catalogo', fecha_ms: AR('2026-12-01T18:30:00'), estado_pago: 'aprobado', prueba: false }], desde, hasta, ahora);
  assert.equal(st.sinAncla, false);
  // 11:34 vacío · 2,1 h en marcha (+14,75 kg/h) · 0,75 h protección (−4 kg/h) · 2,2 h en marcha → 60,425 kg cuando la máquina avisa lleno
  const c1 = st.correcciones[0];
  assert.equal(c1.tipo, 'lleno'); assert.ok(Math.abs(c1.modelado - 60.425) < 1e-6, String(c1.modelado));
  // lleno 16:39 (75 kg) → 20:57 (−17,2 kg) − 5 kg vendidos (los kilos de catálogo no cuentan) + 21 min en marcha (+5,1625) = 57,9625
  assert.ok(Math.abs(st.correcciones[1].modelado - 57.9625) < 1e-6, String(st.correcciones[1].modelado));
  // ahora: lleno a las 21:18 y 1 h parada → 71 kg (después del aviso de lleno, parada, corre el derretimiento)
  assert.ok(Math.abs(st.actual.kg - 71) < 1e-6); assert.equal(st.ancla.tipo, 'lleno'); assert.equal(st.actual.estado, 'lleno');
  assert.ok(Math.abs(C.stockEn(st.serie, AR('2026-12-01T21:48:00')) - 73) < 1e-6);
  assert.equal(st.serie[0].ms, AR('2026-12-01T11:34:00'));          // antes del primer aviso no hay estimación
  // el estado de la máquina también corrige: «falta hielo» leído a las 22:00 → 0 mientras siga prendido
  const st2 = C.stockHielo(par, evs, [], desde, hasta, ahora, { ms: AR('2026-12-01T22:00:00'), vacio: true });
  assert.equal(st2.actual.kg, 0); assert.equal(st2.ancla.origen, 'estado');
  // producción según el llenado desde vacío: (75 kg + 4 kg/h × 5,05 h) ÷ 4,3 h en marcha
  const pd = C.produccionSegunDatos(par, evs, []);
  assert.ok(Math.abs(pd.kgH - (75 + 4 * (5 + 3 / 60)) / 4.3) < 1e-6); assert.equal(pd.llenados, 1);
  // sin avisos no hay modelo
  assert.equal(C.stockHielo(par, [ev('11:36', '041', 'Fabricando hielo')], [], desde, hasta, ahora).sinAncla, true);
}));

test('stock de hielo: derretimiento por grado con la temperatura de cada hora', conDerretimientoFijo(() => {
  const ev = (h, codigo) => ({ ms: AR('2026-12-01T' + h + ':00'), codigo });
  const evs = [ev('16:39', '051'), ev('20:57', '041'), ev('21:18', '051')];
  const desde = AR('2026-12-01T00:00:00'), hasta = desde + C.DIA, ahora = AR('2026-12-01T23:30:00');
  const base = { capacidad_kg: 75, produccion_kg_dia: 450, derretimiento_kg_h: 1 };
  // sin ubicación o sin k: se usa el fijo aunque haya temperatura
  const fijo = C.parametrosStock({ stock: base }), T25 = () => 25;
  assert.equal(fijo.derretimiento_kg_h_c, null); assert.equal(fijo.fuente.derretimiento_kg_h_c, 'sin_cargar');
  // sin ubicación cargada: en un cliente no hay temperatura; sin cliente está en la planta (Rosario) y sí
  assert.equal(C.usaTemperatura(C.parametrosStock({ cliente: 'Shell', stock: { ...base, derretimiento_kg_h_c: 0.04 } }), T25), false);
  const enPlanta = C.parametrosStock({ stock: { ...base, derretimiento_kg_h_c: 0.04 } });
  assert.deepEqual(enPlanta.ubicacion, C.UBICACION_PLANTA); assert.equal(enPlanta.fuente.ubicacion, 'por_defecto');
  assert.equal(C.usaTemperatura(enPlanta, T25), true);
  const par = C.parametrosStock({ stock: { ...base, derretimiento_kg_h_c: 0.04, ciudad: 'Rosario', lat: -32.95, lon: -60.66 } });
  assert.deepEqual(par.ubicacion, { ciudad: 'Rosario', lat: -32.95, lon: -60.66 });
  assert.equal(C.usaTemperatura(par, T25), true); assert.equal(C.usaTemperatura(par, null), false);
  // con 25 °C fijos y k = 0,04 es lo mismo que 1 kg/h fijo
  const a = C.stockHielo(fijo, evs, [], desde, hasta, ahora), b = C.stockHielo(par, evs, [], desde, hasta, ahora, null, T25);
  assert.ok(Math.abs(a.actual.kg - b.actual.kg) < 1e-9 && Math.abs(a.correcciones[0].modelado - b.correcciones[0].modelado) < 1e-9);
  assert.equal(b.conTemp, true); assert.ok(Math.abs(b.actual.derretimiento_kg_h - 1) < 1e-12);
  // temperatura que cambia hora por hora: 30 °C hasta las 19 h y 10 °C después (hora de Argentina)
  const T = ms => ms < AR('2026-12-01T19:00:00') ? 30 : 10;
  // 16:39 → 20:57: 2 h 21 min a 1,2 kg/h + 1 h 57 min a 0,4 kg/h = 2,82 + 0,78 = 3,6 kg derretidos
  assert.ok(Math.abs(C.derretidoEntre(par, T, AR('2026-12-01T16:39:00'), AR('2026-12-01T20:57:00')) - 3.6) < 1e-9);
  const c = C.stockHielo(par, evs, [], desde, hasta, ahora, null, T);
  // en el lleno de 21:18 el modelo estimaba 75 − 3,6 (parada) + 21 min × (18,75 − 0,4) = 77,8225 (sin tope)
  assert.ok(Math.abs(c.correcciones[0].modelado - (75 - 3.6 + 0.35 * 18.35)) < 1e-9, String(c.correcciones[0].modelado));
  // ahora (23:30): 2 h 12 min a 0,4 kg/h desde el lleno de 21:18
  assert.ok(Math.abs(c.actual.kg - (75 - 2.2 * 0.4)) < 1e-9);
  // sin dato de temperatura en una hora: esa hora va con el fijo
  assert.equal(C.derretimientoEn(par, () => null, ahora), 1);
  // Open-Meteo con timeformat=unixtime
  const om = C.tempHoraDesdeOpenMeteo({ hourly: { time: [1796180400, 1796184000], temperature_2m: [22.5, null] } });
  assert.equal(om.temp(1796180400 * 1000 + 1800000), 22.5); assert.equal(om.temp(1796184000 * 1000), null);
}));
test('última actividad: solo para máquinas que no informan conexión', () => {
  const ahora = AR('2026-12-02T10:00:00');
  const v1 = { tec: { ultima_actividad_ms: AR('2026-12-02T09:15:00'), ultima_actividad_que: 'confirmo_pulsos' } };
  const a = C.ultimaActividad(v1, ahora);
  assert.equal(a.txt, 'Última actividad hace 45 min'); assert.equal(a.que, 'la máquina confirmó los pulsos');
  // la que informa conexión sigue con su estado de conexión
  assert.equal(C.ultimaActividad({ tec: { ultimo_contacto_ms: ahora, ultima_actividad_ms: ahora } }, ahora), null);
  assert.equal(C.ultimaActividad({ tec: {} }, ahora), null);
  assert.equal(C.estadoConexion(v1, ahora).clave, 'sin_datos');
});
test('dos sistemas: cobro (ESP32 o Point) y máquina (placa PukuiCloud) por separado', () => {
  const ahora = 1796237000000;
  const v2 = { id: 'VENDING-2', tipo: 'hielo', mcn: 'ABF7F4C634194DD0', modelo: 'QR y cobro en la Point Smart',
    tec: { terminal_id: 'N950', ultimo_contacto_ms: ahora - 10000, en_linea: true, umbral_s: 60, servidor_visto_ms: ahora - 5000 },
    hielo: { conexion: { ultimo_contacto_ms: null, en_linea: false, umbral_s: 300, servidor_visto_ms: ahora - 30000, servidor_cada_s: 180 } } };
  assert.equal(C.tieneCobroAparte(v2), true);
  assert.equal(C.sistemaCobro(v2), 'Point Smart');
  assert.equal(C.sistemaCobro({ modelo: 'QR en la pantalla del ESP32', tec: { terminal_id: 'x' } }), 'QR del ESP32');
  assert.equal(C.estadoConexion(v2, ahora).clave, 'en_linea');                       // el cobro
  assert.equal(C.estadoConexionMaquina(v2, ahora).txt, 'Todavía no respondió');      // la placa
  // la HIELO-<MCN> no tiene cobro aparte: su conexión es la de la placa (en tec, de antes)
  const h = { id: 'HIELO-AB', tipo: 'hielo', tec: { ultimo_contacto_ms: ahora - 1000, en_linea: true, umbral_s: 300, servidor_visto_ms: ahora - 1000, servidor_cada_s: 180 } };
  assert.equal(C.tieneCobroAparte(h), false);
  assert.equal(C.estadoConexionMaquina(h, ahora).clave, 'en_linea');
  assert.equal(C.tramoDeMaquina(v2, { sistema: 'maquina' }), true);
  assert.equal(C.tramoDeMaquina(v2, {}), false);
  assert.equal(C.tramoDeMaquina(h, {}), true);
  // la HIELO- con pantalla QR de la flota: el cobro va en "cobro", aparte de la placa
  assert.equal(C.cobroQrHielo(h), null);
  const hq = { ...h, cobro: { sistema: 'QR fire-002', equipo: 'fire-002', ultima_actividad_ms: ahora - 3600000, ultima_actividad_que: 'confirmo_pulsos' } };
  assert.equal(C.cobroQrHielo(hq).equipo, 'fire-002');
  assert.equal(C.ultimaActividadDe(C.cobroQrHielo(hq), ahora).txt, 'Última actividad hace 1 h');
  assert.equal(C.tieneCobroAparte(hq), false);                                         // sigue sin leer "tec" como cobro
  assert.equal(C.cobroQrHielo({ id: 'VENDING-1', cobro: { equipo: 'x' } }), null);
});

test('conexión real del ESP32 por ultima_conexion_ms, con la actividad como respaldo', () => {
  const ahora = 1_700_000_000_000;
  assert.equal(C.msDe(null), null);
  assert.equal(C.msDe(''), null);
  assert.equal(C.msDe(Number.NaN), null);
  assert.equal(C.msDe(ahora - 1000), ahora - 1000);
  assert.equal(C.msDe({ toMillis: () => ahora - 4 * 60000 }), ahora - 4 * 60000);
  assert.equal(C.msDe({ toMillis() { throw new Error('roto'); } }), null);
  assert.equal(C.msDe({ seconds: 1700000000, nanoseconds: 500000000 }), 1700000000 * 1000 + 500);
  assert.equal(C.msDe({ _seconds: 1700000000, _nanoseconds: 0 }), 1700000000 * 1000);
  assert.equal(C.ESP32_LATIDO_MS, 5 * 60000);
  assert.equal(C.ESP32_EN_LINEA_MS, 12 * 60000);

  const enLinea = C.estadoConexionEsp32(ahora - 4 * 60000, ahora);
  assert.equal(enLinea.clave, 'en_linea');
  assert.equal(enLinea.txt, 'En línea');
  assert.equal(C.estadoConexionEsp32({ toMillis: () => ahora - 12 * 60000 }, ahora).clave, 'en_linea');
  const fuera = C.estadoConexionEsp32(ahora - 13 * 60000, ahora);
  assert.equal(fuera.clave, 'fuera');
  assert.equal(fuera.txt, 'Sin conexión hace 13 min');
  assert.equal(C.estadoConexionEsp32(ahora - 3 * 3600000, ahora).txt, 'Sin conexión hace 3 h');
  assert.equal(C.estadoConexionEsp32(null, ahora), null);
  assert.equal(C.estadoConexionEsp32(undefined, ahora), null);

  const tec = { ultima_actividad_ms: ahora - 45 * 60000, ultima_actividad_que: 'confirmo_pulsos' };
  const conLatido = C.textoConexionCobro(ahora - 4 * 60000, tec, ahora);
  assert.equal(conLatido.origen, 'esp32');
  assert.equal(conLatido.txt, 'En línea');
  assert.equal(C.ultimaActividadDe(tec, ahora).txt, 'Última actividad hace 45 min');
  const viejo = C.textoConexionCobro({ seconds: Math.floor((ahora - 3 * 3600000) / 1000), nanoseconds: 0 }, tec, ahora);
  assert.equal(viejo.origen, 'esp32');
  assert.equal(viejo.txt, 'Sin conexión hace 3 h');
  const respaldo = C.textoConexionCobro(null, tec, ahora);
  assert.equal(respaldo.origen, 'actividad');
  assert.equal(respaldo.txt, 'Última actividad hace 45 min');
  assert.equal(respaldo.que, 'la máquina confirmó los pulsos');
  const point = { ultimo_contacto_ms: ahora - 10000, en_linea: true, umbral_s: 60, servidor_visto_ms: ahora - 5000 };
  assert.equal(C.textoConexionCobro(null, point, ahora).origen, 'tec');
  assert.equal(C.textoConexionCobro(null, point, ahora).clave, 'en_linea');
  assert.equal(C.textoConexionCobro(null, {}, ahora).txt, 'Sin datos de conexión');
});

test('notificaciones: avisos según la máquina y WhatsApp en formato internacional', () => {
  const ev = m => C.eventosNotif(m).map(e => e.k);
  assert.deepEqual(ev({ id: 'VENDING-1' }), ['venta', 'resumen_dia', 'cobro_conexion', 'pago_sin_entrega']);
  assert.deepEqual(ev({ id: 'HIELO-X', tipo: 'hielo' }), ['venta', 'resumen_dia', 'maquina_conexion', 'maquina_falla', 'stock_bajo', 'tanda_lenta', 'bolsas_bajas']);
  assert.equal(ev({ id: 'VENDING-2', tipo: 'hielo' }).length, 9);                 // cobro aparte + placa: todos
  assert.deepEqual(C.normalizarWhatsapp('+54 9 341 123-4567'), { ok: true, numero: '5493411234567' });
  assert.deepEqual(C.normalizarWhatsapp(''), { ok: true, numero: '' });
  assert.equal(C.normalizarWhatsapp('0341 15 1234567').ok, false);
  assert.equal(C.normalizarWhatsapp('543411234567').ok, false);                  // falta el 9
});

test('precios del QR: mismas reglas que el backend', () => {
  const P = { p200: 2000, p400: 3000, p500: 4000, p700: 5000 };
  const ok = C.validarPreciosQr(P, 1000);
  assert.equal(ok.ok, true); assert.deepEqual(ok.detalle.p200, { pulsos: 2, sobran: 0 });
  assert.deepEqual(C.validarPreciosQr({ ...P, p200: 2500 }, 1000).detalle.p200, { pulsos: 2, sobran: 500 });
  assert.match(C.validarPreciosQr({ ...P, p200: 2050 }, 1000).error, /múltiplo de \$100/);
  assert.match(C.validarPreciosQr({ ...P, p200: 500 }, 1000).error, /0 pulsos/);
  assert.match(C.validarPreciosQr({ ...P, p700: 200000 }, 1000).error, /200 pulsos/);
  assert.match(C.validarPreciosQr({ ...P, p400: null }, 1000).error, /Falta el precio de 4 kg/);
  assert.equal(C.validarPreciosQr(P, 0).ok, false);
});
test('torta de costos: una sola porción, porciones en cero y vacía', async () => {
  const { torta } = await import('../graficos.js');
  const una = torta([{ nombre: 'Electricidad', valor: 500, txt: 'x', clase: 's1' }, { nombre: 'Bolsas', valor: 0, txt: 'sin dato', clase: 's2' }], { centro: '$ 500' });
  assert.ok(una.includes('<circle'));                       // una sola porción = anillo completo
  assert.ok(una.includes('Bolsas · <b>0 %'));               // la que vale cero sigue en la leyenda
  const tres = torta([{ nombre: 'A', valor: 1, txt: '', clase: 's1' }, { nombre: 'B', valor: 1, txt: '', clase: 's2' }, { nombre: 'C', valor: 2, txt: '', clase: 's3' }]);
  assert.equal((tres.match(/<path /g) || []).length, 3);
  assert.ok(tres.includes('C · <b>50 %'));
  assert.ok(torta([{ nombre: 'A', valor: 0, txt: '', clase: 's1' }]).includes('vacio'));
});
test('stock: fabrica solo conectada, falta hielo = 0 al aparecer y desde ahí suma, lleno = 100 %', () => {
  const H = 3600000, t = AR('2026-12-04T06:00:00'), M = 'HIELO-X';
  const par = { capacidad_kg: 100, produccion_kg_h: 10, derretimiento_kg_h: 0, derretimiento_kg_h_c: null, ubicacion: null };
  const ev = (ms, codigo) => ({ maquina_id: M, ms, codigo });
  const es = (ms, o) => ({ maquina_id: M, ms, encendida: true, venta_detenida: false, fabricando: false, lleno: false, falta_hielo: false, ...o });
  // desenchufada: con el último evento «fabricando», sin el corte contaba 4 h de marcha
  const eventos = [ev(t, '061'), ev(t + 60000, '041')];
  const cortes = [{ maquina_id: M, sistema: 'maquina', desde_ms: t + H, hasta_ms: t + 3 * H }];
  const p = C.produccion(eventos, t, t + 4 * H, t + 4 * H, { cortes });
  assert.equal(Math.round(p.tot.marcha / 60000), 4 * 60 - 1 - 120);
  assert.equal(p.tot.sin_conexion, 2 * H);
  assert.equal(C.produccion(eventos, t, t + 4 * H, t + 4 * H).tot.sin_conexion, 0);
  // falta hielo prendido 2 h fabricando 10 kg/h: arranca en 0 y suma desde el aviso (22/12); lleno = 100 aunque el modelo no llegue
  const estados = [es(t, { falta_hielo: true, fabricando: true }), es(t + 2 * H, { fabricando: true }), es(t + 4 * H, { lleno: true }), es(t + 5 * H, { fabricando: true })];
  const st = C.stockHielo(par, eventos, [], t, t + 6 * H, t + 6 * H, null, null, { estados });
  const en = h => Math.round(C.stockEn(st.serieCompleta, t + h * H));
  assert.equal(en(0), 0); assert.equal(en(1), 10); assert.equal(en(2), 20); assert.equal(en(3), 30); assert.equal(en(4), 100); assert.equal(en(4.5), 100); assert.equal(en(5.5), 100);
  // aviso de lleno = 100 y, parada, se derrite (2 kg/h): a la hora 98
  const stD = C.stockHielo({ ...par, derretimiento_kg_h: 2 }, eventos, [], t, t + 5 * H, t + 5 * H, null, null, { estados: estados.slice(0, 3) });
  assert.equal(Math.round(C.stockEn(stD.serieCompleta, t + 4 * H)), 100); assert.equal(Math.round(stD.actual.kg), 98);
  // un corte corto (10 min) no suma mientras no responde, pero el stock se sigue sabiendo
  const st2 = C.stockHielo(par, eventos, [], t, t + 4 * H, t + 4 * H, null, null, { estados: estados.slice(0, 2), cortes: [{ desde_ms: t + 2.5 * H, hasta_ms: t + 2.5 * H + 10 * 60000 }] });
  assert.equal(Math.round(st2.actual.kg), 38);
  // uno de más de 15 min: durante el corte no se sabe; al volver, estimación incierta
  const st2b = C.stockHielo(par, eventos, [], t, t + 3 * H, t + 3 * H, null, null, { estados: estados.slice(0, 2), cortes: [{ desde_ms: t + 2.5 * H, hasta_ms: t + 3.5 * H }] });
  assert.equal(st2b.actual.kg, null); assert.equal(st2b.actual.desconocido, true);
  const st2c = C.stockHielo(par, eventos, [], t, t + 4 * H, t + 4 * H, null, null, { estados: estados.slice(0, 2), cortes: [{ desde_ms: t + 2.5 * H, hasta_ms: t + 3.5 * H }] });
  assert.equal(st2c.actual.incierto, true); assert.ok(st2c.actual.kg != null);
  // el estado leído ahora: falta hielo prendido = 0 (antes se ignoraba)
  const st3 = C.stockHielo(par, [ev(t, '051')], [], t, t + 3 * H, t + 3 * H, { ms: t + H, lleno: false, vacio: true });
  assert.equal(st3.actual.kg, 0); assert.equal(st3.actual.falta, true);
  assert.equal(C.estadoProduccionDeEstado(es(0, { encendida: false, fabricando: true })), 'falla');
  assert.equal(C.estadoProduccionDeEstado(es(0, {})), 'parada');
});
test('después de una falla, el tiempo sin fabricar sigue siendo esa falla', () => {
  const H = 3600000, M = 60000, t = AR('2026-12-01T13:42:00');
  const evs = [
    { ms: t - 2 * H, codigo: '041', txt: 'Fabricando hielo' },
    { ms: t, codigo: '121', txt: 'Protección por alta presión' },
    { ms: t + 45 * M, codigo: '041', txt: 'Fabricando hielo' },
  ];
  const estados = [
    { ms: t - 2 * H, encendida: true, fabricando: true, lleno: false },
    { ms: t + M, encendida: true, fabricando: false, lleno: false },
    { ms: t + 20 * M, encendida: true, fabricando: false, lleno: false },
    { ms: t + 45 * M, encendida: true, fabricando: true, lleno: false },
  ];
  const p = C.produccion(evs, t - 2 * H, t + H, t + H, { estados });
  assert.deepEqual(p.tramos.map(x => x.estado), ['marcha', 'falla', 'marcha']);
  assert.equal(p.tot.falla, 45 * M);
  assert.equal(p.tot.parada, 0);
  assert.match(p.tramos[1].motivo, /alta presión/i);
  assert.equal(p.actual, 'marcha');
  // sin fabricar, sin falla previa: sigue siendo parada genérica
  const solo = C.produccion([{ ms: t, codigo: '041', txt: 'Fabricando hielo' }], t, t + H, t + H, {
    estados: [{ ms: t + 10 * M, encendida: true, fabricando: false, lleno: false }],
  });
  assert.equal(solo.tramos.at(-1).estado, 'parada');
  // si después de la falla el depósito queda lleno, eso sí es reposo
  const lleno = C.produccion(evs.slice(0, 2), t - 2 * H, t + H, t + H, {
    estados: [{ ms: t + 10 * M, encendida: true, fabricando: false, lleno: true }],
  });
  assert.equal(lleno.tramos.at(-1).estado, 'lleno');
  assert.equal(C.estadoTrasCambio('falla', 'parada'), 'falla');
  assert.equal(C.estadoTrasCambio('marcha', 'parada'), 'parada');
});

test('reconexiones (04/12): cuenta 24 h y 7 días, corta / larga según el umbral, y no tocan producción ni stock', () => {
  const H = 3600000, ahora = 20 * C.DIA;
  const rec = (h, min) => ({ maquina_id: 'M', ms: ahora - h * H, origen: 'reconexion', sin_respuesta_ms: min == null ? null : min * 60000 });
  const est = [rec(1, 1), rec(5, 30), rec(30, 2), rec(200, null), { ...rec(2, 1), maquina_id: 'OTRA' },
    { maquina_id: 'M', ms: ahora - 10 * H, origen: 'estado', encendida: true, fabricando: true, lleno: false, falta_hielo: false }];
  const r = C.resumenReconexiones(est, 'M', ahora);
  assert.equal(r.lista.length, 4); assert.equal(r.n24, 2); assert.equal(r.n7, 3); assert.equal(r.largas7, 1);
  assert.deepEqual(r.lista.map(e => e.tipo), ['corta', 'larga', 'corta', 'primera']);
  const p1 = C.produccion([], ahora - 12 * H, ahora, ahora, { estados: est.filter(e => e.maquina_id === 'M') });
  const p2 = C.produccion([], ahora - 12 * H, ahora, ahora, { estados: est.filter(e => e.maquina_id === 'M' && e.origen === 'estado') });
  assert.deepEqual(p1.tot, p2.tot);
});

test('deduplicar avisos: mismo tipo en menos de 5 min queda el primero; tipos distintos no se unen', () => {
  const t0 = AR('2026-12-05T06:34:00');
  const xs = [
    { ms: t0, tipo: 'lleno', origen: 'evento' },
    { ms: t0 + 60000, tipo: 'lleno', origen: 'estado' },
    { ms: t0 + 4 * 60000, tipo: 'vacio', origen: 'evento' },
    { ms: t0 + 6 * 60000, tipo: 'lleno', origen: 'evento' },
  ];
  const d = C.deduplicarAvisos(xs);
  assert.equal(d.length, 3);
  assert.equal(d[0].ms, t0);
  assert.equal(d[0].origen, 'evento');
  assert.equal(d[1].tipo, 'vacio');
  assert.equal(d[2].ms, t0 + 6 * 60000);           // 6 min después: otro aviso
  const juntos = C.deduplicarAvisos([
    { ms: t0, tipo: 'vacio', origen: 'evento' },
    { ms: t0 + 60000, tipo: 'vacio', origen: 'estado' },
  ]);
  assert.equal(juntos.length, 1);
  assert.equal(juntos[0].origen, 'evento');
  assert.equal(C.DEDUP_AVISOS_MS, 5 * 60000);
});

test('avisos de depósito lleno del 05/12: el evento y el estado un minuto después cuentan como uno (2 avisos, 18 kg de error promedio)', () => {
  // Caso de Cristián (05/12): «Depósito lleno» a las 06:34 y 10:59, y un minuto después «Depósito lleno (estado)».
  // Sin unificar: 4 avisos y 9 kg de promedio (36, 0, 0, 0). Con unificar: 2 avisos y 18 kg (36 y 0).
  const par = C.parametrosStock({ stock: { capacidad_kg: 100, produccion_kg_dia: 136 * 24, derretimiento_kg_h: 0 } });
  const ev = (ms, codigo) => ({ ms, codigo });
  const es = (ms, o) => ({ ms, encendida: true, fabricando: false, lleno: false, falta_hielo: false, ...o });
  const tVacio = AR('2026-12-05T05:34:00');
  const t634 = AR('2026-12-05T06:34:00');
  const t635 = AR('2026-12-05T06:35:00');
  const t1059 = AR('2026-12-05T10:59:00');
  const t1100 = AR('2026-12-05T11:00:00');
  const desde = AR('2026-12-05T00:00:00'), hasta = AR('2026-12-06T00:00:00'), ahora = AR('2026-12-05T12:00:00');
  const brutos = [
    { ms: t634, tipo: 'lleno', origen: 'evento' },
    { ms: t635, tipo: 'lleno', origen: 'estado' },
    { ms: t1059, tipo: 'lleno', origen: 'evento' },
    { ms: t1100, tipo: 'lleno', origen: 'estado' },
  ];
  const unicos = C.deduplicarAvisos(brutos);
  assert.equal(unicos.length, 2);
  assert.deepEqual(unicos.map(a => [C.fechaHoraTxt(a.ms), a.origen]), [['05/12/2026 06:34', 'evento'], ['05/12/2026 10:59', 'evento']]);

  const eventos = [ev(tVacio, '061'), ev(tVacio, '041'), ev(t634, '051'), ev(t1059, '051')];
  const estados = [es(t635, { lleno: true }), es(t1100, { lleno: true })];
  const st = C.stockHielo(par, eventos, [], desde, hasta, ahora, null, null, { estados });
  assert.equal(st.correcciones.length, 2);
  assert.equal(st.correcciones[0].tipo, 'lleno');
  assert.equal(st.correcciones[0].origen, 'evento');
  assert.equal(st.correcciones[0].ms, t634);
  assert.ok(Math.abs(st.correcciones[0].error - 36) < 1e-6, String(st.correcciones[0].error));
  assert.equal(st.correcciones[1].ms, t1059);
  assert.ok(Math.abs(st.correcciones[1].error - 0) < 1e-6, String(st.correcciones[1].error));
  const mae = st.correcciones.reduce((s, c) => s + Math.abs(c.error), 0) / st.correcciones.length;
  assert.ok(Math.abs(mae - 18) < 1e-6, String(mae));
  // el modelo se ajusta en el primer aviso, no otra vez un minuto después
  assert.equal(st.ancla.ms, t1059);
  assert.equal(st.ancla.origen, 'evento');
});

test('a igual instante queda el evento, y dos eventos del mismo ms no se invierten', () => {
  const t = AR('2026-12-05T06:34:00');
  const par = C.parametrosStock({ stock: { capacidad_kg: 100, produccion_kg_dia: 0, derretimiento_kg_h: 0 } });
  const mismo = C.stockHielo(par, [{ ms: t, codigo: '051' }], [], t, t + 60000, t + 60000, null, null, {
    estados: [{ ms: t, encendida: true, fabricando: false, lleno: true, falta_hielo: false }],
  });
  assert.equal(mismo.ancla.origen, 'evento');
  assert.equal(mismo.ancla.tipo, 'lleno');
  // 061 y después 051 en el mismo ms: se conserva el orden de llegada y queda el lleno
  const dos = C.stockHielo(par, [{ ms: t, codigo: '061' }, { ms: t, codigo: '051' }], [], t, t + 60000, t + 60000);
  assert.equal(dos.ancla.tipo, 'lleno');
  assert.equal(dos.ancla.kg, 100);
});

test('tabla de producción: sin intervalos es la curva de referencia tomada a 20 °C', () => {
  const par = C.parametrosStock({ stock: { produccion_kg_dia: 480 } });
  assert.equal(par.produccion_kg_h, 20);
  const t = C.tablaProduccion(par, [], [], Date.now(), null);
  assert.equal(t.intervalos, 0);
  assert.equal(t.conTemp, false);
  assert.equal(t.bandas.length, 8);
  assert.ok(t.bandas.every(b => b.origen === 'estimado' && b.detalle === 'sin datos · estimado' && b.horas === 0));
  const b20 = t.bandas.find(b => b.desde === 20);
  // centro 22,5 °C: 20 × (1 − 0,012 × 2,5) = 19,4
  assert.ok(Math.abs(b20.kgH - 19.4) < 1e-6, String(b20.kgH));
  assert.equal(t.kFuente, 'cargado');
  assert.equal(C.curvaProduccion(20, 20, 20), 20);
  assert.ok(Math.abs(C.curvaProduccion(70, 20, 10) - 4) < 1e-9);    // tope: 40 % del ancla
  assert.ok(Math.abs(C.curvaProduccion(-30, 20, 10) - 16) < 1e-9);  // tope: 160 % del ancla
  assert.equal(C.bandaProduccion(t, 22).desde, 20);
  assert.equal(C.bandaProduccion(t, -5).desde, 0);
  assert.equal(C.bandaProduccion(t, 40).desde, 35);
  assert.equal(C.produccionEn(null, () => 22, 0, par), 20);
  assert.equal(C.produccionEn(t, () => null, 0, par), 20);
  assert.ok(Math.abs(C.produccionEn(t, () => 22, 0, par) - 19.4) < 1e-6);
  assert.equal(C.parametrosConTabla(par, t), par);   // sin datos, el derretimiento sigue siendo el cargado
});

// Máquina simulada: fabrica 20 kg/h a 18 °C y derrite 0,05 kg por hora por °C. Ciclos de 6 h:
// lleno → (parada 3 h, vende 10 kg) → fabrica → lleno. Y de vez en cuando se vacía y se llena desde 0.
function simulada({ ciclos = 14, P = 20, k = 0.05, T = 18, C0 = 80 } = {}) {
  const H = 3600000, t0 = Date.UTC(2026, 11, 1, 3, 0, 0);
  const eventos = [], ventas = [];
  let t = t0;
  eventos.push({ ms: t, codigo: '051' });
  for (let i = 0; i < ciclos; i++) {
    if (i % 4 === 3) {                                   // se vende todo: falta hielo y llenado desde 0
      const vende = C0 - k * T * 1;                     // en 1 h se va todo (lo vendido + lo derretido)
      ventas.push({ kg: vende, kg_origen: 'maquina', fecha_ms: t + 0.5 * H, estado_pago: 'aprobado', prueba: false });
      t += H; eventos.push({ ms: t, codigo: '061' });
      eventos.push({ ms: t + 60000, codigo: '041' });
      const horas = C0 / (P - k * T);                   // fabrica sin ventas hasta llenar
      t += 60000 + horas * H; eventos.push({ ms: t, codigo: '051' });
      continue;
    }
    const parada = 3, vende = 10;
    ventas.push({ kg: vende, kg_origen: 'maquina', fecha_ms: t + H, estado_pago: 'aprobado', prueba: false });
    const baja = vende + k * T * parada;
    t += parada * H; eventos.push({ ms: t, codigo: '041' });
    const horas = baja / (P - k * T);
    t += horas * H; eventos.push({ ms: t, codigo: '051' });
  }
  return { eventos, ventas, ahora: t + 60000, temp: () => T, H };
}

// La simulada de arriba fabrica de corrido (sin tandas): estas dos pruebas usan la tabla por tramos
// (y derrite lo mismo fabricando que parada)
const sinTandas = fn => conAjuste({ minCiclos: 1e9, derretimientoMarcha: 1 }, fn);
test('tabla de producción: aprende los kg/h y el derretimiento con los intervalos entre avisos', sinTandas(() => {
  const sim = simulada({ ciclos: 28 });
  // cargada un 17 % por debajo de la real (400 kg/día = 16,7 kg/h a 20 °C) y sin derretimiento por grado cargado
  const par = C.parametrosStock({ stock: { capacidad_kg: 80, produccion_kg_dia: 400, derretimiento_kg_h: 0.5 } });
  const filas = C.intervalosProduccion(par, sim.eventos, sim.ventas, sim.ahora, sim.temp);
  assert.equal(filas.length, 35);                     // 28 ciclos; los 7 que se vacían son 2 intervalos (lleno → vacío → lleno)
  const t = C.tablaProduccion(par, sim.eventos, sim.ventas, sim.ahora, sim.temp);
  const b15 = t.bandas.find(b => b.desde === 15);
  assert.equal(b15.origen, 'medido');
  // con 43 h fabricando se va casi hasta la real (20); la curva cargada lo frena un poco a propósito,
  // para que con pocos datos no salgan valores absurdos
  assert.ok(b15.kgH > 19.3 && b15.kgH < 20.3, 'kg/h ' + b15.kgH);
  assert.ok(Math.abs(b15.tMedia - 18) < 1e-6);
  assert.equal(t.kFuente, 'datos');
  assert.ok(Math.abs(t.k - 0.05) < 0.012, 'k ' + t.k);
  assert.ok(t.errorMedio < 1, 'error ' + t.errorMedio);
  // con la cargada igual a la real, la aprende casi exacta
  const bien = C.tablaProduccion(C.parametrosStock({ stock: { capacidad_kg: 80, produccion_kg_dia: 480, derretimiento_kg_h: 0.5 } }), sim.eventos, sim.ventas, sim.ahora, sim.temp);
  assert.ok(Math.abs(bien.bandas[3].kgH - 20) < 0.3, 'kg/h ' + bien.bandas[3].kgH);
  assert.ok(Math.abs(bien.k - 0.05) < 0.005, 'k ' + bien.k);
  // un tramo sin horas sigue la forma de la curva: más calor, menos producción
  assert.equal(t.bandas.find(b => b.desde === 30).origen, 'estimado');
  assert.ok(t.bandas.find(b => b.desde === 30).kgH < b15.kgH);
  const pm = C.parametrosConTabla(par, t);
  assert.equal(pm.derretimiento_kg_h_c, t.k);
  assert.equal(pm.fuente.derretimiento_kg_h_c, 'datos');
  // con pocos intervalos el derretimiento por grado sigue siendo el cargado
  const pocos = C.tablaProduccion({ ...par, derretimiento_kg_h_c: 0.04 }, sim.eventos.slice(0, 7), sim.ventas, sim.eventos[6].ms + 1, sim.temp);
  assert.ok(pocos.intervalos < C.AJUSTE_PROD.minIntervalosK);
  assert.equal(pocos.kFuente, 'cargado'); assert.equal(pocos.k, 0.04);
}));

test('tabla de producción: un intervalo raro pesa poco, uno con hueco no entra y uno con un cobro que la máquina no registró sí', sinTandas(() => {
  const sim = simulada();
  const par = C.parametrosStock({ stock: { capacidad_kg: 80, produccion_kg_dia: 480, derretimiento_kg_h: 0.5 } });
  const base = C.tablaProduccion(par, sim.eventos, sim.ventas, sim.ahora, sim.temp);
  // una venta de 60 kg que nunca existió en un ciclo: ese intervalo no cierra y casi no mueve la tabla
  const raro = [...sim.ventas, { kg: 60, kg_origen: 'maquina', fecha_ms: sim.eventos[1].ms - 1000, estado_pago: 'aprobado', prueba: false }];
  const t = C.tablaProduccion(par, sim.eventos, raro, sim.ahora, sim.temp);
  assert.equal(t.raros, 1);
  assert.ok(Math.abs(t.bandas[3].kgH - base.bandas[3].kgH) < 1.5, t.bandas[3].kgH + ' contra ' + base.bandas[3].kgH);
  // un corte de 20 min en el primer intervalo: ese no se usa
  const ex = { cortes: [{ desde_ms: sim.eventos[0].ms + 600000, hasta_ms: sim.eventos[0].ms + 600000 + 20 * 60000 }] };
  assert.equal(C.intervalosProduccion(par, sim.eventos, sim.ventas, sim.ahora, sim.temp, ex).length, 16);
  // una venta cobrada que la máquina no registró: no salió hielo (13/12), el intervalo se usa igual…
  const cat = { kg: 3, kg_origen: 'catalogo', fecha_ms: sim.eventos[0].ms + 2 * 3600000, estado_pago: 'aprobado', prueba: false };
  assert.equal(C.intervalosProduccion(par, sim.eventos, [...sim.ventas, cat], sim.ahora, sim.temp).length, 17);
  // (como era antes: no se sabía cuánto salió y el intervalo no se usaba)
  assert.equal(C.intervalosProduccion(par, sim.eventos, [...sim.ventas, cat], sim.ahora, sim.temp, { ignorarSinRegistro: false }).length, 16);
  // …pero si a menos de 5 min hay una pesada, es la misma venta registrada dos veces
  const doble = { ...cat, fecha_ms: sim.ventas[0].fecha_ms + 60000 };
  assert.equal(C.intervalosProduccion(par, sim.eventos, [...sim.ventas, doble], sim.ahora, sim.temp).length, 17);
}));

// ---------- «Falta hielo» (22/12): 0 al aparecer, suma tandas desde ahí ----------
const casoFalta = ({ estados, eventos = [], ventas = [], horas = 3, kg = 6 }) => {
  const H = 3600000, t = AR('2026-12-20T10:00:00');
  const par = { capacidad_kg: 75, produccion_kg_h: 18, derretimiento_kg_h: 0, derretimiento_kg_h_c: null, ubicacion: null };
  const es = ([min, o]) => ({ ms: t + min * 60000, encendida: true, fabricando: true, lleno: false, falta_hielo: false, ...o });
  const st = C.stockHielo(par, [{ ms: t - H, codigo: '051' }, ...eventos.map(([min, codigo]) => ({ ms: t + min * 60000, codigo }))],
    ventas.map(([min, k]) => ({ kg: k, kg_origen: 'maquina', fecha_ms: t + min * 60000, estado_pago: 'aprobado', prueba: false })), t - H, t + horas * H, t + horas * H, null, () => 20,
    { estados: estados.map(es), tablaProduccion: { tanda: { kg, minutos: () => 20 } } });
  return { st, en: min => C.stockEn(st.serieCompleta, t + min * 60000) };
};
test('falta hielo: suma las tandas con el aviso prendido y los 061 repetidos no vuelven a 0', () => {
  // como la 07 el 20/12 a las 20:26: el aviso se repite a los 18 min y se apaga al caer la segunda tanda
  const { st, en } = casoFalta({ eventos: [[0, '041'], [0, '061'], [21, '061']], estados: [[1, { falta_hielo: true }], [41, {}]], horas: 1 });
  assert.equal(en(0.5), 0); assert.equal(en(20.5), 6); assert.equal(en(25), 6); assert.equal(en(42), 12);
  assert.equal(st.correcciones.filter(c => c.tipo === 'vacio').length, 1);
  assert.ok(st.actual.kg > 17.9);
});
test('falta hielo que no se apaga con más de 4 tandas: el hielo no está cayendo, queda en 0 hasta que se apague', () => {
  const { st, en } = casoFalta({ eventos: [[0, '041'], [0, '061']], estados: [[1, { falta_hielo: true }], [301, {}]], horas: 6 });
  assert.equal(en(45), 12); assert.equal(en(65), 18); assert.equal(en(85), 24); assert.equal(en(105), 0); assert.equal(en(299), 0);
  assert.equal(Math.round(st.actual.kg), 12 + 6);
});
test('la venta que vacía el depósito, anotada una fracción de segundo después del aviso, no deja el balance en negativo', () => {
  const { st } = casoFalta({ eventos: [[0, '041'], [0, '061'], [70, '061']], ventas: [[-30, 71], [0.136 / 60, 4], [65, 4]], estados: [[1, { falta_hielo: true }], [41, {}], [71, { falta_hielo: true }]], horas: 1.2 });
  const v = st.correcciones.filter(c => c.tipo === 'vacio');
  assert.equal(v.length, 2);
  assert.ok(Math.abs(v[0].error) < 1e-6, 'primer aviso ' + v[0].error);
  assert.ok(Math.abs(v[1].error - 14) < 1e-6, 'segundo aviso ' + v[1].error);     // 3 tandas desde el aviso menos los 4 kg de las 11:05; los 4 del primer aviso no cuentan
  const H = 3600000, t = AR('2026-12-20T10:00:00');
  assert.equal(C.momentoVenta(t + 136, [t]), t); assert.equal(C.momentoVenta(t + 3000, [t]), t + 3000);
});

test('falta hielo que se repite sin ventas: el hielo que cayó sigue contando (la 07 el 25/12 a las 13:26)', () => {
  // el aviso se apaga a los 41 min y la máquina manda otro 061 en ese momento; recién después se vende
  const base = { eventos: [[0, '041'], [0, '061'], [41.1, '061']], estados: [[1, { falta_hielo: true }], [41, {}]], horas: 1.4 };
  const sin = casoFalta({ ...base, ventas: [[2, 4], [70, 8]] });        // la de los 2 min sale del resto que quedaba
  assert.equal(sin.en(42), 12); assert.equal(sin.st.correcciones.filter(c => c.tipo === 'vacio').length, 1);
  assert.equal(sin.en(69), 18); assert.equal(sin.en(71), 10);
  // con una venta de por medio el aviso sí es nuevo: vuelve a 0
  const con = casoFalta({ ...base, ventas: [[25, 4]] });
  assert.equal(con.en(42), 0); assert.equal(con.st.correcciones.filter(c => c.tipo === 'vacio').length, 2);
  // un cobro sin peso también cuenta como venta: ante la duda se le cree a la máquina
  const H = 3600000, t = AR('2026-12-20T10:00:00'), av = v => C.avisosDeposito({ capacidad_kg: 75 }, [{ ms: t, codigo: '061' }, { ms: t + H, codigo: '061' }], t + 2 * H, null, { ventas: v }).avisos.map(a => !!a.repetido);
  assert.deepEqual(av([]), [false, true]);
  assert.deepEqual(av([{ fecha_ms: t + H / 2, estado_pago: 'aprobado', prueba: false }]), [false, false]);
  // si se llenó en el medio, el siguiente «Falta hielo» es otro
  assert.deepEqual(C.avisosDeposito({ capacidad_kg: 75 }, [{ ms: t, codigo: '061' }, { ms: t + H, codigo: '051' }, { ms: t + 2 * H, codigo: '061' }], t + 3 * H, null, { ventas: [] }).avisos.map(a => !!a.repetido), [false, false, false]);
});

test('derretimiento: fabricando se derrite 3 veces más que parada, solo con temperatura', () => {
  const H = 3600000, t = AR('2026-12-20T10:00:00'), T = () => 25;
  const par = C.parametrosStock({ stock: { capacidad_kg: 75, derretimiento_kg_h: 1, derretimiento_kg_h_c: 0.04, ciudad: 'Rosario', lat: -32.95, lon: -60.66 } });
  assert.equal(C.AJUSTE_PROD.derretimientoMarcha, 3);
  assert.ok(Math.abs(C.derretimientoEn(par, T, t) - 1) < 1e-9); assert.ok(Math.abs(C.derretimientoEn(par, T, t, true) - 3) < 1e-9);
  assert.equal(C.derretimientoEn(par, null, t, true), 1);              // el fijo es un respaldo: no se multiplica
  assert.equal(C.derretimientoEn(par, () => null, t, true), 1);
  // 1 h desde lleno sin que caiga ninguna tanda (tarda 2 h): fabricando se va el triple que parada
  const tabla = { tanda: { kg: 6, minutos: () => 120 } }, base = { ms: t, encendida: true, fabricando: false, lleno: true, falta_hielo: false };
  const kg = fabricando => C.stockHielo(par, [{ ms: t, codigo: '051' }, ...(fabricando ? [{ ms: t + 1, codigo: '041' }] : [])], [], t, t + H, t + H, null, T, { estados: fabricando ? [base, { ...base, ms: t + 1, fabricando: true, lleno: false }] : [base], tablaProduccion: tabla });
  const parada = kg(false), marcha = kg(true);
  assert.ok(Math.abs(parada.actual.kg - 75 * Math.exp(-1 / 75)) < 0.01, 'parada ' + parada.actual.kg);
  assert.ok(Math.abs(marcha.actual.kg - 75 * Math.exp(-3 / 75)) < 0.05, 'fabricando ' + marcha.actual.kg);
  assert.ok(Math.abs(marcha.actual.derretimiento_kg_h - 3) < 1e-9); assert.ok(Math.abs(parada.actual.derretimiento_kg_h - 1) < 1e-9);
  // el control de tandas usa el mismo: una protección en medio de la corrida cuenta como parada
  const st = { serieCompleta: [{ ms: t, kg: 75 }], tramos: [{ desde: t, hasta: t + H / 2, estado: 'marcha' }, { desde: t + H / 2, hasta: t + H, estado: 'falla' }] };
  assert.ok(Math.abs(C.derretidoCorrida(par, st, T, t, t + H) - 2) < 1e-9);
});

// Máquina por tandas (13/12): cada tanda hace siempre 6 kg y tarda 20 min a 20 °C + 0,2 min por grado; derrite 0,05 kg/h por °C parada
// y el triple fabricando.
// Arranca cuando faltan 5 kg (se derritió o se vendió; mientras hace la tanda se va cerca de 1 kg más) y sigue tanda tras tanda hasta llenar. 10 días, con días y noches.
function porTandas({ dias = 10, kg = 6, k = 0.05, Cap = 80 } = {}) {
  const M = 60000, H = 3600000, t0 = Date.UTC(2026, 11, 1, 3, 0, 0);
  const temp = ms => 20 + 9 * Math.sin(2 * Math.PI * Math.floor((ms - t0) / H) / 24);
  const minutos = T => 20 + 0.2 * (T - 20);
  const eventos = [{ ms: t0, codigo: '051' }], ventas = [];
  let S = Cap, marcha = false, falta = 0;
  for (let t = t0; t < t0 + dias * 24 * H; t += M) {
    const T = temp(t);
    S -= k * T * (marcha ? C.AJUSTE_PROD.derretimientoMarcha : 1) / 60;
    if (!marcha && (t - t0) % (9 * H) === 5 * H) { S -= 12; ventas.push({ kg: 12, kg_origen: 'maquina', fecha_ms: t, estado_pago: 'aprobado', prueba: false }); }
    if (!marcha && S <= Cap - kg + 1) { marcha = true; falta = minutos(T); eventos.push({ ms: t, codigo: '041' }); }
    else if (marcha) {
      falta -= 1;
      if (falta <= 0) { S += kg; if (S >= Cap - 1) { marcha = false; S = Math.min(S, Cap); eventos.push({ ms: t + M, codigo: '051' }); } else falta = minutos(T); }
    }
  }
  return { eventos, ventas, temp, ahora: t0 + dias * 24 * H, H, minutos };
}

test('tandas: kg fijos por tanda, la duración cambia con la temperatura, el stock sube en escalones', () => {
  const sim = porTandas();
  const ciclos = C.ciclosProduccion(sim.eventos, sim.temp, {}, sim.ahora);
  assert.ok(ciclos.length > 30, 'ciclos ' + ciclos.length);
  assert.ok(ciclos.some(c => c.tandas >= 2));                   // las ventas de 12 kg piden dos o tres tandas seguidas
  const cur = C.curvaCiclos(ciclos);
  assert.ok(Math.abs(cur.a - 20) < 1.5, 'a ' + cur.a);
  assert.ok(Math.abs(cur.b - 0.2) < 0.12, 'b ' + cur.b);
  const par = C.parametrosStock({ stock: { capacidad_kg: 80, produccion_kg_dia: 400, derretimiento_kg_h: 1 } });
  const t = C.tablaProduccion(par, sim.eventos, sim.ventas, sim.ahora, sim.temp);
  assert.ok(t.tanda, 'usa tandas');
  assert.ok(Math.abs(t.tanda.kg - 6) < 0.6, 'kg por tanda ' + t.tanda.kg);
  assert.ok(Math.abs(t.k - 0.05) < 0.012, 'k ' + t.k);
  // a 20 °C: 6 kg cada 20 min = 18 kg/h; con más calor la tanda tarda más y rinde menos por hora
  assert.ok(Math.abs(C.produccionEn(t, () => 20, 0, par) - 60 * t.tanda.kg / t.tanda.minutos(20)) < 1e-9);
  assert.ok(t.bandas[7].kgH < t.bandas[0].kgH);
  // el stock: en marcha sube de a 6 kg (escalón), no en línea; y al avisar «lleno» el error es chico
  const st = C.stockHielo(C.parametrosConTabla(par, t), sim.eventos, sim.ventas, sim.ahora - 2 * 24 * sim.H, sim.ahora, sim.ahora, null, sim.temp, { tablaProduccion: t });
  const sc = st.serieCompleta;
  const saltos = sc.filter((p, i) => i && sc[i - 1].ms === p.ms && p.kg - sc[i - 1].kg > 5);
  assert.ok(saltos.length > 10, 'escalones ' + saltos.length);
  const mae = st.correcciones.reduce((a, c) => a + Math.abs(c.error), 0) / st.correcciones.length;
  assert.ok(mae < 2, 'error medio ' + mae);
  // kilos por tanda cargados (pesados o de otra máquina igual): quedan fijos; los datos solos se muestran aparte
  const parF = C.parametrosStock({ stock: { capacidad_kg: 80, produccion_kg_dia: 400, derretimiento_kg_h: 1, kg_tanda: 5.5 } });
  assert.equal(parF.fuente.kg_tanda, 'cargado');
  const tf = C.tablaProduccion(parF, sim.eventos, sim.ventas, sim.ahora, sim.temp);
  assert.ok(Math.abs(tf.tanda.kg - 5.5) < 1e-3, 'fijo ' + tf.tanda.kg);
  assert.equal(tf.tanda.fuente, 'cargado');
  assert.ok(Math.abs(tf.tanda.kgDatos - 6) < 0.6, 'datos ' + tf.tanda.kgDatos);
  assert.equal(C.parametrosConTabla(parF, tf).kg_tanda, 5.5);
  assert.equal(C.parametrosConTabla(par, t).fuente.kg_tanda, 'datos');
  assert.equal(C.parametrosStock({ stock: {} }).fuente.kg_tanda, 'por_defecto');
  assert.equal(C.parametrosStock({ stock: {} }).kg_tanda, 6.1);
});

test('huecos: apagada o sin conexión más de 15 min; un corte con eventos de la máquina no cuenta', () => {
  const t = AR('2026-12-09T20:00:00'), M = 60000;
  const cortes = [{ desde_ms: t, hasta_ms: t + 10 * M }, { desde_ms: t + 10 * M, hasta_ms: t + 20 * M }, { desde_ms: t + 60 * M, hasta_ms: t + 70 * M }];
  const estados = [{ ms: t + 100 * M, encendida: false }, { ms: t + 110 * M, encendida: false }, { ms: t + 130 * M, encendida: true }, { ms: t + 90 * M, origen: 'reconexion', sin_respuesta_ms: 1 }];
  const hs = C.huecosStock({ cortes, estados }, t + 200 * M);
  // los dos primeros se tocan: 20 min juntos → hueco · el de 10 min suelto no · apagada 30 min → hueco
  assert.deepEqual(hs.map(h => [Math.round((h.desde - t) / M), Math.round((h.hasta - t) / M), h.motivo]), [[0, 20, 'sin_conexion'], [100, 130, 'apagada']]);
  // un corte abierto llega hasta ahora
  assert.equal(C.huecosStock({ cortes: [{ desde_ms: t, hasta_ms: null }] }, t + 16 * M)[0].hasta, t + 16 * M);
  // la 03 «no respondía al servidor» pero siguió mandando avisos: ese corte no cuenta
  const largo = { desde_ms: t, hasta_ms: t + 48 * 60 * M };
  assert.equal(C.cortesSinActividad([largo], [{ ms: t + 5 * 60 * M, codigo: '051' }], []).length, 0);
  assert.equal(C.cortesSinActividad([largo], [], [{ fecha_ms: t + 60 * M, kg_origen: 'maquina' }]).length, 0);
  assert.equal(C.cortesSinActividad([largo], [{ ms: t - M, codigo: '051' }], [{ fecha_ms: t + 60 * M, kg_origen: 'catalogo' }]).length, 1);
});

test('stock con hueco: sin dato durante el corte; al volver, estimación incierta si no hubo ventas sin registro', () => {
  const H = 3600000, M = 60000, t = AR('2026-12-07T06:00:00');
  const par = { capacidad_kg: 80, produccion_kg_h: 20, derretimiento_kg_h: 1, derretimiento_kg_h_c: null, ubicacion: null };
  const venta = ms => ({ kg: 4, kg_origen: 'maquina', fecha_ms: ms, estado_pago: 'aprobado', prueba: false });
  const eventos = [{ ms: t, codigo: '051' }, { ms: t + 6 * H, codigo: '051' }];
  const cortes = [{ desde_ms: t + 2 * H, hasta_ms: t + 4 * H }];
  // en el medio del hueco la máquina no responde: sigue sin dato
  const stHueco = C.stockHielo(par, eventos.slice(0, 1), [venta(t + H)], t, t + 3 * H, t + 3 * H, null, null, { cortes });
  assert.equal(stHueco.actual.kg, null); assert.equal(stHueco.actual.desconocido, true);
  assert.equal(stHueco.actual.hueco.motivo, 'sin_conexion');
  assert.equal(Math.round(C.stockEn(stHueco.serieCompleta, t + 2 * H - M)), 80 - 4 - 2);
  assert.equal(C.stockEn(stHueco.serieCompleta, t + 2.5 * H), null);
  // al volver, sin ventas que la máquina no pesó: estimación incierta (la venta pesada del corte sí se descuenta)
  const st = C.stockHielo(par, eventos.slice(0, 1), [venta(t + H), venta(t + 3 * H)], t, t + 5 * H, t + 5 * H, null, null, { cortes });
  assert.equal(st.actual.desconocido, undefined); assert.equal(st.actual.incierto, true);
  assert.ok(st.actual.kg != null && st.actual.kg < 80);
  assert.equal(C.stockEn(st.serieCompleta, t + 3 * H), null);
  assert.ok(C.stockEn(st.serieCompleta, t + 4.5 * H) != null);
  // venta cobrada que la máquina no registró durante el corte: sigue sin dato hasta el aviso
  const cat = { kg: 3, kg_origen: 'catalogo', fecha_ms: t + 3 * H, estado_pago: 'aprobado', prueba: false };
  const stSin = C.stockHielo(par, eventos.slice(0, 1), [venta(t + H), cat], t, t + 5 * H, t + 5 * H, null, null, { cortes });
  assert.equal(stSin.actual.kg, null); assert.equal(stSin.actual.desconocido, true);
  // vuelve a saberse con el próximo «lleno», y ese aviso no cuenta como error del modelo
  const st2 = C.stockHielo(par, eventos, [venta(t + H), venta(t + 3 * H)], t, t + 7 * H, t + 7 * H, null, null, { cortes });
  assert.equal(st2.correcciones.length, 0);
  assert.equal(Math.round(st2.actual.kg), 79);
  assert.equal(st2.actual.incierto, false);
  assert.equal(st2.ancla.ms, t + 6 * H);
  assert.deepEqual(st2.sinDato.map(u => [u.desde, u.hasta]), [[t + 2 * H, t + 4 * H]]);
  // un aviso en el medio del hueco no alcanza: al volver, estimación incierta
  const st3 = C.stockHielo(par, [eventos[0], { ms: t + 3 * H, codigo: '051' }], [], t, t + 5 * H, t + 5 * H, null, null, { cortes });
  assert.equal(st3.actual.incierto, true); assert.ok(st3.actual.kg != null);
  // si vuelve diciendo «Falta hielo», el depósito está en 0: eso sí se sabe
  const estados = [{ ms: t + 2 * H + M, encendida: true, falta_hielo: true, fabricando: false, lleno: false }];
  const st4 = C.stockHielo(par, eventos.slice(0, 1), [], t, t + 5 * H, t + 5 * H, null, null, { cortes, estados });
  assert.equal(st4.actual.kg, 0); assert.equal(st4.actual.falta, true);
  // apagada (estado) más de 15 min: durante el corte sin dato; al volver, estimación incierta
  const ap = [{ ms: t + H, encendida: false }, { ms: t + 1.5 * H, encendida: true, fabricando: false, lleno: false, falta_hielo: false }];
  assert.equal(C.stockHielo(par, eventos.slice(0, 1), [], t, t + 1.3 * H, t + 1.3 * H, null, null, { estados: ap }).actual.kg, null);
  const stAp = C.stockHielo(par, eventos.slice(0, 1), [], t, t + 2 * H, t + 2 * H, null, null, { estados: ap });
  assert.equal(stAp.actual.incierto, true); assert.ok(stAp.actual.kg != null);
});

test('derretimiento según el hielo que hay: lleno derrite lo cargado, a la mitad la mitad, vacío nada', () => {
  const H = 3600000, t = AR('2026-12-10T06:00:00');
  const par = { capacidad_kg: 80, produccion_kg_h: 20, derretimiento_kg_h: 2, derretimiento_kg_h_c: null, ubicacion: null };
  const st = C.stockHielo(par, [{ ms: t, codigo: '051' }], [], t, t + 5 * H, t + 5 * H);
  // parada 5 h desde lleno: 80 × e^(−2/80 × 5) = 70,6 (con el fijo serían 70)
  assert.ok(Math.abs(st.actual.kg - 80 * Math.exp(-0.125)) < 0.05, String(st.actual.kg));   // de a 10 min: casi exacto
  // con 40 kg (vendió 40 al arrancar) se derrite la mitad por hora
  const v = { kg: 40, kg_origen: 'maquina', fecha_ms: t + 1000, estado_pago: 'aprobado', prueba: false };
  const st2 = C.stockHielo(par, [{ ms: t, codigo: '051' }], [v], t, t + 5 * H, t + 5 * H);
  assert.ok(Math.abs(st2.actual.kg - 40 * Math.exp(-0.125 * (5 * H - 1000) / (5 * H))) < 0.05, String(st2.actual.kg));
  assert.ok(st2.balance.derretido < st.balance.derretido / 2 + 0.01);
  // con el fijo (como antes) bajaría 10 kg en los dos casos
  assert.ok(Math.abs(C.stockHielo(par, [{ ms: t, codigo: '051' }], [], t, t + 5 * H, t + 5 * H, null, null, { derretimientoProporcional: false }).actual.kg - 70) < 1e-9);
});

test('stock: usa la tabla de cada hora según la temperatura', () => {
  const t0 = Date.UTC(2026, 11, 1, 15, 0, 0), H = 3600000;
  const par = C.parametrosStock({ stock: { capacidad_kg: 100, produccion_kg_dia: 480, derretimiento_kg_h: 0 } });
  // dos horas seguidas en tramos distintos: 22 °C → 20 kg/h y 32 °C → 10 kg/h
  const bandas = [];
  for (let d = 0; d < 40; d += 5) bandas.push({ desde: d, hasta: d + 5, kgH: d < 25 ? 20 : 10, origen: 'medido' });
  const ev2 = [{ ms: t0, codigo: '061' }, { ms: t0, codigo: '041' }];
  const st = C.stockHielo(par, ev2, [], t0, t0 + 2 * H, t0 + 2 * H, null, ms => ms < t0 + H ? 22 : 32, { tablaProduccion: { bandas } });
  assert.equal(st.conTabla, true);
  assert.ok(Math.abs(st.actual.kg - 30) < 1e-6, String(st.actual.kg));
  assert.ok(Math.abs(st.balance.producido - 30) < 1e-9);
});

test('temperatura horaria: el archivo histórico y el pronóstico se unen, y el pronóstico pisa el solape', () => {
  const h0 = 1796180400, h1 = h0 + 3600, h2 = h0 + 7200;
  const archivo = C.tempHoraDesdeOpenMeteo({ hourly: { time: [h0, h1], temperature_2m: [10, 11] } });
  const pronostico = C.tempHoraDesdeOpenMeteo({ hourly: { time: [h1, h2], temperature_2m: [21, 22] } });
  const u = C.combinarTemps([archivo, pronostico]);
  assert.equal(u.temp(h0 * 1000 + 1000), 10);
  assert.equal(u.temp(h1 * 1000 + 1000), 21);
  assert.equal(u.temp(h2 * 1000), 22);
  assert.equal(u.desde, h0 * 1000);
  assert.equal(u.temp((h0 - 3600) * 1000), null);
});

test('tandas lentas: duración esperada según la temperatura, más una de margen', () => {
  const M = 60000, t = AR('2026-12-10T10:00:00'), par = { capacidad_kg: 75, derretimiento_kg_h: 0, derretimiento_kg_h_c: null, ubicacion: null };
  const tabla = { tanda: { kg: 6, minutos: () => 18, minutos20: 18 } };
  const temp = () => 20;
  // faltaban 20 kg → 4 tandas; a 18 min, con una de margen: 90 min. 80 min está bien; 100 min, lenta
  const st = (marchaMin, kgArranque, abierta = false) => ({ sinAncla: false, serieCompleta: [{ ms: t - 60 * M, kg: kgArranque }, { ms: t + 1e9, kg: kgArranque }],
    tramos: [{ desde: t - 60 * M, hasta: t, estado: 'lleno' }, { desde: t, hasta: t + marchaMin * M, estado: 'marcha' }, ...(abierta ? [] : [{ desde: t + marchaMin * M, hasta: t + 1e9, estado: 'lleno' }])] });
  let c = C.controlTandas(par, st(80, 55), [], tabla, t + 200 * M, temp);
  assert.equal(c.corridas.length, 1); assert.equal(c.corridas[0].necesarias, 4); assert.equal(c.lentas.length, 0);
  assert.equal(C.controlTandas(par, st(100, 55), [], tabla, t + 200 * M, temp).lentas.length, 1);
  // casi lleno (faltaban 3 kg): 1 tanda + 1 de margen = 36 min. 34 min está bien; 70 min, lenta
  assert.equal(C.controlTandas(par, st(34, 72), [], tabla, t + 200 * M, temp).lentas.length, 0);
  c = C.controlTandas(par, st(70, 72), [], tabla, t + 200 * M, temp);
  assert.equal(c.lentas.length, 1); assert.equal(c.lentas[0].termina, 'lleno');
  // sigue fabricando hace 61 min: lenta y abierta
  c = C.controlTandas(par, st(61, 72, true), [], tabla, t + 61 * M, temp);
  assert.ok(c.actual && c.actual.abierta && c.actual.lenta);
  // una venta pesada en el medio suma tandas
  const v = { kg: 12, kg_origen: 'maquina', fecha_ms: t + 5 * M, estado_pago: 'aprobado', prueba: false };
  assert.equal(C.controlTandas(par, st(70, 72), [v], tabla, t + 200 * M, temp).lentas.length, 0);
  // una venta de prueba no suma tandas
  const vp = { ...v, prueba: true };
  assert.equal(C.controlTandas(par, st(70, 72), [vp], tabla, t + 200 * M, temp).lentas.length, 1);
  // sin tabla por tandas no se controla
  assert.equal(C.controlTandas(par, st(70, 72), [], { tanda: null }, t + 200 * M, temp).corridas.length, 0);
  // sin temperatura, el respaldo sigue siendo 30 min
  assert.equal(C.controlTandas(par, st(70, 72), [], tabla, t + 200 * M).lentas.length, 1);
  assert.equal(C.minutosTandaEsperados(tabla, temp, t), 18);
  assert.equal(C.minutosTandaEsperados({ tanda: { kg: 6 } }, null, t), 30);
});
