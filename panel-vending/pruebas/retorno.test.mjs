// node --test panel-vending/pruebas/retorno.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../calculos.js';

const AR = txt => Date.parse(txt + '-03:00');
const venta = (o) => ({ prueba: false, estado_pago: 'aprobado', monto: 2000, fecha_ms: 0, maquina_id: 'M1', ...o });
const oficial = (fecha, extra = {}) => ({
  precio_usd: 23500, tipo_cambio: 1585, tipo_cambio_fecha: fecha, tipo_cambio_fuente: C.TIPO_CAMBIO_FUENTE, ...extra,
});

test('el ritmo mensual promedia las ventas comerciales desde la instalación', () => {
  const inst = AR('2026-11-01T00:00:00');
  const ahora = inst + 10 * C.DIA;
  const maq = oficial('2026-11-01', { instalada_ms: inst });
  const ventas = [
    venta({ fecha_ms: inst - C.DIA, monto: 9000 }),                         // puesta en marcha, no entra
    venta({ fecha_ms: inst, monto: 3000 }),
    venta({ fecha_ms: inst + 5 * C.DIA, monto: 3000 }),
    venta({ fecha_ms: inst + 5 * C.DIA, monto: 8000, prueba: true }),       // cobro de prueba
    venta({ fecha_ms: inst + 5 * C.DIA, monto: 8000, estado_pago: 'pendiente' }),
    venta({ fecha_ms: ahora + 1000, monto: 8000 }),                         // todavía no ocurrió
  ];
  const roi = C.retorno(maq, ventas, ahora);
  assert.equal(roi.sinFechaInstalacion, false);
  assert.equal(roi.desde, inst);
  assert.equal(roi.dias, 10);
  assert.equal(roi.mensual, 18000);                                         // (3000+3000) / 10 días × 30
  assert.equal(roi.faltaTipoCambio, false);
});

test('sin fecha de instalación el promedio arranca en la primera venta comercial y lo dice', () => {
  const t0 = AR('2026-11-05T12:00:00');
  const ahora = t0 + 5 * C.DIA;
  const ventas = [
    venta({ fecha_ms: t0 + C.DIA, monto: 4000, prueba: true }),
    venta({ fecha_ms: t0, monto: 1000 }),
    venta({ fecha_ms: t0 + 2 * C.DIA, monto: 1000 }),
  ];
  const roi = C.retorno({ precio_usd: 23500 }, ventas, ahora);
  assert.equal(roi.sinFechaInstalacion, true);
  assert.equal(roi.desde, t0);
  assert.equal(roi.dias, 5);
  assert.equal(roi.mensual, 12000);                                         // 2000 / 5 × 30
  assert.equal(roi.faltaTipoCambio, true);
  assert.equal(roi.precioArs, null);
  assert.equal(roi.meses, null);
});

test('el precio es el contado en USD más IVA 10,5 %, pasado a pesos con el dólar oficial', () => {
  const inst = AR('2026-11-20T00:00:00');
  const ahora = inst + 30 * C.DIA;
  const roi = C.retorno(oficial('2026-11-20', { instalada_ms: inst }), [venta({ fecha_ms: inst, monto: 30000 })], ahora);
  assert.equal(C.IVA_MAQUINA, 0.105);
  assert.equal(roi.usdSinIva, 23500);
  assert.equal(roi.usdConIva, 25968);                                       // 23500 × 1,105
  assert.equal(roi.precioArs, 25968 * 1585);
  assert.equal(roi.oficial, true);
  assert.equal(roi.tcFechaMs, inst);
  assert.ok(Math.abs(roi.meses - roi.precioArs / roi.mensualExacto) < 1e-9);
});

test('sin precio de máquina, o con uno menor a 1.000 USD, se usa el contado de la MV-450', () => {
  const inst = AR('2026-11-01T00:00:00');
  const ventas = [venta({ fecha_ms: inst, monto: 1000 })];
  const ahora = inst + C.DIA;
  for (const precio_usd of [undefined, null, 0, 16, 999]) {
    const roi = C.retorno(oficial('2026-11-01', { instalada_ms: inst, precio_usd }), ventas, ahora);
    assert.equal(roi.precioLista, true, String(precio_usd));
    assert.equal(roi.usdSinIva, C.PRECIO_MV450_CONTADO_USD);
    assert.equal(roi.usdConIva, Math.round(23500 * 1.105));
  }
  const propio = C.retorno(oficial('2026-11-01', { instalada_ms: inst, precio_usd: 1000 }), ventas, ahora);
  assert.equal(propio.precioLista, false);
  assert.equal(propio.usdSinIva, 1000);
  assert.equal(propio.usdConIva, Math.round(1000 * 1.105));
});

