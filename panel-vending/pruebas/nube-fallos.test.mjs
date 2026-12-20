// node --test panel-vending/pruebas/nube-fallos.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../calculos.js';
import { nubeFallos } from '../graficos.js';
import { generarDemo } from '../demo.js';

const AR = txt => Date.parse(txt + '-03:00');

test('hora del día en Argentina y un punto por fallo, sin inventar temperatura', () => {
  assert.equal(C.horaDelDia(AR('2026-12-20T15:30:00')), 15.5);
  const temp = ms => C.partesAR(ms).h === 14 ? 31 : null;
  const pts = C.puntosFallosHorario([
    { ms: AR('2026-12-20T14:10:00'), nivel: 'falla', txt: 'Protección por alta presión', codigo: '121' },
    { ms: AR('2026-12-20T16:00:00'), nivel: 'falla', txt: 'Demora en la carga de agua', codigo: '101' },
    { ms: AR('2026-12-20T14:20:00'), nivel: 'aviso', txt: 'Falta hielo', codigo: '061' },
  ], temp);
  assert.equal(pts.length, 2);
  assert.equal(pts[0].T, 31);
  assert.ok(Math.abs(pts[0].hora - (14 + 10 / 60)) < 1e-9);
  assert.equal(pts[1].T, null);
});

test('la nube dibuja un punto por fallo y el mensaje vacío no inventa puntos', () => {
  const vacio = nubeFallos([]);
  assert.match(vacio, /vacio/);
  const svg = nubeFallos([
    { hora: 14.2, T: 31, tip: 'alta presión' },
    { hora: 16.5, T: 28, tip: 'agua' },
  ]);
  assert.equal((svg.match(/<circle /g) || []).length, 2);
  assert.match(svg, /Hora del día/);
  assert.match(svg, /pt falla/);
  assert.match(svg, />0</);
  assert.match(svg, />24</);
});

test('la demo de hielo tiene fallos de tarde y la de venta no inventa fallos', () => {
  const d = generarDemo(AR('2026-12-20T20:00:00'));
  const fallas = d.eventos.filter(e => e.maquina_id === 'HIELO-DEMO03' && e.nivel === 'falla');
  assert.ok(fallas.length >= 1);
  const pts = C.puntosFallosHorario(fallas, d.tempHora).filter(p => p.T != null);
  assert.ok(pts.length >= 1);
  assert.ok(pts.every(p => p.hora >= 0 && p.hora < 24));
  assert.equal(d.eventos.filter(e => e.maquina_id === 'DEMO-01' && e.nivel === 'falla').length, 0);
});

test('el panel muestra la nube en Eventos y en la ficha, y la vista simple no tiene esas solapas', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /tarjetaNubeFallos/);
  assert.match(app, /nubeFallos/);
  assert.match(app, /no tiene fallos registrados/);
  assert.match(app, /no informa su propia temperatura/);
  const vista = readFileSync(new URL('../vista.js', import.meta.url), 'utf8');
  assert.match(vista, /TABS_OCULTAS_EN_SIMPLE = \['estado', 'eventos', 'stock'/);
});
