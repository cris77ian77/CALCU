// node --test panel-vending/pruebas/vista.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as V from '../vista.js';

test('sin campo vista el acceso queda Completa', () => {
  assert.equal(V.vistaDe(undefined), 'completa');
  assert.equal(V.vistaDe(null), 'completa');
  assert.equal(V.vistaDe({}), 'completa');
  assert.equal(V.vistaDe({ vista: '' }), 'completa');
  assert.equal(V.vistaDe({ vista: 'otra' }), 'completa');
  assert.equal(V.vistaDe({ vista: 'Completa' }), 'completa');
  assert.equal(V.etiquetaVista({}), 'Completa');
  assert.equal(V.vistaDe({ vista: 'simple' }), 'simple');
  assert.equal(V.etiquetaVista({ vista: 'simple' }), 'Simple');
});

test('el dueño ve la completa aunque el documento diga simple; la demo simple solo con el parámetro', () => {
  assert.equal(V.esVistaSimple({ rol: 'admin', acceso: { vista: 'simple' } }), false);
  assert.equal(V.esVistaSimple({ rol: 'dueno', acceso: {} }), false);
  assert.equal(V.esVistaSimple({ rol: 'dueno', acceso: { vista: 'simple' } }), true);
  assert.equal(V.esVistaSimple({ rol: 'tecnico', acceso: { vista: 'simple' } }), true);
  assert.equal(V.esVistaSimple({ rol: 'demo', demoSimple: false }), false);
  assert.equal(V.esVistaSimple({ rol: 'demo', demoSimple: true }), true);
  assert.equal(V.demoEsSimple(''), false);
  assert.equal(V.demoEsSimple('demo'), false);
  assert.equal(V.demoEsSimple('demo=1'), false);
  assert.equal(V.demoEsSimple('demo=simple'), true);
  assert.equal(V.demoEsSimple('?demo=simple'), true);
  assert.equal(V.demoEsSimple('demo&vista=simple'), true);
  assert.equal(V.demoEsSimple('vista=simple'), false);
});

test('la simple se queda con las solapas comerciales y esconde las técnicas', () => {
  assert.deepEqual(V.TABS_SIMPLE, ['inicio', 'ventas', 'horarios', 'avisos']);
  for (const t of ['estado', 'eventos', 'stock', 'costos', 'cierres', 'maquinas', 'notificaciones', 'accesos']) {
    assert.equal(V.TABS_OCULTAS_EN_SIMPLE.includes(t), true);
    assert.equal(V.TABS_SIMPLE.includes(t), false);
  }
  assert.ok(V.SECCIONES.simple.length >= 5);
  assert.ok(V.SECCIONES.fuera.length >= 6);
  const fuera = V.SECCIONES.fuera.join(' ').toLowerCase();
  for (const pedazo of ['variables del modelo', 'derretimiento', 'producción por temperatura', 'cuánto se equivocó', 'producción fija', 'costos', 'accesos']) {
    assert.ok(fuera.includes(pedazo), pedazo);
  }
});

test('el hielo se muestra como resultado, sin la cocina del cálculo', () => {
  assert.equal(V.textoHielo({}), 'Sin dato de hielo');
  assert.equal(V.textoHielo({ kg: 37.4, pct: 0.374, capacidad: 100 }), '37 kg · 37 % · de 100 kg');
  assert.equal(V.anchoBarraHielo(0.374), 37);
  assert.equal(V.anchoBarraHielo(1.4), 100);
  assert.equal(V.anchoBarraHielo(null), 0);
  assert.deepEqual(V.textoTieneProhibido(V.textoHielo({ kg: 10, pct: 0.1, capacidad: 100 })), []);
  const avisos = V.avisosOperativos({ nombre: 'Hielo 3', estadoClave: 'aviso', estadoTxt: 'Falta hielo', conexionClave: 'fuera', conexionTxt: 'Sin conexión hace 2 h', depositoLleno: false, faltaHielo: true });
  assert.deepEqual(avisos.map(a => a.titulo), ['Sin conexión', 'Falta hielo']);
  assert.equal(avisos[0].nivel, 'critico');
  const lleno = V.avisosOperativos({ nombre: 'Hielo 3', estadoClave: 'aviso', estadoTxt: 'Depósito de hielo lleno', conexionClave: 'en_linea', depositoLleno: true, faltaHielo: false });
  assert.deepEqual(lleno.map(a => a.titulo), ['Depósito lleno']);
  assert.deepEqual(V.textoTieneProhibido(avisos.map(a => a.titulo + ' ' + a.detalle).join(' ')), []);
});

test('un acceso simple no puede escribir configuración ni accesos', () => {
  for (const accion of ['maquina', 'acceso', 'stock', 'costos', 'ajustes', 'comando', 'precios', 'cierre', 'notif', 'set']) {
    assert.equal(V.puedeEscribir(accion, true), false, accion);
    assert.equal(V.puedeEscribir(accion, false), true, accion);
  }
});

test('el panel aplica el freno antes de escribir', () => {
  const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  for (const fn of ['guardarMaquina', 'guardarAcceso', 'borrarAcceso', 'guardarCierre', 'enviarComando', 'guardarNotif']) {
    const i = src.indexOf('async function ' + fn);
    assert.ok(i > 0, fn);
    assert.match(src.slice(i, i + 280), /exigirNoSimple\(/);
  }
  assert.match(src, /vista: V\.vistaDe\(\{ vista: fd\.get\('vista'\) \}\)/);
  assert.match(src, /TABS_SIMPLE/);
});