test('sin dólar de ese día no hay cifra en pesos, aunque haya un tipo de cambio viejo', () => {
  const inst = AR('2026-11-20T00:00:00');
  const ahora = inst + 10 * C.DIA;
  const ventas = [venta({ fecha_ms: inst, monto: 5000 })];
  const legado = C.retorno({ precio_usd: 23500, tipo_cambio: 1450, instalada_ms: inst }, ventas, ahora);
  assert.equal(legado.faltaTipoCambio, true);
  assert.equal(legado.precioArs, null);
  assert.equal(legado.meses, null);
  assert.equal(legado.mensual > 0, true);
  assert.equal(legado.neto, false);
  assert.equal(C.mostrarRetorno(legado, { demo: false, admin: false }), false);
  assert.equal(C.mostrarRetorno(legado, { demo: false, admin: true }), true);
  assert.equal(C.mostrarRetorno(legado, { demo: true, admin: true }), false);
  const bajo = C.retorno(oficial('2026-11-20', { instalada_ms: inst, tipo_cambio: 50 }), ventas, ahora);
  assert.equal(bajo.faltaTipoCambio, true);
  assert.equal(bajo.precioArs, null);
});

test('por debajo de un mes no se redondea a 0 meses', () => {
  const inst = AR('2026-11-01T00:00:00');
  const ahora = inst + 10 * C.DIA;
  const roi = C.retorno(oficial('2026-11-01', { instalada_ms: inst }), [venta({ fecha_ms: inst + C.DIA, monto: 50_000_000 })], ahora);
  assert.ok(roi.meses > 0 && roi.meses < 1, String(roi.meses));
  assert.equal(C.mostrarRetorno(roi, { demo: false }), true);
  assert.equal(C.textoMeses(roi.meses), 'menos de 1 mes');
  assert.equal(C.textoMeses(0), 'menos de 1 mes');
  assert.equal(C.textoMeses(0.04), 'menos de 1 mes');
  assert.equal(C.textoMeses(2.04), '2,0 meses');
  assert.equal(C.textoMeses(11.96), '12,0 meses');
});

test('la cotización guardada corresponde a la instalación o a hasta 7 días antes', () => {
  const inst = C.diaDesdeTxt('2026-11-22');
  const base = { instalada_ms: inst, tipo_cambio: 1585, tipo_cambio_fuente: C.TIPO_CAMBIO_FUENTE };
  assert.equal(C.tipoCambioOficial({ ...base, tipo_cambio_fecha: '2026-11-22' }).fecha, '2026-11-22');
  assert.equal(C.tipoCambioOficial({ ...base, tipo_cambio_fecha: '2026-11-15' }).tipoCambio, 1585);
  assert.equal(C.tipoCambioOficial({ ...base, tipo_cambio_fecha: '2026-11-14' }), null);
  assert.equal(C.tipoCambioOficial({ instalada_ms: inst, tipo_cambio: 1450 }), null);
  assert.equal(C.tipoCambioManual({ ...base, tipo_cambio_fuente: C.TIPO_CAMBIO_MANUAL, tipo_cambio_fecha: '2026-11-22' }).oficial, false);
});

