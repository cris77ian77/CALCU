// Clientes habituales (3.38.0). node --test panel-vending/pruebas/habituales.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../habituales.js';
import * as C from '../calculos.js';
import * as Fa from '../facturas.js';
import { TABS_SIMPLE, TABS_OCULTAS_EN_SIMPLE } from '../vista.js';

const leer = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const T = 1798600000000, H1 = 3600000, todo = '/panel/resumen?desde=0&hasta=9999999999999';

test('demo: las cuentas cuadran con sus movimientos y las ventas son del banco', async () => {
  const api = H.apiDemo(T), d = await api(todo);
  assert.equal(d.equipos[0].maquina_id, 'BANCO-ESP04');
  assert.ok(d.ventas.length >= 6 && d.ventas.every(v => v.prueba === true && v.maquina_id === 'BANCO-ESP04'));
  assert.deepEqual([...new Set(d.ventas.map(v => v.medio))].sort(), ['cliente_habitual', 'qr_simulado']);
  for (const c of d.cuentas) {
    const f = await api('/panel/cuentas/' + c.id);
    assert.equal(f.movimientos.reduce((s, m) => s + m.importe, 0), c.saldo);
    assert.equal(f.ventas.filter(v => v.estado === 'revision').reduce((s, v) => s + v.precio, 0), c.reservado);
    if (c.tipo === 'prepago') assert.ok(c.saldo >= 0);
  }
});
test('las ventas de prueba nunca aparecen como de la 03, la 06 o la 07', async () => {
  const { ventas } = await H.apiDemo(T)(todo);
  for (const m of ['VENDING-1', 'VENDING-2', 'HIELO-ABF7F4CAC80596A2']) assert.equal(H.ventasDe(ventas, m, 0, 9e15).length, 0);
  assert.equal(H.ventasDe(ventas, '', 0, 9e15).length, ventas.length);
  // aunque alguna llegara a la lista general de ventas, los cálculos la dejan afuera
  const real = { id: 'r', maquina_id: 'HIELO-ABF7F4CAC80596A2', prueba: false, estado_pago: 'aprobado', monto: 5000, kg: 4, fecha_ms: T, medio: 'qr' };
  const coladas = ventas.map(v => ({ ...v, fecha_ms: v.creada_ms, monto: v.debito, estado_pago: 'aprobado' }));
  const solo = C.totales([real], [], 0, 9e15, 9e15), con = C.totales([real, ...coladas], [], 0, 9e15, 9e15);
  assert.deepEqual([con.ventas, con.bruto, con.kg], [solo.ventas, solo.bruto, solo.kg]);
  assert.equal(coladas.filter(C.esComercial).length, 0);
});
test('el panel no mezcla estas ventas con vending_ventas ni con facturas', () => {
  const src = leer('habituales.js'), app = leer('app.js');
  assert.doesNotMatch(src, /vending_ventas'|S\.ventas|fb\.|firestore/);
  assert.doesNotMatch(leer('facturas.js'), /habitual/);
  assert.equal((app.match(/habituales\.tarjetaVentas\(\)/g) || []).length, 1);
  assert.ok(Fa);
});
test('solo administradores: ni dueños, ni empleados, ni la vista simple', () => {
  const app = leer('app.js');
  assert.match(app, /const veHabituales = \(\) => !esSimple\(\) && \(S\.rol === 'admin' \|\| \(S\.rol === 'demo' && !DEMO_DUENO\)\)/);
  assert.match(app, /habituales: !veHabituales\(\)/); assert.match(app, /S\.tab === 'habituales' && !veHabituales\(\)/);
  assert.ok(TABS_OCULTAS_EN_SIMPLE.includes('habituales') && !TABS_SIMPLE.includes('habituales'));
  assert.match(leer('index.html'), /data-tab="habituales" hidden/);
});
test('resumen: cuenta lo entregado, aparta lo dudoso y no suma lo que no salió', async () => {
  const { ventas } = await H.apiDemo(T)(todo), r = H.resumenVentas(ventas.filter(H.esHabitual));
  assert.deepEqual([r.n, r.revision, r.prepago, r.postpago, r.monto], [5, 1, 2, 3, 23000]);
});
test('máquina virtual: el pago simulado se ve, y no se confunde con una compra de cliente habitual', async () => {
  const api = H.apiDemo(T), o = (await api(todo)).ventas.find(v => v.estado === 'esperando_pago');
  assert.equal(H.pagoTxt(o), 'Esperando'); await api(`/panel/ordenes/${o.id}/pago`, { accion: 'aprobar' });
  const v = (await api(todo)).ventas.find(x => x.id === o.id); assert.deepEqual([v.estado, H.pagoTxt(v), H.esHabitual(v)], ['pagada', 'Simulado, aprobado', false]);
  assert.equal(H.pagoTxt({ medio: 'cliente_habitual', estado: 'reservada' }), 'Reservado'); assert.equal(H.pagoTxt({ medio: 'cliente_habitual', estado: 'entregada', tipo_cuenta: 'postpago' }), 'A cuenta corriente');
  assert.match(leer('habituales.js'), /\.filter\(esHabitual\), maquina/);
});
test('exportación: medio aparte, débito, saldos, pulsos y entrega; el DNI va tapado', async () => {
  const ventas = (await H.apiDemo(T)(todo)).ventas.filter(H.esHabitual), f = H.filasExport(ventas, { fecha: String, hora: String }), col = k => f[0].indexOf(k);
  assert.equal(f.length, ventas.length + 1);
  for (const fila of f.slice(1)) { assert.equal(fila.length, f[0].length); assert.equal(fila[col('Medio')], 'Cliente habitual'); assert.equal(fila[col('Prueba')], 'Sí'); assert.match(fila[col('DNI')], /^•••\d{3}$/); }
  const v = f.find(x => x[col('Entrega')] === 'Entregada'); assert.equal(v[col('Saldo anterior')] - v[col('Débito aplicado')], v[col('Saldo posterior')]);
  assert.equal(H.celdaCsv('=1+1'), "'=1+1"); assert.equal(H.celdaCsv(-5000), '-5000'); assert.equal(H.celdaCsv('a;b'), '"a;b"');
});
test('buscar: por nombre sin acentos, empresa o los últimos números del DNI', async () => {
  const { cuentas } = await H.apiDemo(T)(todo), q = x => cuentas.filter(c => H.coincide(c, x)).map(c => c.nombre);
  assert.deepEqual(q('dario'), ['Darío Prueba']); assert.deepEqual(q('bar de'), ['Bruno Ejemplo']); assert.deepEqual(q('222'), ['Ana Muestra']); assert.equal(q('').length, 4);
});
test('demo: crear, cargar, suspender, resolver y clave dejan registro', async () => {
  const api = H.apiDemo(T), n = await api('/panel/cuentas', { dni: '28000111', nombre: 'Eva Nueva', tipo: 'prepago', maquinas: ['BANCO-ESP04'] }), id = n.cuenta.id;
  await assert.rejects(api('/panel/cuentas', { dni: '28000111', nombre: 'Otra', tipo: 'prepago', maquinas: [] }), /ya tiene cuenta/);
  await api(`/panel/cuentas/${id}/movimientos`, { importe: 5000, forma: 'efectivo', motivo: 'Carga' });
  await assert.rejects(api(`/panel/cuentas/${id}/movimientos`, { importe: -6000, forma: 'correccion', motivo: 'Resta' }), /negativa/);
  await api(`/panel/cuentas/${id}/clave/ver`, {}); await api(`/panel/cuentas/${id}/estado`, { estado: 'suspendida', motivo: 'Prueba' });
  const f = await api('/panel/cuentas/' + id); assert.equal(f.cuenta.saldo, 5000); assert.deepEqual(f.auditoria.map(a => a.accion), ['cuenta_suspendida', 'clave_vista', 'cuenta_creada']);
  const o = (await api(todo)).revision.find(H.esHabitual); await api(`/panel/ordenes/${o.id}/resolver`, { decision: 'devolver', motivo: 'No salió' });
  assert.equal((await api('/panel/cuentas/' + o.cuenta_id)).cuenta.reservado, 0);
});
test('el pedido lleva la sesión en el encabezado y nunca datos del cliente en la dirección', async t => {
  const vistos = []; t.mock.method(globalThis, 'fetch', async (u, o) => { vistos.push([u, o]); return new Response('{"cuenta_id":null}', { status: 200 }); });
  await H.crearApi({ token: async () => 'tk' })('/panel/buscar', { dni: '30111222' });
  assert.equal(vistos[0][0], H.URL_SERVICIO + '/panel/buscar'); assert.equal(vistos[0][1].headers.Authorization, 'Bearer tk'); assert.ok(!vistos[0][0].includes('30111222'));
  assert.doesNotMatch(leer('habituales.js'), /console\.|localStorage/);
});
