import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_ITEMS, esExplicacionLarga, indicesOcultos, textoBotonLista, claveLista } from '../compacto.js';
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

test('listas: hasta 5 ítems quedan enteras; con más se esconden del sexto en adelante', () => {
  assert.equal(MAX_ITEMS, 5);
  assert.deepEqual(indicesOcultos([false, false, false, false, false]), []);
  assert.deepEqual(indicesOcultos(Array(8).fill(false)), [5, 6, 7]);
});
test('un ítem en falla o aviso nunca se esconde', () => {
  assert.deepEqual(indicesOcultos([false, false, false, false, false, false, true, false]), [5, 7]);
});
test('el botón dice cuántos faltan y después cómo achicar', () => {
  assert.equal(textoBotonLista(12, false), 'Ver 12 más');
  assert.equal(textoBotonLista(12, true), 'Mostrar menos');
});
test('explicaciones: las del encabezado se pliegan aunque sean cortas, las sueltas solo si son largas', () => {
  const t = 'Lo mismo que muestra la app de la máquina en el tablero.';
  assert.equal(esExplicacionLarga(t, true), true);
  assert.equal(esExplicacionLarga(t), false);
  assert.equal(esExplicacionLarga('x '.repeat(60)), true);
  assert.equal(esExplicacionLarga(''), false);
});
test('la clave de una lista no depende de los espacios y distingue tarjeta e índice', () => {
  assert.equal(claveLista(' Historial \n', 'Cuándo  Qué', 0), claveLista('Historial', 'Cuándo Qué', 0));
  assert.notEqual(claveLista('Historial', '', 0), claveLista('Historial', '', 1));
});
test('solo se aplica al panel del fabricante (y a la demo con &compacto)', () => {
  assert.match(app, /function vistaCompacta\(\) \{ return esFabricante\(\) \|\| \(DEMO && paramsUrl\.has\('compacto'\)\); \}/);
  // se compacta antes de reponer lo que estaba abierto
  assert.match(app, /compactarVista\(\$\('#contenido'\)\);\s*restaurarUi\(\$\('#contenido'\)\);/);
});
