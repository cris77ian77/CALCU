// OTA de las pantallas (17/12/2026): el catálogo separa la versión del programa de la compilación
// y de las pantallas con las que es compatible; las órdenes respetan esa separación.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('la ficha de la pantalla se encuentra por la máquina, por el cobro o por la ficha viva', () => {
  const equipos = new Map([
    ['fire-001', { id: 'fire-001', equipo: 'fire-001', maquina_id: 'VENDING-1', confirmado: { programa: 'firmware-mantenimiento-pulsos', version: '1.3.0-beta.7', release: 7 }, ultima_conexion_ms: T - 60000 }],
    ['fire-002', { id: 'fire-002', equipo: 'fire-002', maquina_id: 'HIELO-ABF7F4CAC80596A2', confirmado: { programa: 'firmware-mantenimiento-pulsos', version: '1.4.0', release: 8 }, ultima_conexion_ms: T - 20 * 60000 }],
    ['fire-009', { id: 'fire-009', maquina_id: 'HIELO-OTRA', confirmado: { version: '9.9.9', release: 3 }, ultima_conexion_ms: T }],
  ]);
  const a = Fw.pantallaDeMaquina({ id: 'VENDING-1' }, Fw.PANTALLAS, equipos);
  assert.equal(a.equipo, 'fire-001');
  assert.equal(a.modelo, 'ICE-450-03');
  assert.equal(a.confirmado.version, '1.3.0-beta.7');
  assert.equal(a.ultima_conexion_ms, T - 60000);
  const b = Fw.pantallaDeMaquina({ id: 'HIELO-ABF7F4CAC80596A2', cobro: { equipo: 'fire-002' } }, Fw.PANTALLAS, equipos);
  assert.equal(b.equipo, 'fire-002');
  assert.equal(b.modelo, 'ICE-450-07');
  const porCobro = Fw.pantallaDeMaquina({ id: 'HIELO-OTRA', cobro: { equipo: 'fire-009' } }, Fw.PANTALLAS, equipos);
  assert.equal(porCobro.equipo, 'fire-009');
  assert.equal(porCobro.confirmado.version, '9.9.9');
  const soloLista = Fw.pantallaDeMaquina({ id: 'HIELO-OTRA' }, Fw.PANTALLAS, equipos);
  assert.equal(soloLista.equipo, 'fire-009');
  assert.equal(Fw.pantallaDeMaquina({ id: 'VENDING-1', cobro: { equipo: 'fire-002' } }, Fw.PANTALLAS, equipos).equipo, 'fire-002');
  assert.equal(Fw.pantallaDeMaquina({ id: 'SIN-PANTALLA' }, Fw.PANTALLAS, equipos), null);
  assert.equal(Fw.pantallaDeMaquina(null, Fw.PANTALLAS, equipos), null);
  const lista = [...equipos.values()];
  assert.equal(Fw.pantallaDeMaquina({ id: 'VENDING-1' }, Fw.PANTALLAS, lista).equipo, 'fire-001');
});

test('el programa visible es el confirmado por la placa y, si no hay, el cargado a mano', () => {
  const manual = { programa: 'firmware-mantenimiento-pulsos', version: '1.2.0', version_fecha: '27/11/2026' };
  const con = Fw.textoProgramaVisible(manual, { confirmado: { programa: 'firmware-mantenimiento-pulsos', version: '1.3.0-beta.7', release: 7, ms: T } }, () => '08/12/2026');
  assert.equal(con.origen, 'confirmado');
  assert.equal(con.programa, 'firmware-mantenimiento-pulsos');
  assert.equal(con.ver, 'v1.3.0-beta.7');
  assert.equal(con.nota, 'revisión 7 · 08/12/2026');
  assert.equal(con.fecha, '');
  const sinFecha = Fw.textoProgramaVisible(manual, { confirmado: { version: '2.0.0', release: 1 } });
  assert.equal(sinFecha.origen, 'confirmado');
  assert.equal(sinFecha.ver, 'v2.0.0');
  assert.equal(sinFecha.nota, 'revisión 1');
  const respaldo = Fw.textoProgramaVisible(manual, { confirmado: null });
  assert.equal(respaldo.origen, 'manual');
  assert.equal(respaldo.ver, 'v1.2.0');
  assert.equal(respaldo.nota, '27/11/2026');
  const protocolo = Fw.textoProgramaVisible({ programa: 'Vending Point Smart', version: 'protocolo 2', version_fecha: '26/11/2026' }, null);
  assert.equal(protocolo.ver, 'protocolo 2');
  assert.equal(protocolo.nota, '26/11/2026');
  const vacio = Fw.textoProgramaVisible({}, { confirmado: {} });
  assert.equal(vacio.origen, 'manual');
  assert.equal(vacio.visible, false);
});

