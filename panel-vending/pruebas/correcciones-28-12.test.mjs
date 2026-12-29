import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../calculos.js';
import { nombreCanal, nombreProducto, tipoCanal } from '../nombre-canal.js';
import { nubeFallos, dispersion, tendencia, calor, linea } from '../graficos.js';
import { generarDemo } from '../demo.js';
// Correcciones pedidas por Cristian el 28/12/2026 (3.36.0).
const AR = s => Date.parse(s + '-03:00'), M = 60000, H = 60 * M;
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
// configuración real de las ICE-450: los canales a granel 3 y 4 vienen con selección 0
const ice = { hielo: { config: { ph1: [1, 1, 0, 0, 0, 0], canales: [['2.00', '3000.00'], ['4.00', '5000.00'], ['5.00', '5000.00'], ['7.00', '6000.00'], ['0.10', '1.00'], ['0.10', '1.00']]
  .map(([cantidad, precio], i) => ({ canal: i + 1, cantidad, precio, seleccion: i < 2 ? 1 : 0 })) } } };

test('canales 3 y 4 con producto cargado están en uso a granel; los de fábrica siguen sin uso', () => {
  assert.deepEqual(ice.hielo.config.canales.map(tipoCanal), [1, 1, 2, 2, 0, 0]);
  assert.equal(nombreCanal(ice, 3, 'tecnico'), '5 kg a granel (canal 3)');
  assert.equal(nombreCanal(ice, 4), '7 kg a granel');
  assert.match(nombreCanal(ice, 5, 'tecnico'), /sin uso/);
  assert.equal(tipoCanal({ canal: 3, cantidad: '5.00', precio: '5000.00' }), 0);   // sin dato de selección no se supone nada
});
test('un solo nombre por producto, lo cobre el QR o lo anote la máquina', () => {
  const qr = { producto_id: '2', producto: '4 kg', producto_detalle: 'En bolsa', tipo_venta: 'bolsa', kg: 4, canal: '2' };
  const maq = { producto_id: '2', producto: 'Hielo en bolsa', producto_detalle: 'Canal 2', tipo_venta: 'bolsa', kg: 4, kg_origen: 'maquina', canal: '2' };
  assert.equal(nombreProducto(ice, qr), '4 kg embolsado');
  assert.equal(nombreProducto(ice, maq), '4 kg embolsado');
  assert.equal(nombreProducto(ice, { ...maq, kg: 3.91 }), '4 kg embolsado');        // lo que pesó la balanza no cambia el producto
  assert.equal(nombreProducto(ice, { producto: '7 kg', tipo_venta: 'sin_dato', kg: 7 }), '7 kg a granel');
  assert.equal(nombreProducto(ice, { producto: '2 kg', tipo_venta: 'sin_dato', kg: 2 }), '2 kg embolsado');
  assert.equal(nombreProducto(ice, { producto: 'QR por importe', producto_detalle: '', tipo_venta: 'sin_dato', kg: null }), 'QR por importe');
  assert.equal(nombreProducto({}, { producto: 'Hielo a granel', producto_detalle: 'Canal 7', tipo_venta: 'granel', kg: 0.1, kg_origen: 'maquina', canal: '7' }), '0,1 kg a granel');
  const v = { producto_nombre: '4 kg embolsado', producto_id: '2', producto: '4 kg', maquina_id: 'A' };
  assert.equal(C.claveProducto(v), '4 kg embolsado');
  assert.equal(C.pasaFiltros(v, { producto: '4 kg embolsado' }, {}), true);
  assert.equal(C.pasaFiltros(v, { producto: '2 kg embolsado' }, {}), false);
  assert.doesNotMatch(app, /textoDetalle/);
});
test('reinicio sin respuesta: se confirma por lo que pasó después', () => {
  const t = AR('2026-12-28T10:00:00'), cmd = { maquina_id: 'A', accion: 'control', dato: '3', ms: t, estado: 'sin_respuesta' };
  const est = (min, x) => ({ maquina_id: 'A', ms: t + min * M, origen: 'estado', fabricando: true, falla_balanza: false, falta_bolsas: false, falta_aire_empaque: false, ...x });
  const rec = { maquina_id: 'A', ms: t + M, origen: 'reconexion' }, antes = est(-30, { falla_balanza: true });
  const ok = C.efectoReinicio(cmd, [antes, rec, est(2)]);
  assert.equal(ok.ok, true); assert.equal(ok.sigue, undefined); assert.match(ok.txt, /volvió sin falla de la balanza/i);
  const sigue = C.efectoReinicio(cmd, [antes, rec, est(2, { falla_balanza: true })]);
  assert.equal(sigue.sigue, true); assert.match(sigue.txt, /sigue con/);
  assert.match(C.efectoReinicio(cmd, [rec]).txt, /volvió a conectarse/);
  assert.equal(C.efectoReinicio(cmd, [antes]), null);                                       // no pasó nada: sigue «no confirmó»
  assert.equal(C.efectoReinicio(cmd, [antes, { ...rec, ms: t + 30 * M }]), null);           // reconexión de media hora después: no es de esa orden
  assert.equal(C.efectoReinicio(cmd, [antes, { ...rec, maquina_id: 'B' }]), null);
  assert.equal(C.efectoReinicio({ ...cmd, dato: '4' }, [antes, rec, est(2)]), null);        // solo reinicios
  assert.equal(C.efectoReinicio({ ...cmd, estado: 'ok' }, [antes, rec]), null);
  assert.match(app, /Confirmado por el resultado/);
});
test('fallas: un tipo por código, con color propio en claro y en oscuro, y baja presión dice de agua', () => {
  assert.deepEqual(['121', '131', '101', '111', '091', '171', '071', '081', '010', 121].map(codigo => C.tipoFalla({ codigo })),
    ['alta', 'agua', 'carga', 'carga', 'fabricacion', 'balanza', 'bolsas', 'otra', 'otra', 'alta']);
  assert.equal(C.txtEvento({ codigo: '131', txt: 'Protección por baja presión' }), 'Baja presión de agua');
  assert.equal(C.txtEvento({ codigo: '121', txt: 'Protección por alta presión' }), 'Protección por alta presión');
  assert.equal(C.nombreClaro('Baja presión de agua'), 'Baja presión de agua');
  for (const { k } of C.TIPOS_FALLA) {
    assert.equal(html.match(new RegExp(`--f-${k}: #`, 'g')).length, 2, k);
    assert.match(html, new RegExp(`\\.f-${k} \\{ --fc`));
  }
  const t = AR('2026-12-20T10:00:00');
  const p = C.produccion([{ ms: t, codigo: '041' }, { ms: t + H, codigo: '131', txt: 'Protección por baja presión' }, { ms: t + 2 * H, codigo: '041' }, { ms: t + 3 * H, codigo: '121' }], t, t + 4 * H, t + 4 * H, {});
  assert.deepEqual(p.tramos.map(x => [x.estado, x.falla]), [['marcha', undefined], ['falla', 'agua'], ['marcha', undefined], ['falla', 'alta']]);
  const pts = C.puntosFallosHorario([{ ms: t, nivel: 'falla', codigo: '131' }, { ms: t, nivel: 'aviso', codigo: '071' }], () => 25);
  assert.deepEqual(pts.map(x => x.tipo), ['agua', 'bolsas']);
  assert.match(nubeFallos(pts.map(x => ({ ...x, T: 25 }))), /pt falla f-agua/);
  assert.match(linea({ serie: [{ ms: t, kg: 1 }, { ms: t + H, kg: 2 }], desde: t, hasta: t + H, max: 5, bandas: [{ desde: t, hasta: t + H, clase: 'falla_venta f-balanza' }] }), /falla_venta_franja f-balanza/);
  assert.match(app, /data-tipo-falla/);
});
test('tendencia: el valor de la recta sale en cada punto y en todo el gráfico', () => {
  const puntos = [20, 25, 30, 35].map((x, i) => ({ x, y: 10 + i * 5, dia: 0 }));
  const t = tendencia(puntos);
  assert.ok(Math.abs(t.b - 1) < 1e-9 && Math.abs(t.en(30) - 20) < 1e-9);
  assert.equal(tendencia(puntos.slice(0, 2)), null);
  const s = dispersion(puntos, { fmtTip: (p, v) => 'tend ' + v, fmtTend: (x, y) => 'a ' + x + ' da ' + y });
  assert.match(s, /data-tip="tend 20"/); assert.match(s, /data-tip="a 30\.5 da 20\.5"/);
});
test('mapa de calor día por día: cada día del período, con ventas o sin ventas', () => {
  const d = AR('2026-12-24T00:00:00');
  const m = C.mapaCalorDias([{ fecha_ms: d + 11 * H, monto: 5000 }, { fecha_ms: d + 11.5 * H, monto: 3000 }, { fecha_ms: d + 50 * H, monto: 1 }], d, d + 3 * 24 * H);
  assert.equal(m.dias.length, 3);
  assert.deepEqual([m.grid[0][11].ventas, m.grid[0][11].monto, m.grid[2][2].ventas], [2, 8000, 1]);
  assert.ok(m.grid[1].every(c => c.ventas === 0));
  assert.equal(C.feriadoFijo(d + 24 * H), 'Navidad'); assert.equal(C.feriadoFijo(d), '');
  const s = calor(m.grid, ['Jue 24/12', 'Vie 25/12', 'Sáb 26/12'], { porDia: true, prefijo: 'dia', fmtTip: () => 'x' });
  assert.match(s, /calor-dias/); assert.match(s, /data-det="dia:0:11"/);
});
test('costos: la bolsa de 4 kg con lo cobrado de verdad, su electricidad y la bolsa', () => {
  const t = AR('2026-12-20T00:00:00'), m = { id: 'A', tipo: 'hielo', costos: { precio_kwh: 200, costo_bolsa: 400, kw_fabricando: 2, kw_espera: 0 } };
  const v = (kg, monto, i) => ({ id: 'v' + i, maquina_id: 'A', kg, kg_origen: 'maquina', bolsas: 1, tipo_venta: 'bolsa', monto, fecha_ms: t + (i + 1) * H, estado_pago: 'aprobado', origen: 'pukuicloud' });
  const ventas = [v(4, 5000, 0), v(3.95, 4000, 1), v(2, 3000, 2)];
  const c = C.costosHielo(m, ventas, [{ ms: t - H, codigo: '041' }], t, t + 10 * H, t + 10 * H);
  assert.equal(c.porBolsa4.ventas, 2); assert.equal(c.porBolsa4.precio, 4500); assert.equal(c.porBolsa4.bolsa, 400);
  assert.ok(c.porBolsa4.elec > 0);
  assert.ok(Math.abs(c.porBolsa4.costo - c.porBolsa4.elec - 400) < 1e-6);
});
test('monedas sin pago QR: se juntan las que vienen seguidas', () => {
  const t = AR('2026-12-28T11:06:00'), v = min => ({ id: 'm' + min, maquina_id: 'A', origen: 'pukuicloud', medio: 'monedas', monto: 5000, fecha_ms: t + min * M, estado_pago: 'aprobado' });
  const r = C.rachasMonedas([v(0), v(2), v(4), v(54), { ...v(1), medio: 'billetes' }]);
  assert.deepEqual(r.map(x => [x.n, x.monto, x.cadaMs]), [[1, 5000, null], [3, 15000, 2 * M]]);
});
test('la demo se parece a la 07 y el panel sacó lo que se pidió sacar', () => {
  const d = generarDemo(AR('2026-12-28T20:00:00')), m = d.maquinas['HIELO-DEMO03'];
  assert.deepEqual(m.hielo.config.canales.slice(0, 5).map(tipoCanal), [1, 1, 2, 2, 0]);
  const nombres = new Set(d.ventas.filter(v => v.maquina_id === m.id && !/puesta/i.test(v.id)).map(v => nombreProducto(m, v)));
  assert.deepEqual([...nombres].sort(), ['4 kg embolsado', '7 kg a granel']);
  assert.ok(d.comandos.some(c => C.efectoReinicio(c, d.estados)?.ok));
  assert.doesNotMatch(app, /pudieron perder por desconexión|C\.ventasPerdidas/);
  assert.match(html, /data-tab="cierres" hidden/);
  assert.match(app, /Ver datos de puesta en marcha/);
  assert.match(app, /Reconexiones de la placa de la máquina/);
});
