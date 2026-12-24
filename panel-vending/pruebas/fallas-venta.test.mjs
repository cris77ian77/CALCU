// Fallas del sistema de ventas: 171 balanza, 071 bolsas, 081 aire de empaque. 021 no entra.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../calculos.js';
import { linea } from '../graficos.js';

const AR = txt => Date.parse(txt + '-03:00');
const H = 3600000, M = 60000;

test('clasifica 171, 071 y 081 como falla de venta; 021 y las de fabricación no', () => {
  assert.equal(C.esFallaVenta({ codigo: '171' }), true);
  assert.equal(C.esFallaVenta({ codigo: '071' }), true);
  assert.equal(C.esFallaVenta({ codigo: '081' }), true);
  assert.equal(C.esFallaVenta({ codigo: '021' }), false);
  assert.equal(C.esFallaVenta({ codigo: '061' }), false);
  assert.equal(C.esFallaVenta({ codigo: '121' }), false);
  assert.equal(C.esFallaVenta({ codigo: '041' }), false);
  assert.equal(C.txtEvento({ codigo: '171' }), 'Falla de la balanza');
  assert.equal(C.txtEvento({ codigo: '171', txt: '' }), 'Falla de la balanza');
  assert.equal(C.txtEvento({ codigo: '071', txt: 'Faltan bolsas o falla de bolsa' }), 'Faltan bolsas o falla de bolsa');
  assert.equal(C.NIVEL_EVENTO.venta, 'Falla venta');
});

test('081, 071 y 171 no cortan la fabricación ni el stock', () => {
  assert.equal(C.estadoProduccionDeEvento('081'), null);
  assert.equal(C.estadoProduccionDeEvento('071'), null);
  assert.equal(C.estadoProduccionDeEvento('171'), null);
  assert.equal(C.estadoProduccionDeEvento('021'), null);
  assert.equal(C.estadoProduccionDeEvento('121'), 'falla');
  const t = AR('2026-12-20T10:00:00');
  const evs = [
    { ms: t, codigo: '041', txt: 'Fabricando hielo' },
    { ms: t + 20 * M, codigo: '171', txt: 'Falla de la balanza' },
    { ms: t + 40 * M, codigo: '081', txt: 'Falta presión de aire (empaque)' },
    { ms: t + 50 * M, codigo: '071', txt: 'Faltan bolsas o falla de bolsa' },
    { ms: t + 70 * M, codigo: '051', txt: 'Depósito de hielo lleno' },
  ];
  const p = C.produccion(evs, t, t + 2 * H, t + 2 * H);
  assert.deepEqual(p.tramos.map(x => x.estado), ['marcha', 'lleno']);
  assert.equal(p.tot.falla, 0);
  assert.equal(p.tot.marcha, 70 * M);
  const par = { capacidad_kg: 75, produccion_kg_h: 18, derretimiento_kg_h: 0, derretimiento_kg_h_c: null, ubicacion: null };
  const st = C.stockHielo(par, [{ ms: t, codigo: '061' }, ...evs], [], t, t + 2 * H, t + 2 * H);
  assert.ok(st.actual.kg > 10, String(st.actual.kg));
  assert.equal(st.tramos.some(x => x.estado === 'falla'), false);
});

test('tramos de falla de venta desde vending_estados, con cierre', () => {
  const t = AR('2026-12-21T08:00:00');
  const estados = [
    { ms: t, origen: 'estado', fabricando: true, falla_balanza: false, falta_bolsas: false, falta_aire_empaque: false },
    { ms: t + H, origen: 'estado', fabricando: true, falla_balanza: true, falta_bolsas: false, falta_aire_empaque: false },
    { ms: t + 3 * H, origen: 'estado', fabricando: true, falla_balanza: false, falta_bolsas: false, falta_aire_empaque: false },
  ];
  const tr = C.tramosFallaVenta([], t, t + 4 * H, t + 4 * H, { estados });
  assert.equal(tr.length, 1);
  assert.equal(tr[0].desde, t + H);
  assert.equal(tr[0].hasta, t + 3 * H);
  assert.deepEqual(tr[0].fallas, ['falla_balanza']);
  assert.equal(tr[0].txt, 'Falla de la balanza');
});

test('sin cierre, el estado actual mantiene la falla de venta hasta ahora', () => {
  const t = AR('2026-12-21T08:00:00'), ahora = t + 5 * H;
  const estados = [
    { ms: t + H, origen: 'estado', fabricando: true, falta_aire_empaque: true, falla_balanza: false, falta_bolsas: false },
  ];
  const abierto = C.tramosFallaVenta([], t, ahora, ahora, {
    estados, estadoActual: { ms: ahora - M, valores: { S8: 1, S7: 0, S17: 0 } },
  });
  assert.equal(abierto.length, 1);
  assert.equal(abierto[0].desde, t + H);
  assert.equal(abierto[0].hasta, ahora);
  assert.deepEqual(abierto[0].fallas, ['falta_aire_empaque']);
  const cerrado = C.tramosFallaVenta([], t, ahora, ahora, {
    estados, estadoActual: { ms: t + 4 * H, valores: { S8: 0, S7: 0, S17: 0 } },
  });
  assert.equal(cerrado.length, 1);
  assert.equal(cerrado[0].hasta, t + 4 * H);
});

