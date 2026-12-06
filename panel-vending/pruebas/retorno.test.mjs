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
  const bajo = C.retorno(oficial('2026-11-20', { instalada_ms: inst, tipo_cambio: 50 }), ventas, ahora);
  assert.equal(bajo.faltaTipoCambio, true);
  assert.equal(bajo.precioArs, null);
});

test('por debajo de un mes no se redondea a 0 meses', () => {
  const inst = AR('2026-11-01T00:00:00');
  const ahora = inst + 10 * C.DIA;
  const roi = C.retorno(oficial('2026-11-01', { instalada_ms: inst }), [venta({ fecha_ms: inst + C.DIA, monto: 50_000_000 })], ahora);
  assert.ok(roi.meses > 0 && roi.meses < 1, String(roi.meses));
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

test('el panel 3.11.0 arma la tarjeta, el formulario y la versión', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(app, /VERSION_PANEL = '3\.11\.0'/);
  assert.match(app, /Precio contado sin IVA \(USD, para el retorno; se le suma IVA 10,5%\)/);
  assert.match(app, /placeholder="23500"/);
  assert.match(app, /Al ritmo promedio desde la instalación/);
  assert.match(app, /no hay fecha de instalación/);
  assert.match(app, /Falta el tipo de cambio del día de instalación/);
  assert.match(app, /dólar oficial del /);
  assert.match(app, /contado con IVA \(USD /);
  assert.match(app, /IVA 10,5%/);
  assert.match(app, /C\.textoMeses\(roi\.meses\)/);
  assert.match(app, /RETORNO_MAX_MESES/);
  assert.match(app, /C\.dolarOficial\(instalada_ms\)/);
  assert.match(app, /C\.dolarOficial\(inst\)/);
  assert.match(app, /tipo_cambio_fecha: cot\.tipo_cambio_fecha/);
  assert.match(app, /tipo_cambio_fuente: cot\.tipo_cambio_fuente/);
  assert.match(app, /Dólar oficial vendedor del /);
  assert.match(app, /id="tipo-cambio-manual" hidden/);
  assert.match(html, /app\.js\?v=3\.11\.0/);
  assert.match(sw, /const VERSION = 'sw-3\.11\.0'/);
});