test('el programa de la máquina lo ve solo el fabricante', () => {
  assert.equal(Fw.veProgramaMaquina({ rol: 'admin', simple: false }), true);
  assert.equal(Fw.veProgramaMaquina({ rol: 'admin', simple: true }), false);
  for (const rol of ['dueno', 'tecnico', 'empleado', 'lectura']) assert.equal(Fw.veProgramaMaquina({ rol, simple: false }), false, rol);
  assert.equal(Fw.veProgramaMaquina({ rol: 'demo', demo: true, demoDueno: false, simple: false }), true);
  assert.equal(Fw.veProgramaMaquina({ rol: 'demo', demo: true, demoDueno: true, simple: false }), false);
  assert.equal(Fw.veProgramaMaquina({ rol: 'demo', demo: true, demoDueno: false, simple: true }), false);
});

test('el panel 3.24.0 usa la conexión real y esconde el programa fuera del fabricante', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const reglas = readFileSync(new URL('../firestore.fragment.rules', import.meta.url), 'utf8');
  assert.match(app, /VERSION_PANEL = '3\.26\.0'/);
  assert.match(app, /Fw\.pantallaDeMaquina\(m, Fw\.PANTALLAS, S\.fw\.equipos\)/);
  assert.match(app, /C\.textoConexionCobro\(/);
  assert.match(app, /Fw\.veProgramaMaquina\(\{ rol: S\.rol, simple: esSimple\(\), demo: DEMO, demoDueno: DEMO_DUENO \}\)/);
  assert.match(app, /else suscribirEquiposPantalla\(\)/);
  assert.match(app, /if \(e && e\.code === 'permission-denied'\) return/);
  assert.match(app, /ultima_conexion_ms: msDe\(d\.ultima_conexion_ms\)/);
  assert.match(app, /Última conexión del cobro/);
  const selector = app.slice(app.indexOf('function vSelector'), app.indexOf('function hieloActual'));
  const inicio = app.slice(app.indexOf('function vInicio('), app.indexOf('function textoCorteInstalacion'));
  const ficha = app.slice(app.indexOf('function vMaquinas'), app.indexOf('function maquinasDeUsuario'));
  const simple = app.slice(app.indexOf('function textoEstadoSimple'), app.indexOf('function armarAvisos'));
  assert.match(selector, /htmlProgramaSelector\(m\)/);
  assert.match(inicio, /htmlProgramaInicio\(m\)/);
  assert.match(ficha, /htmlProgramaFicha\(m\)/);
  assert.doesNotMatch(selector + inicio + ficha, /m\.programa/);
  assert.doesNotMatch(simple, /Programa|programaVisible/);
  assert.match(simple, /conexionCobro\(m/);
  assert.match(reglas, /PENDIENTE DE PUBLICAR \(panel 3\.24\.0\)/);
  assert.match(reglas, /match \/vending_firmware_equipos\/\{equipo\}/);
  assert.match(reglas, /allow read: if veMaquina\(resource\.data\.maquina_id\)/);
  assert.match(reglas, /allow write: if false/);
});