function respuesta(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test('dólar oficial: un día sin dato retrocede hasta el último con cotización', async () => {
  const llamadas = [];
  const fetchImpl = async (url) => {
    llamadas.push(url);
    if (url.endsWith('/2026/11/22')) return respuesta(404, { status: 404 });
    if (url.endsWith('/2026/11/21')) return respuesta(200, { casa: 'oficial', venta: null, fecha: '2026-11-21' });
    if (url.endsWith('/2026/11/20')) return respuesta(200, { casa: 'oficial', compra: 1535, venta: 1585, fecha: '2026-11-20' });
    return respuesta(404, {});
  };
  const r = await C.dolarOficial(C.diaDesdeTxt('2026-11-22'), fetchImpl);
  assert.equal(r.ok, true);
  assert.equal(r.tipo_cambio, 1585);
  assert.equal(r.tipo_cambio_fecha, '2026-11-20');
  assert.equal(r.tipo_cambio_fuente, 'Dólar oficial vendedor (argentinadatos.com)');
  assert.equal(r.diasAtras, 2);
  assert.deepEqual(llamadas.map(u => u.slice(-10)), ['2026/11/22', '2026/11/21', '2026/11/20']);
});

test('dólar oficial: una respuesta de otro día no se toma, y a los 7 días se corta', async () => {
  const llamadas = [];
  const fetchImpl = async (url) => {
    llamadas.push(url);
    const dia = url.slice(-10).replaceAll('/', '-');
    if (dia === '2026-11-22') return respuesta(200, { venta: 9999, fecha: '2026-11-20' });
    if (dia === '2026-11-15') return respuesta(200, { venta: 1500, fecha: '2026-11-15' });
    return respuesta(404, {});
  };
  const r = await C.dolarOficial(C.diaDesdeTxt('2026-11-22'), fetchImpl);
  assert.equal(r.tipo_cambio, 1500);
  assert.equal(r.tipo_cambio_fecha, '2026-11-15');
  assert.equal(llamadas.length, 8);
  assert.equal(llamadas.some(u => u.endsWith('/2026/11/14')), false);

  const ninguna = [];
  const vacio = await C.dolarOficial(C.diaDesdeTxt('2026-11-22'), async (url) => { ninguna.push(url); return respuesta(404, {}); });
  assert.equal(vacio.ok, false);
  assert.match(vacio.error, /7 días/);
  assert.equal(ninguna.length, 8);
  assert.equal(vacio.tipo_cambio, undefined);
});

test('dólar oficial: si la red falla no inventa un tipo de cambio ni sigue pidiendo', async () => {
  let n = 0;
  const r = await C.dolarOficial(C.diaDesdeTxt('2026-11-20'), async () => { n++; throw new Error('falló la red'); });
  assert.equal(r.ok, false);
  assert.equal(n, 1);
  assert.match(r.error, /No se pudo consultar el dólar oficial/);
  assert.equal(r.tipo_cambio, undefined);
});

function hielo(fecha, extra = {}) {
  return oficial(fecha, { tipo: 'hielo', instalada_ms: C.diaDesdeTxt(fecha), ...extra });
}
function escenarioNeto({ costo_bolsa = 50, kw_marcha = 1, precio_kwh = 100, monto = 100000, bolsas = 10 } = {}) {
  const inst = AR('2026-11-01T00:00:00');
  const ahora = inst + 10 * C.DIA;
  const costos = { kw_marcha, kw_standby: 0.2 };
  if (precio_kwh != null) costos.precio_kwh = precio_kwh;
  if (costo_bolsa != null) costos.costo_bolsa = costo_bolsa;
  const maq = hielo('2026-11-01', { instalada_ms: inst, costos });
  const eventos = [{ ms: inst, codigo: '041', txt: 'Fabricando hielo' }];
  const ventas = [
    venta({ fecha_ms: inst - C.DIA, monto: 90000, bolsas: 20, comision: 900 }),
    venta({ fecha_ms: inst + C.DIA, monto, bolsas, comision: 1000, devuelto: 500 }),
    venta({ fecha_ms: inst + 2 * C.DIA, monto: 80000, bolsas: 5, prueba: true }),
    venta({ fecha_ms: inst + 2 * C.DIA, monto: 80000, bolsas: 5, estado_pago: 'pendiente' }),
    venta({ fecha_ms: ahora + 1000, monto: 80000, bolsas: 5 }),
  ];
  return { inst, ahora, maq, eventos, ventas, corte: inst };
}

test('el retorno neto de una máquina de hielo usa la ganancia de costosHielo', () => {
  const { inst, ahora, maq, eventos, ventas, corte } = escenarioNeto();
  const extra = { cortes: [] };
  const roi = C.retorno(maq, ventas, ahora, { eventos, extra, corte });
  const desde = C.desdeOperacion(inst, corte);
  const c = C.costosHielo(maq, ventas, eventos, desde, ahora, ahora, extra);
  assert.equal(desde, inst);
  assert.equal(roi.neto, true);
  assert.equal(roi.desde, inst);
  assert.equal(roi.dias, 10);
  assert.equal(roi.costos.completo, true);
  assert.deepEqual(roi.costos.faltan, []);
  assert.equal(roi.costos.bruto, 100000);
  assert.equal(roi.costos.comision, 1000);
  assert.equal(roi.costos.devuelto, 500);
  assert.equal(roi.costos.ingreso, 98500);
  assert.equal(roi.costos.costoBolsas, 500);
  assert.ok(Math.abs(roi.costos.costoElec - 24000) < 1e-6, String(roi.costos.costoElec));
  assert.equal(roi.costos.ganancia, c.ganancia);
  assert.equal(roi.costos.ganancia, 98500 - 24000 - 500);
  assert.equal(roi.mensualExacto, c.ganancia / roi.diasExactos * 30);
  assert.equal(roi.mensual, Math.round(roi.mensualExacto));
  assert.equal(roi.precioArs, 25968 * 1585);
  assert.equal(roi.meses, roi.precioArs / roi.mensualExacto);
  assert.equal(roi.noRecupera, false);
  const cortado = { cortes: [{ desde_ms: inst, hasta_ms: ahora }] };
  const sinLuz = C.retorno(maq, ventas, ahora, { eventos, extra: cortado, corte });
  const cSin = C.costosHielo(maq, ventas, eventos, desde, ahora, ahora, cortado);
  assert.equal(sinLuz.costos.ganancia, cSin.ganancia);
  assert.equal(sinLuz.costos.costoElec, 0);
  const bruta = C.retorno({ ...maq, tipo: undefined }, ventas, ahora, { eventos, extra, corte });
  assert.equal(bruta.neto, false);
  assert.equal(bruta.costos, null);
  assert.equal(bruta.mensual, 300000);
  assert.ok(roi.meses > C.RETORNO_MAX_MESES);
  assert.equal(C.mostrarRetorno(roi, { demo: false, admin: true }), false);
  assert.equal(C.mostrarRetorno(roi, { demo: true }), true);
  const tarde = inst + 4 * C.DIA;
  const ventasTarde = [
    venta({ fecha_ms: inst + C.DIA, monto: 50000, bolsas: 2, comision: 100 }),
    venta({ fecha_ms: tarde + C.DIA, monto: 40000, bolsas: 2, comision: 100, devuelto: 50 }),
  ];
  const roiT = C.retorno({ ...maq, instalada_ms: null }, ventasTarde, ahora, { eventos, corte: tarde });
  const desdeT = C.desdeOperacion(inst + C.DIA, tarde);
  const cT = C.costosHielo({ ...maq, instalada_ms: null }, ventasTarde, eventos, desdeT, ahora, ahora, {});
  assert.equal(desdeT, tarde);
  assert.equal(roiT.sinFechaInstalacion, true);
  assert.equal(roiT.desde, tarde);
  assert.equal(roiT.costos.bruto, 40000);
  assert.equal(roiT.costos.devuelto, 50);
  assert.equal(roiT.costos.ganancia, cT.ganancia);
  assert.equal(roiT.mensualExacto, cT.ganancia / roiT.diasExactos * 30);
});

test('con costos incompletos el retorno neto igual se calcula y nombra lo que falta', () => {
  const { ahora, maq, eventos, ventas, corte } = escenarioNeto({ costo_bolsa: null });
  const roi = C.retorno(maq, ventas, ahora, { eventos, corte });
  assert.equal(roi.costos.completo, false);
  assert.equal(roi.costos.costoBolsas, null);
  assert.ok(Math.abs(roi.costos.costoElec - 24000) < 1e-6);
  assert.equal(roi.costos.ganancia, 98500 - 24000);
  assert.equal(roi.mensualExacto, roi.costos.ganancia / roi.diasExactos * 30);
  assert.equal(roi.meses, roi.precioArs / roi.mensualExacto);
  assert.deepEqual(roi.costos.faltan, ['el costo de la bolsa']);
  assert.equal(C.notaFaltanCostos(roi.costos.faltan), 'Falta cargar el costo de la bolsa en Costos: el retorno real puede ser más largo.');
  const vacia = C.retorno({ ...maq, costos: {} }, ventas, ahora, { eventos: [], corte });
  assert.equal(vacia.costos.ganancia, 98500);
  assert.equal(vacia.costos.completo, false);
  assert.deepEqual(vacia.costos.faltan, [
    'el precio del kWh', 'el costo de la bolsa', 'el consumo de la máquina (lecturas del medidor)',
  ]);
  assert.equal(C.notaFaltanCostos(vacia.costos.faltan),
    'Falta cargar el precio del kWh, el costo de la bolsa y el consumo de la máquina (lecturas del medidor) en Costos: el retorno real puede ser más largo.');
});

test('si el neto mensual no es positivo no hay meses y la tarjeta se muestra igual en una máquina real', () => {
  const { ahora, maq, eventos, ventas, corte } = escenarioNeto({ kw_marcha: 2, monto: 1000, bolsas: 1 });
  const roi = C.retorno(maq, ventas, ahora, { eventos, corte });
  assert.ok(roi.mensualExacto <= 0, String(roi.mensualExacto));
  assert.equal(roi.noRecupera, true);
  assert.equal(roi.meses, null);
  assert.equal(roi.costos.ganancia, roi.costos.ingreso - roi.costos.costoElec - roi.costos.costoBolsas);
  assert.equal(C.mostrarRetorno(roi, { demo: false, admin: false }), true);
  const inst = AR('2026-11-01T00:00:00');
  const cero = C.retorno(hielo('2026-11-01', { instalada_ms: inst, costos: { precio_kwh: 100, costo_bolsa: 50, kw_marcha: 1 } }), [], inst + 5 * C.DIA, { eventos: [{ ms: inst, codigo: '041' }], corte: inst });
  assert.ok(cero.mensualExacto < 0);
  assert.equal(cero.noRecupera, true);
  assert.equal(C.mostrarRetorno(cero, { demo: false }), true);
  assert.equal(C.textoMeses(cero.meses), null);
});

test('el panel 3.12.0 arma la tarjeta, el formulario y la versión', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const calc = readFileSync(new URL('../calculos.js', import.meta.url), 'utf8');
  assert.match(app, /VERSION_PANEL = '3\.12\.0'/);
  assert.match(app, /Precio contado sin IVA \(USD, para el retorno; se le suma IVA 10,5%\)/);
  assert.match(app, /placeholder="23500"/);
  assert.match(app, /Al ritmo promedio desde la instalación/);
  assert.match(app, /no hay fecha de instalación/);
  assert.match(app, /Falta el tipo de cambio del día de instalación/);
  assert.match(app, /dólar oficial del /);
  assert.match(app, /contado con IVA \(USD /);
  assert.match(app, /IVA 10,5%/);
  assert.match(app, /C\.textoMeses\(roi\.meses\)/);
  assert.match(app, /C\.mostrarRetorno\(roi, \{ demo: DEMO, admin: S\.rol === 'admin' \}\)/);
  assert.match(app, /!DEMO && !m\.ocultar_precio/);
  assert.match(app, /descontando comisiones, devoluciones, electricidad y bolsas/);
  assert.match(app, /por mes netos/);
  assert.match(app, /Con los costos actuales no se recupera la inversión/);
  assert.match(app, /Estimado sin descontar hielo\/agua, mantenimiento ni alquiler\./);
  assert.match(app, /C\.notaFaltanCostos\(roi\.costos\.faltan\)/);
  assert.match(app, /C\.retorno\(m, suyas, t0, hielo \? \{ eventos: eventosDe\(m\.id\), extra: extraHielo\(m\), corte: corteDe\(m\.id\) \}/);
  assert.match(app, /C\.faltanCostosHielo\(c\)/);
  assert.match(app, /C\.dolarOficial\(instalada_ms\)/);
  assert.match(app, /C\.dolarOficial\(inst\)/);
  assert.match(app, /tipo_cambio_fecha: cot\.tipo_cambio_fecha/);
  assert.match(app, /tipo_cambio_fuente: cot\.tipo_cambio_fuente/);
  assert.match(app, /Dólar oficial vendedor del /);
  assert.match(app, /id="tipo-cambio-manual" hidden/);
  assert.match(calc, /RETORNO_MAX_MESES/);
  assert.match(calc, /costosHielo\(maq, lista, o\.eventos \|\| \[\], desde, ahora, ahora, o\.extra \|\| \{\}\)/);
  assert.match(calc, /desde = desdeOperacion\(desde, corte\)/);
  assert.match(html, /app\.js\?v=3\.12\.0/);
  assert.match(sw, /const VERSION = 'sw-3\.12\.0'/);
});
