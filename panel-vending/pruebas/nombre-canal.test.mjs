// node --test panel-vending/pruebas/nombre-canal.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nombreCanal } from '../nombre-canal.js';

const maq = (canales, ph1) => ({ hielo: { config: { canales, ph1 } } });
const m = maq([
  { canal: 1, cantidad: '2.00' },
  { canal: 2, cantidad: '4.00' },
  { canal: 4, cantidad: '7.00', seleccion: 2 },
  { canal: 5, cantidad: '0.00', seleccion: 0 },
], [1, 1, 1, 0]);

test('el nombre sale de la configuración: bolsa y granel, sin decimales de más', () => {
  assert.equal(nombreCanal(m, 1), '2 kg embolsado');
  assert.equal(nombreCanal(m, 2), '4 kg embolsado');
  assert.equal(nombreCanal(m, 4), '7 kg a granel');
  assert.equal(nombreCanal(maq([{ canal: 1, seleccion: 1, cantidad: '4,5' }]), 1), '4,5 kg embolsado');
});

test('en las tablas técnicas se ve el botón, y el canal sin uso queda aparte', () => {
  assert.equal(nombreCanal(m, 2, 'tecnico'), '4 kg embolsado (canal 2)');
  assert.equal(nombreCanal(m, 4, 'tecnico'), '7 kg a granel (canal 4)');
  assert.equal(nombreCanal(m, 5, 'tecnico'), 'Canal 5 · sin uso');
});

test('una venta histórica usa los kg y el tipo guardados, no la config de ahora', () => {
  assert.equal(nombreCanal(m, 2, { kg: 9.7, tipo_venta: 'granel' }), '9,7 kg a granel');
  assert.equal(nombreCanal(m, 1, { kg: 3, tipo_venta: 'bolsa', registro_maquina: { kg: 2.5, tipo_venta: 'granel' } }), '3 kg embolsado');
  assert.equal(nombreCanal(m, 1, { registro_maquina: { kg: 2.5, tipo_venta: 'bolsa', canal: 1 } }), '2,5 kg embolsado');
});

test('no inventa: si falta el peso o el tipo, cae a la config y si no hay nada, a Canal N', () => {
  assert.equal(nombreCanal(m, 2, { kg: 9.7 }), '4 kg embolsado');
  assert.equal(nombreCanal(m, 2, { tipo_venta: 'granel' }), '4 kg embolsado');
  assert.equal(nombreCanal(maq([{ canal: 3, seleccion: 1, cantidad: '' }]), 3), 'Canal 3');
  assert.equal(nombreCanal(null, 2, {}), 'Canal 2');
  assert.equal(nombreCanal(m, 9), 'Canal 9');
  assert.equal(nombreCanal(m, null), '');
});

test('la selección vieja (ph1) alcanza para nombrar el canal', () => {
  const viejo = maq([{ canal: 2, cantidad: '4.00' }, { canal: 7, cantidad: '0.00' }], [2, 0]);
  assert.equal(nombreCanal(viejo, 2), '4 kg a granel');
  assert.equal(nombreCanal(viejo, 7, 'tecnico'), 'Canal 7 · sin uso');
});

test('el panel 3.23.0 muestra el nombre en la venta, el select y los canales sin uso', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /VERSION_PANEL = '3\.36\.0'/);
  assert.match(app, /import \{ nombreCanal, nombreProducto, tipoCanal \} from '\.\/nombre-canal\.js'/);
  assert.doesNotMatch(app, /simple && \/\^canal/);
  assert.match(app, /<select id="canal-/);
  assert.match(app, /canales-sin-uso-/);
  assert.match(app, /¿Entregar \$\{nombre\} sin cobro\?/);
  assert.match(app, /Entregar hielo sin cobro \(' \+ nombreCanal/);
});
