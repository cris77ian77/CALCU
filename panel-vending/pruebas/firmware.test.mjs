// OTA de las pantallas (17/12/2026): el catálogo separa la versión del programa de la compilación
// y de las pantallas con las que es compatible; las órdenes respetan esa separación.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Fw from '../firmware.js';

const T = 1797480000000;
const base = { aplicacion: 'firmware-mantenimiento-pulsos', nombre: 'Programa X', version: '2.0.0', funciones: ['ota'], publicada_ms: T, disponible: true, verificacion: { ok: true } };
const comp = (id, equipos, release = 9, asignacion = 'remota') => ({ ...base, id: Fw.idPaquete('programa-x', '2.0.0', id),
  compilacion: { id, placa: 'waveshare-esp32-s3-touch-lcd-4-3b', release, equipos, asignacion } });
const ficha = (equipo, release = 7) => ({ equipo, placa: 'waveshare-esp32-s3-touch-lcd-4-3b', confirmado: release ? { version: 'x', release } : null });

test('una versión con dos compilaciones queda agrupada como una sola versión del programa', () => {
  const g = Fw.agruparCatalogo([comp('para-001', ['fire-001']), comp('para-002', ['fire-002'])]);
  assert.equal(g.length, 1);
  assert.equal(g[0].versiones.length, 1);
  assert.equal(g[0].versiones[0].version, '2.0.0');
  assert.deepEqual(g[0].versiones[0].compilaciones.map(c => c.compilacion.equipos[0]).sort(), ['fire-001', 'fire-002']);
});
test('a cada pantalla se le ofrece solo la compilación firmada para ella', () => {
  const cat = [comp('para-001', ['fire-001']), comp('para-002', ['fire-002'])];
  assert.deepEqual(Fw.compilacionesPara(cat, 'fire-001', ficha('fire-001')).map(x => x.paquete.compilacion.id), ['para-001']);
  assert.deepEqual(Fw.compilacionesPara(cat, 'fire-002', ficha('fire-002')).map(x => x.paquete.compilacion.id), ['para-002']);
  assert.match(Fw.motivoNoCompatible(cat[1], 'fire-001', ficha('fire-001')), /no está firmada para la pantalla fire-001/);
});
test('el piloto legacy-manual se muestra pero no se puede mandar desde el panel', () => {
  const p = comp('piloto', ['fire-001'], 7, 'legacy-manual');
  const [x] = Fw.compilacionesPara([p], 'fire-001', ficha('fire-001', 6));
  assert.ok(x, 'aparece en la lista de la pantalla');
  assert.match(x.motivo, /Buscar actualización/);
});
test('sin alta, retirada, verificación fallida u otra placa: no se manda', () => {
  const f = ficha('fire-001');
  assert.match(Fw.motivoNoCompatible({ ...comp('a', ['fire-001']), disponible: false }, 'fire-001', f), /no se dio de alta/);
  assert.match(Fw.motivoNoCompatible({ ...comp('a', ['fire-001']), retirada: true }, 'fire-001', f), /retirado/);
  assert.match(Fw.motivoNoCompatible({ ...comp('a', ['fire-001']), verificacion: { ok: false } }, 'fire-001', f), /verificación/);
  assert.match(Fw.motivoNoCompatible(comp('a', ['fire-001']), 'fire-001', { ...f, placa: 'otra-placa' }), /otra placa/);
});
test('solo revisiones mayores a la confirmada', () => {
  assert.equal(Fw.motivoNoCompatible(comp('a', ['fire-001'], 9), 'fire-001', ficha('fire-001', 8)), null);
  assert.match(Fw.motivoNoCompatible(comp('a', ['fire-001'], 9), 'fire-001', ficha('fire-001', 9)), /revisiones mayores/);
});
test('una pantalla con una orden en curso no recibe otra', () => {
  const p = comp('a', ['fire-001']);
  const abiertas = [{ equipo: 'fire-001', estado: 'esperando_conexion' }];
  assert.match(Fw.validarNuevaOrden({ equipo: 'fire-001', paquete: p, ficha: ficha('fire-001'), ordenes: abiertas }), /orden en curso/);
  assert.equal(Fw.validarNuevaOrden({ equipo: 'fire-001', paquete: p, ficha: ficha('fire-001'), ordenes: [{ equipo: 'fire-001', estado: 'instalada' }] }), null);
});
test('se cancela solo antes de que la placa empiece a instalar', () => {
  for (const e of ['pendiente', 'esperando_conexion', 'esperando_fin_venta']) assert.equal(Fw.puedeCancelar({ estado: e }), true, e);
  for (const e of ['descargando', 'verificando_arranque', 'instalada', 'fallo', 'volvio_anterior']) assert.equal(Fw.puedeCancelar({ estado: e }), false, e);
});
test('ficha: sin informe de la placa dice «Versión sin confirmar» y muestra la versión pedida aparte', () => {
  const p = comp('a', ['fire-001']);
  const f = Fw.fichaPantalla({ equipo: 'fire-001', confirmado: null }, [{ id: 'o1', equipo: 'fire-001', estado: 'esperando_conexion', paquete: p.id, creado_ms: T }], [p]);
  assert.equal(f.sinConfirmar, true);
  assert.equal(f.confirmadoTxt, 'Versión sin confirmar');
  assert.equal(f.orden.id, 'o1');
  assert.equal(f.pedida.compilacion.id, 'a');
});
test('los ids del catálogo no llevan barras (Firestore)', () => {
  assert.equal(Fw.idPaquete('ota-y-qr-de-factura', '1.3.0-beta.7', 'waveshare-43b-piloto'), 'ota-y-qr-de-factura__1.3.0-beta.7__waveshare-43b-piloto');
  assert.ok(!Fw.idPaquete('a/b', 'c d', 'e').includes('/'));
});
test('la demo trae el piloto real como manual y la muestra remota solo para fire-001', () => {
  const d = Fw.demoFirmware(T);
  const piloto = d.catalogo.find(c => c.version === '1.3.0-beta.7');
  assert.equal(piloto.compilacion.asignacion, 'legacy-manual');
  assert.deepEqual(piloto.compilacion.equipos, ['fire-001']);
  assert.equal(Fw.compilacionesPara(d.catalogo, 'fire-002', d.equipos[1]).length, 0);
});