test('fallback a eventos 171/071/081 si no hay estado posterior; 021 no arma tramo', () => {
  const t = AR('2026-12-22T09:00:00'), ahora = t + 3 * H;
  const evs = [
    { ms: t + 10 * M, codigo: '021', txt: 'Venta detenida' },
    { ms: t + 10 * M, codigo: '061', txt: 'Falta hielo' },
    { ms: t + 30 * M, codigo: '171' },
    { ms: t + 90 * M, codigo: '071', nivel: 'aviso' },
  ];
  const sigue = C.tramosFallaVenta(evs, t, ahora, ahora, { estadoActual: { ms: ahora, valores: { S17: 1, S7: 0, S8: 0 } } });
  assert.equal(sigue.length, 1);
  assert.equal(sigue[0].desde, t + 30 * M);
  assert.equal(sigue[0].hasta, ahora);
  assert.ok(sigue[0].fallas.includes('falla_balanza'));
  const yaPaso = C.tramosFallaVenta(evs, t, ahora, ahora, { estadoActual: { ms: ahora, valores: { S17: 0, S7: 0, S8: 0 } } });
  assert.equal(yaPaso.length, 0);
  const solo021 = C.tramosFallaVenta(evs.slice(0, 2), t, ahora, ahora, { estadoActual: { ms: ahora, valores: { S2: 1 } } });
  assert.equal(solo021.length, 0);
});

test('documentos viejos sin booleanos no inventan un cierre; dos fallas juntas se nombran', () => {
  const t = AR('2026-12-22T12:00:00'), ahora = t + 2 * H;
  const estadosViejos = [{ ms: t + 20 * M, origen: 'estado', fabricando: true, lleno: false, falta_hielo: false }];
  const tr = C.tramosFallaVenta([{ ms: t + 10 * M, codigo: '081' }], t, ahora, ahora, {
    estados: estadosViejos, estadoActual: { ms: ahora, valores: { S8: 1 } },
  });
  assert.equal(tr.length, 1);
  assert.equal(tr[0].desde, t + 10 * M);
  assert.equal(tr[0].hasta, ahora);
  const juntos = C.tramosFallaVenta([], t, ahora, ahora, {
    estados: [
      { ms: t, falla_balanza: true, falta_bolsas: true, falta_aire_empaque: false },
      { ms: t + H, falla_balanza: false, falta_bolsas: false, falta_aire_empaque: false },
    ],
  });
  assert.equal(juntos.length, 1);
  assert.deepEqual(juntos[0].fallas, ['falla_balanza', 'falta_bolsas']);
  assert.match(juntos[0].txt, /balanza/);
  assert.match(juntos[0].txt, /bolsas/);
});

test('la falla de venta no cambia los tramos de fabricación', () => {
  const t = AR('2026-12-22T14:00:00');
  const evs = [
    { ms: t, codigo: '041', txt: 'Fabricando hielo' },
    { ms: t + H, codigo: '171', txt: 'Falla de la balanza' },
    { ms: t + 2 * H, codigo: '051', txt: 'Depósito de hielo lleno' },
  ];
  const estados = [
    { ms: t, origen: 'estado', encendida: true, fabricando: true, lleno: false, falla_balanza: false },
    { ms: t + H, origen: 'estado', encendida: true, fabricando: true, lleno: false, falla_balanza: true },
    { ms: t + 2 * H, origen: 'estado', encendida: true, fabricando: false, lleno: true, falla_balanza: true },
  ];
  const p = C.produccion(evs, t, t + 3 * H, t + 3 * H, { estados });
  assert.deepEqual(p.tramos.map(x => x.estado), ['marcha', 'lleno']);
  const venta = C.tramosFallaVenta(evs, t, t + 3 * H, t + 3 * H, { estados, estadoActual: { ms: t + 3 * H, valores: { S17: 1 } } });
  assert.equal(venta.length, 1);
  assert.equal(venta[0].desde, t + H);
  assert.equal(venta[0].hasta, t + 3 * H);
});

test('el gráfico de stock dibuja la franja bordó y el panel 3.34.0 la nombra', () => {
  const desde = AR('2026-12-20T00:00:00'), hasta = AR('2026-12-20T06:00:00');
  const html = linea({
    serie: [{ ms: desde, kg: 40 }, { ms: hasta, kg: 36 }],
    desde, hasta, max: 75,
    bandas: [
      { desde, hasta, clase: 'marcha' },
      { desde: desde + 2 * H, hasta: desde + 4 * H, clase: 'falla_venta' },
    ],
  });
  assert.match(html, /bnd marcha/);
  assert.match(html, /bnd falla_venta/);
  assert.match(html, /falla_venta_franja/);
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(app, /VERSION_PANEL = '3\.34\.0'/);
  assert.match(app, /Falla venta|falla de venta|h-venta/);
  assert.match(app, /tramosFallaVenta/);
  assert.match(app, /Falla de venta \(balanza, bolsas o aire de empaque\)/);
  assert.match(css, /--bordo: #881337/);
  assert.match(css, /\.h-venta/);
  assert.match(css, /falla_venta_franja/);
});
