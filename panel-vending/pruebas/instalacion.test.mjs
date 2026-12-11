// node --test panel-vending/pruebas/instalacion.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../calculos.js';
import * as V from '../vista.js';
import { barras, calor } from '../graficos.js';
import { generarDemo } from '../demo.js';

const AR = txt => Date.parse(txt + '-03:00');
const venta = (o) => ({ prueba: false, estado_pago: 'aprobado', monto: 2000, kg: 2, fecha_ms: 0, maquina_id: 'M1', ...o });

test('sin fecha de instalación no hay corte', () => {
  assert.equal(C.instalacionDe({}), null);
  assert.equal(C.instalacionDe({ instalada_ms: null }), null);
  assert.equal(C.instalacionDe({ instalada_ms: '2026-03-01' }), null);
  assert.equal(C.enOperacion(AR('2020-01-01T00:00:00'), null), true);
  assert.equal(C.esPuestaEnMarcha(AR('2020-01-01T00:00:00'), null), false);
  const items = [venta({ id: 'a', fecha_ms: 10 }), venta({ id: 'b', fecha_ms: 20, maquina_id: 'M2' })];
  const p = C.partirPorInstalacion(items, { M1: {}, M2: { instalada_ms: null } }, v => v.fecha_ms);
  assert.equal(p.puesta.length, 0);
  assert.equal(p.operacion.length, 2);
});

test('acepta la fecha como número o como marca de Firestore', () => {
  const ms = AR('2026-03-01T00:00:00');
  assert.equal(C.instalacionDe({ instalada_ms: ms }), ms);
  assert.equal(C.instalacionDe({ instalada_ms: { toMillis: () => ms } }), ms);
});

test('lo anterior a la instalación es puesta en marcha y el mismo día ya es operación', () => {
  const inst = AR('2026-03-10T00:00:00');
  const antes = venta({ id: 'antes', fecha_ms: inst - 1, monto: 9000, kg: 9 });
  const justo = venta({ id: 'justo', fecha_ms: inst, monto: 2000, kg: 2 });
  const despues = venta({ id: 'despues', fecha_ms: inst + 5 * 3600000, monto: 3000, kg: 4, maquina_id: 'M2' });
  const otra = venta({ id: 'sin', fecha_ms: inst - C.DIA, monto: 7000, maquina_id: 'LIBRE' });
  const maquinas = { M1: { instalada_ms: inst }, M2: { instalada_ms: inst + C.DIA }, LIBRE: {} };
  const p = C.partirPorInstalacion([antes, justo, despues, otra], maquinas, v => v.fecha_ms);
  assert.deepEqual(p.puesta.map(v => v.id).sort(), ['antes', 'despues']);
  assert.deepEqual(p.operacion.map(v => v.id).sort(), ['justo', 'sin']);
  const totOp = C.totales(p.operacion, [], 0, inst + 10 * C.DIA, inst + 10 * C.DIA);
  const totTodo = C.totales([antes, justo, despues, otra], [], 0, inst + 10 * C.DIA, inst + 10 * C.DIA);
  assert.equal(totOp.bruto, 2000 + 7000);
  assert.equal(totTodo.bruto, 9000 + 2000 + 3000 + 7000);
  assert.equal(totOp.ventas, 2);
  const devAntes = { maquina_id: 'M1', ms: inst - 1000, monto: 500, prueba: false };
  const devDespues = { maquina_id: 'M1', ms: inst + 1000, monto: 100, prueba: false };
  assert.equal(C.esPuestaEnMarcha(devAntes.ms, inst), true);
  assert.equal(C.enOperacion(devDespues.ms, inst), true);
});

test('un tramo de conexión se recorta en la instalación y uno cerrado antes se descarta', () => {
  const inst = AR('2026-04-01T00:00:00');
  assert.equal(C.tramoEnOperacion({ desde_ms: inst - C.DIA, hasta_ms: inst - 1000 }, inst), null);
  const abierto = C.tramoEnOperacion({ desde_ms: inst - 3600000, hasta_ms: null, maquina_id: 'M1' }, inst);
  assert.equal(abierto.desde_ms, inst);
  assert.equal(abierto.hasta_ms, null);
  const cruza = C.tramoEnOperacion({ desde_ms: inst - 2 * 3600000, hasta_ms: inst + 3 * 3600000 }, inst);
  assert.equal(cruza.desde_ms, inst);
  assert.equal(cruza.hasta_ms, inst + 3 * 3600000);
  assert.equal(C.tramoEnOperacion({ desde_ms: inst + 1000, hasta_ms: inst + 2000 }, inst).desde_ms, inst + 1000);
  assert.equal(C.desdeOperacion(inst - C.DIA, inst), inst);
  assert.equal(C.desdeOperacion(inst + C.DIA, inst), inst + C.DIA);
  assert.equal(C.desdeOperacion(inst - C.DIA, null), inst - C.DIA);
});

