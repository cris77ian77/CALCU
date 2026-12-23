// node --test panel-vending/pruebas/stock-mejoras.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../calculos.js';
import { linea } from '../graficos.js';

const AR = txt => Date.parse(txt + '-03:00');
const venta = (o) => ({ kg: 4, kg_origen: 'maquina', estado_pago: 'aprobado', prueba: false, bolsas: 1, ...o });

test('valores de arranque: 75 kg y 6,1 kg por tanda; lo cargado en la máquina se respeta', () => {
  const def = C.parametrosStock({});
  assert.equal(def.capacidad_kg, 75);
  assert.equal(def.kg_tanda, 6.1);
  assert.equal(def.derretimiento_kg_h, 4);                 // el fijo no se escala: es respaldo sin temperatura
  assert.equal(def.fuente.capacidad_kg, 'por_defecto');
  assert.equal(def.fuente.kg_tanda, 'por_defecto');
  const cargada = C.parametrosStock({ stock: { capacidad_kg: 100, kg_tanda: 5.8 } });
  assert.equal(cargada.capacidad_kg, 100);
  assert.equal(cargada.kg_tanda, 5.8);
  assert.equal(cargada.fuente.capacidad_kg, 'cargado');
  assert.equal(C.stockSinCalibrar(def).si, true);
  assert.equal(C.stockSinCalibrar(cargada).si, false);
  assert.equal(C.stockSinCalibrar(def, { tanda: { fuente: 'datos', kg: 6 } }).tanda, false);
});

test('error con signo: separado por lleno / falta hielo y por horas desde el aviso anterior', () => {
  const cs = [
    { tipo: 'lleno', error: 4, horas: 1 },
    { tipo: 'lleno', error: 6, horas: 3 },
    { tipo: 'vacio', error: -2, horas: 8 },
    { tipo: 'vacio', error: -4, horas: 20 },
    { tipo: 'lleno', error: 10, horas: 30 },
  ];
  const r = C.resumenErrorStock(cs);
  assert.equal(r.n, 5);
  assert.ok(Math.abs(r.lleno.sesgo - (4 + 6 + 10) / 3) < 1e-9);
  assert.ok(Math.abs(r.vacio.sesgo - (-3)) < 1e-9);
  assert.ok(r.lleno.sesgo > 0 && r.vacio.sesgo < 0);
  const menos2 = r.porHoras.find(t => t.desdeH === 0);
  assert.equal(menos2.n, 1); assert.equal(menos2.sesgo, 4);
  const largo = r.porHoras.find(t => t.desdeH === 24);
  assert.equal(largo.n, 1); assert.equal(largo.sesgo, 10);
  assert.equal(C.resumenErrorStock([]).n, 0);
});

test('ventas de prueba o no aprobadas no se descuentan del stock, el ritmo ni las tandas', () => {
  const H = 3600000, t = AR('2026-12-10T08:00:00');
  const par = { capacidad_kg: 75, produccion_kg_h: 0, derretimiento_kg_h: 0, derretimiento_kg_h_c: null, ubicacion: null };
  const evs = [{ ms: t, codigo: '051' }];
  const comercial = venta({ fecha_ms: t + H, kg: 5 });
  const prueba = venta({ fecha_ms: t + H + 1000, kg: 5, prueba: true });
  const pendiente = venta({ fecha_ms: t + H + 2000, kg: 5, estado_pago: 'pendiente' });
  const st = C.stockHielo(par, evs, [comercial, prueba, pendiente], t, t + 2 * H, t + 2 * H);
  assert.ok(Math.abs(st.actual.kg - 70) < 1e-6, String(st.actual.kg));
  assert.equal(st.balance.ventas, 1);
  const rit = C.ritmoHielo([comercial, prueba, pendiente], t + 2 * H, 7);
  assert.equal(rit.ventas, 1); assert.equal(rit.kg, 5);
  assert.equal(C.esVentaStock(comercial), true);
  assert.equal(C.esVentaStock(prueba), false);
  assert.equal(C.esVentaStock(pendiente), false);
});

test('ventana de aprendizaje: 30 días o desde la instalación, no el período del gráfico', () => {
  const ahora = AR('2026-12-23T12:00:00');
  assert.equal(C.VENTANA_APRENDIZAJE_DIAS, 30);
  assert.equal(C.ventanaAprendizaje(ahora, null), ahora - 30 * C.DIA);
  const inst = ahora - 10 * C.DIA;
  assert.equal(C.ventanaAprendizaje(ahora, inst), inst);
  const vieja = ahora - 90 * C.DIA;
  assert.equal(C.ventanaAprendizaje(ahora, vieja), ahora - 30 * C.DIA);
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /ventanaAprendizaje/);
  assert.match(app, /desdeApr/);
});

