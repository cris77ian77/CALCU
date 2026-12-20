// node --test panel-vending/pruebas/temp-stock.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../calculos.js';
import { linea } from '../graficos.js';
import { generarDemo } from '../demo.js';

const AR = txt => Date.parse(txt + '-03:00');

test('ubicación del clima: stock, si no la ficha, si no la planta; sin datos no se inventa', () => {
  const stock = C.ubicacionClimaStock({ cliente: 'Juan', stock: { ciudad: 'Funes', lat: -32.92, lon: -60.81 }, lat: -32.9, lon: -60.9, ciudad: 'Roldán' });
  assert.equal(stock.fuente, 'cargado');
  assert.equal(stock.ciudad, 'Funes');
  assert.equal(stock.lat, -32.92);
  const ficha = C.ubicacionClimaStock({ cliente: 'Juan', ciudad: 'Roldán', lat: -32.9, lon: -60.91, sede: 'estación' });
  assert.equal(ficha.fuente, 'ficha');
  assert.equal(ficha.ciudad, 'Roldán');
  assert.equal(ficha.lat, -32.9);
  const planta = C.ubicacionClimaStock({ nombre: 'En planta' });
  assert.equal(planta.fuente, 'por_defecto');
  assert.equal(planta.lat, C.UBICACION_PLANTA.lat);
  assert.equal(C.ubicacionClimaStock({ cliente: 'Juan', ciudad: 'Rosario' }), null);
  assert.equal(C.ubicacionClimaStock({ cliente: 'Juan', lat: '', lon: '' }), null);
});

test('serie horaria: un punto por hora, alineada al período, sin rellenar huecos', () => {
  const desde = AR('2026-12-20T10:20:00'), hasta = AR('2026-12-20T13:10:00');
  const temp = ms => {
    const h = C.partesAR(ms).h;
    if (h === 12) return null;
    return 10 + h;
  };
  const s = C.serieTempHoraria(temp, desde, hasta);
  assert.ok(s.length >= 3);
  assert.equal(s[0].ms, desde);
  assert.equal(s[0].T, 20);
  assert.ok(s.every(p => p.ms >= desde && p.ms <= hasta));
  assert.ok(!s.some(p => C.partesAR(p.ms).h === 12 && p.ms !== hasta));
  assert.equal(s[s.length - 1].ms, hasta);
  assert.deepEqual(C.serieTempHoraria(null, desde, hasta), []);
  assert.deepEqual(C.serieTempHoraria(temp, hasta, desde), []);
});

test('la línea de stock con temperatura usa eje propio y sin ella queda igual', () => {
  const desde = AR('2026-12-20T00:00:00'), hasta = AR('2026-12-20T06:00:00');
  const serie = [{ ms: desde, kg: 40 }, { ms: hasta, kg: 55 }];
  const base = linea({ serie, desde, hasta, max: 100, fmtY: v => v + ' kg' });
  assert.ok(base.includes('class="lin"'));
  assert.ok(!base.includes('lin-temp'));
  assert.ok(!base.includes('eje temp'));
  const con = linea({ serie, desde, hasta, max: 100, fmtY: v => v + ' kg',
    temp: [{ ms: desde, T: 18 }, { ms: desde + 3600000, T: 19 }, { ms: hasta, T: 22 }] });
  assert.ok(con.includes('class="lin"'));
  assert.ok(con.includes('lin-temp'));
  assert.ok(con.includes('eje temp'));
  assert.ok(con.includes('100 kg'));
  assert.match(con, />\d+°</);
  const hueco = linea({ serie, desde, hasta, max: 100, temp: [{ ms: desde, T: 18 }, { ms: hasta, T: 22 }] });
  assert.ok(hueco.includes('pt-temp'));
});

test('la demo de hielo tiene localidad de stock y temperatura horaria de muestra', () => {
  const d = generarDemo(AR('2026-12-20T15:00:00'));
  const m = d.maquinas['HIELO-DEMO03'];
  const u = C.ubicacionClimaStock(m);
  assert.ok(u);
  assert.equal(u.fuente, 'cargado');
  const s = C.serieTempHoraria(d.tempHora, AR('2026-12-20T00:00:00'), AR('2026-12-20T15:00:00'));
  assert.ok(s.length >= 15);
  assert.ok(s.every(p => Number.isFinite(p.T)));
});

test('el panel prende la temperatura desde la leyenda y la vista simple sigue sin solapa Stock', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /data-temp-stock/);
  assert.match(app, /panelVendingTempStock/);
  assert.match(app, /ubicacionClimaStock/);
  assert.match(app, /serieTempHoraria/);
  assert.match(app, /stock: simple \|\| !conHielo/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /ley-temp/);
  assert.match(html, /lin-temp/);
  assert.match(app, /chipEstadoStock/);
  assert.match(app, /card-stock/);
  assert.match(html, /st-estado\.marcha/);
  assert.match(html, /st-estado\.lleno/);
  assert.match(html, /st-estado\.falla/);
});