test('la puesta en marcha la ve solo el dueño, en la vista completa', () => {
  const dueno = { rol: 'admin', email: V.EMAIL_DUENO };
  assert.equal(V.vePuestaEnMarcha(dueno), true);
  assert.equal(V.vePuestaEnMarcha({ rol: 'admin', email: 'PollaCristian@gmail.com' }), true);
  assert.equal(V.vePuestaEnMarcha({ ...dueno, simple: true }), false);
  assert.equal(V.vePuestaEnMarcha({ rol: 'admin', email: 'otro@polair.com.ar' }), false);
  assert.equal(V.vePuestaEnMarcha({ rol: 'admin', email: '' }), false);
  for (const rol of ['dueno', 'empleado', 'tecnico', 'lectura']) {
    assert.equal(V.vePuestaEnMarcha({ rol, email: V.EMAIL_DUENO }), false, rol);
    assert.equal(V.vePuestaEnMarcha({ rol, email: V.EMAIL_DUENO, simple: false }), false, rol);
    assert.equal(V.vePuestaEnMarcha({ rol, email: V.EMAIL_DUENO, simple: true }), false, rol);
  }
  assert.equal(V.vePuestaEnMarcha({ rol: 'demo', email: '' }), false);
  assert.equal(V.vePuestaEnMarcha({ rol: 'demo', email: V.EMAIL_DUENO }), true);
  assert.equal(V.vePuestaEnMarcha({ rol: 'demo', email: V.EMAIL_DUENO, simple: true }), false);
});

test('la demo separa las ventas de puesta en marcha y no las suma', () => {
  const ahora = AR('2026-12-06T12:00:00');
  const d = generarDemo(ahora);
  const puesta = d.ventas.filter(v => String(v.venta_id).startsWith('PUESTA'));
  assert.equal(puesta.length, 3);
  for (const v of puesta) {
    const inst = d.maquinas[v.maquina_id].instalada_ms;
    assert.ok(v.fecha_ms < inst, v.id);
  }
  assert.ok(d.devoluciones.some(x => x.id === 'dev-puesta' && x.ms < d.maquinas['DEMO-01'].instalada_ms));
  assert.ok(d.cierres.some(x => x.id === 'cierre-puesta' && x.ms < d.maquinas['DEMO-01'].instalada_ms));
  assert.ok(d.eventos.some(x => x.id.endsWith('puesta_061') && x.ms < d.maquinas['HIELO-DEMO03'].instalada_ms));
  assert.ok(d.estados.some(x => x.id.endsWith('puesta_reconexion')));
  assert.ok(d.comandos.some(x => x.id === 'demo-cmd-puesta'));
  assert.ok(d.tramos.some(x => x.id === 'demo-tramo-puesta' && x.hasta_ms <= d.maquinas['DEMO-01'].instalada_ms));
  const partidas = C.partirPorInstalacion(d.ventas, d.maquinas, v => v.fecha_ms);
  assert.ok(partidas.puesta.length >= 3);
  assert.ok(partidas.operacion.every(v => C.enOperacion(v.fecha_ms, C.instalacionDe(d.maquinas[v.maquina_id]))));
  const con = C.totales(partidas.operacion, [], 0, ahora, ahora);
  const sin = C.totales(d.ventas, [], 0, ahora, ahora);
  assert.equal(sin.bruto - con.bruto, 2000 + 3000 + 2500);
  assert.equal(con.ventas, sin.ventas - 3);
});

test('las barras y el mapa llevan el dato en data-tip y el mapa cabe en el ancho', () => {
  const svg = barras([{ et: '15', valor: 15, tip: '15 h: 15 ventas · $ 30.000' }], { ancho: 380, alto: 200 });
  assert.match(svg, /data-tip="15 h: 15 ventas/);
  assert.match(svg, /class="hit"/);
  assert.doesNotMatch(svg, /height="\$\{/);
  const alto = 200, mt = 10;
  assert.match(svg, new RegExp(`height="${alto - mt}"`));
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ ventas: 0, monto: 0 })));
  grid[0][15] = { ventas: 4, monto: 8000 };
  const html = calor(grid, C.DIAS_SEM, { fmtTip: (d, h, c) => C.DIAS_SEM[d] + ' ' + h + ' h: ' + c.ventas + ' ventas' });
  assert.match(html, /class="calor-box"/);
  assert.match(html, /class="hr hr-fino"/);
  assert.match(html, /data-tip="Lun 15 h: 4 ventas"/);
  assert.equal((html.match(/class="cel"/g) || []).length, 7 * 24);
  const css = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(css, /name="chrome" content="nointentdetection"/);
  assert.match(css, /grid-template-columns: 28px repeat\(24, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.svg text \{ pointer-events: none/);
  assert.match(css, /user-select: none/);
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /VERSION_PANEL = '3\.13\.0'/);
  assert.match(app, /partirPorInstalacion/);
  assert.match(app, /function htmlPuestaEnMarcha/);
  const simple = app.slice(app.indexOf('function vInicioSimple'), app.indexOf('function cajaPeriodo'));
  assert.doesNotMatch(simple, /Puesta en marcha|htmlPuestaEnMarcha/);
  const inicio = app.slice(app.indexOf('function vInicio('), app.indexOf('function textoCorteInstalacion'));
  assert.match(inicio, /htmlPuestaEnMarcha\(\)/);
  assert.match(app, /vePuestaEnMarcha/);
});