test('pausa corta a mitad de tanda: se conserva el avance; si dura más, se reinicia', () => {
  const M = 60000, t = AR('2026-12-12T10:00:00');
  const par = { capacidad_kg: 75, produccion_kg_h: 18, derretimiento_kg_h: 0, derretimiento_kg_h_c: null, ubicacion: null };
  const tabla = { tanda: { kg: 6, minutos: () => 20 } };
  const temp = () => 20;
  // arranca vacío, fabrica 10 min (media tanda), falla 5 min, vuelve: a los 20 min de marcha neta cae la tanda
  const corta = [
    { ms: t, codigo: '061' }, { ms: t, codigo: '041' },
    { ms: t + 10 * M, codigo: '121' }, { ms: t + 15 * M, codigo: '041' },
  ];
  const stC = C.stockHielo(par, corta, [], t, t + 30 * M, t + 30 * M, null, temp, { tablaProduccion: tabla });
  // 10 min + 5 de pausa + 10 min = 25 min de reloj, 20 de marcha → ya cayó una tanda
  assert.ok(C.stockEn(stC.serieCompleta, t + 25 * M) >= 5.9, String(C.stockEn(stC.serieCompleta, t + 25 * M)));
  // falla de 12 min (> 8): se pierde el avance; a los 10+12+10 = 32 min todavía no cayó
  const larga = [
    { ms: t, codigo: '061' }, { ms: t, codigo: '041' },
    { ms: t + 10 * M, codigo: '121' }, { ms: t + 22 * M, codigo: '041' },
  ];
  const stL = C.stockHielo(par, larga, [], t, t + 32 * M, t + 32 * M, null, temp, { tablaProduccion: tabla });
  assert.ok(C.stockEn(stL.serieCompleta, t + 32 * M) < 1, String(C.stockEn(stL.serieCompleta, t + 32 * M)));
  // a los 20 min de marcha después de volver (t + 42 min) sí cae
  const stL2 = C.stockHielo(par, larga, [], t, t + 42 * M, t + 42 * M, null, temp, { tablaProduccion: tabla });
  assert.ok(C.stockEn(stL2.serieCompleta, t + 42 * M) >= 5.9, String(C.stockEn(stL2.serieCompleta, t + 42 * M)));
  assert.equal(C.PAUSA_TANDA_CORTA_MS, 8 * 60000);
});

test('margen ±: percentil 80 de los errores reales; con pocos avisos, la fórmula de respaldo', () => {
  const pocos = [{ error: 2 }, { error: -3 }];
  assert.equal(C.margenDesdeErrores(pocos, 3, 7.5, 75), 7.5);
  const muchos = [1, 2, 2, 3, 3, 4, 4, 5, 8, 12].map(e => ({ error: e, horas: 3 }));
  const m = C.margenDesdeErrores(muchos, 3, 99, 75);
  assert.ok(m >= 5 && m <= 12, String(m));
  assert.ok(m < 99);
  assert.equal(C.MARGEN_MIN_AVISOS, 5);
});

test('autonomía: con historial usa el perfil; si no, el promedio de 7 días; la temperatura cambia el derretimiento', () => {
  const H = 3600000, ahora = AR('2026-12-20T10:00:00');
  const par = { capacidad_kg: 75, produccion_kg_h: 18, derretimiento_kg_h: 1, derretimiento_kg_h_c: 0.04, ubicacion: { lat: 0, lon: 0 } };
  const pocas = [venta({ fecha_ms: ahora - 2 * H, kg: 4 })];
  const a0 = C.autonomiaHielo({ kg: 20, ventas: pocas, params: par, temp: () => 25, ahora, fabricando: false });
  assert.equal(a0.fuente, 'promedio7');
  assert.ok(a0.horas > 0);
  const muchas = [];
  for (let i = 0; i < 28; i++) muchas.push(venta({ fecha_ms: ahora - i * 8 * H, kg: 3 }));
  const a1 = C.autonomiaHielo({ kg: 20, ventas: muchas, params: par, temp: () => 25, ahora, fabricando: false });
  assert.equal(a1.fuente, 'perfil');
  const frio = C.autonomiaHielo({ kg: 20, ventas: muchas, params: par, temp: () => 10, ahora, fabricando: false });
  const calor = C.autonomiaHielo({ kg: 20, ventas: muchas, params: par, temp: () => 35, ahora, fabricando: false });
  assert.ok(calor.horas < frio.horas, calor.horas + ' vs ' + frio.horas);
  const sigue = C.autonomiaHielo({ kg: 20, ventas: muchas, params: par, temp: () => 20, ahora, fabricando: true, produccionKgH: 18 });
  assert.ok(sigue.horas == null || sigue.horas > a1.horas);
});

test('la línea de stock dibuja punteado el tramo incierto', () => {
  const desde = AR('2026-12-20T00:00:00'), hasta = AR('2026-12-20T06:00:00');
  const serie = [
    { ms: desde, kg: 40 },
    { ms: desde + 2 * 3600000, kg: null },
    { ms: desde + 3 * 3600000, kg: 36, incierto: true },
    { ms: hasta, kg: 30, incierto: true },
  ];
  const html = linea({ serie, desde, hasta, max: 75, fmtY: v => v + ' kg' });
  assert.ok(html.includes('lin-incierta'));
  assert.ok(html.includes('class="lin"'));
});

test('el panel 3.32.0 muestra el aviso de valores de arranque y la estimación incierta', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /VERSION_PANEL = '3\.32\.0'/);
  assert.match(app, /stockSinCalibrar/);
  assert.match(app, /st-aviso-calibrar/);
  assert.match(app, /st-aviso-incierto/);
  assert.match(app, /autonomiaHielo/);
  assert.match(app, /resumenErrorStock/);
  assert.match(app, /forecast_days=3/);
});
