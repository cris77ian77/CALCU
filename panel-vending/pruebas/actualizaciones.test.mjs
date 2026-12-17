// El historial de actualizaciones tiene que acompañar cada versión del panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACTUALIZACIONES } from '../actualizaciones.js';

const ms = f => { const [d, m, a] = f.split('/').map(Number); return Date.UTC(a, m - 1, d); };

test('historial: cada entrada completa y de la más nueva a la más vieja', () => {
  assert.ok(ACTUALIZACIONES.length > 5);
  for (const a of ACTUALIZACIONES) {
    assert.match(a.fecha, /^\d{2}\/\d{2}\/\d{4}$/, a.titulo);
    assert.ok(a.titulo && a.cambios?.length && a.partes?.length, a.fecha);
  }
  for (let i = 1; i < ACTUALIZACIONES.length; i++) assert.ok(ms(ACTUALIZACIONES[i - 1].fecha) >= ms(ACTUALIZACIONES[i].fecha), ACTUALIZACIONES[i].titulo);
});

test('historial: la versión del panel en uso tiene su entrada arriba de todo', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const v = app.match(/VERSION_PANEL = '([\d.]+)'/)[1];
  assert.equal(ACTUALIZACIONES.find(a => a.version)?.version, v, 'agregá en actualizaciones.js qué cambió en la versión ' + v);
  // solo administradores; en la demo (no la del dueño) se ve con datos de muestra para probar el catálogo de programas
  assert.match(app, /actualizaciones: simple \|\| \(S\.rol !== 'admin' && !verFirmware\(\)\)/);
  assert.match(app, /const verFirmware = \(\) => !esSimple\(\) && \(S\.rol === 'admin' \|\| \(DEMO && !DEMO_DUENO\)\)/);
});