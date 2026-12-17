import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../clave-fabricante.js';

const SAL = '00112233445566778899aabbccddeeff';
const orden = { maquina_id: 'HIELO-ABF7F4CAC80596A2', accion: 'control', dato: '4', uid: 'u1', ms: 1797500000000 };

test('la huella es siempre la misma para la misma clave y sal, y cambia con la sal', async () => {
  const a = await K.huella('clave-de-prueba', SAL, 1000), b = await K.huella('clave-de-prueba', SAL, 1000);
  assert.equal(a, b); assert.ok(K.esHex(a, 64));
  assert.notEqual(a, await K.huella('clave-de-prueba', 'ffeeddccbbaa99887766554433221100', 1000));
  assert.notEqual(a, await K.huella('clave-de-prueb4', SAL, 1000));
});

test('la firma vale solo para esa orden: otra máquina, dato, usuario u hora no pasan', async () => {
  const h = await K.huella('clave-de-prueba', SAL, 1000);
  const c = { ...orden, firma: await K.firmarOrden(h, orden) };
  assert.equal(await K.ordenValida(h, c), true);
  for (const cambio of [{ maquina_id: 'VENDING-1' }, { dato: '5' }, { uid: 'u2' }, { ms: orden.ms + 1 }])
    assert.equal(await K.ordenValida(h, { ...c, ...cambio }), false, JSON.stringify(cambio));
  assert.equal(await K.ordenValida(await K.huella('otra-clave', SAL, 1000), c), false);
  assert.equal(await K.ordenValida(h, { ...orden }), false);   // sin firma
});

test('solo Bloquear y Desbloquear piden clave', () => {
  assert.equal(K.pideClave({ accion: 'control', dato: '4' }), true);
  assert.equal(K.pideClave({ accion: 'control', dato: '5' }), true);
  for (const d of ['1', '2', '3', '6', '7']) assert.equal(K.pideClave({ accion: 'control', dato: d }), false);
  assert.equal(K.pideClave({ accion: 'actualizar' }), false);
});

test('cambio de clave: la huella nueva viaja cifrada y solo la abre la clave vieja', async () => {
  const vieja = await K.huella('clave-vieja', SAL, 1000), nuevaSal = K.nuevaSal(), nueva = await K.huella('clave-nueva', nuevaSal, 1000);
  const c = { uid: 'u1', ms: 1797500000000, nueva_sal: nuevaSal };
  const { firma, nueva: cifrada } = await K.armarCambio(vieja, nueva, c);
  assert.notEqual(cifrada, nueva);
  assert.equal(await K.abrirCambio(vieja, { ...c, firma, nueva: cifrada }), nueva);
  assert.equal(await K.abrirCambio(await K.huella('otra', SAL, 1000), { ...c, firma, nueva: cifrada }), null);
  assert.equal(await K.abrirCambio(vieja, { ...c, uid: 'u2', firma, nueva: cifrada }), null);
});

test('5 intentos equivocados frenan 15 minutos y después se empieza de cero', () => {
  let r; const t = 1000;
  for (let i = 0; i < 4; i++) { r = K.anotarFallo(r, t); assert.equal(K.frenadoMs(r, t), 0); }
  r = K.anotarFallo(r, t);
  assert.equal(K.frenadoMs(r, t), K.FRENO_MS);
  assert.equal(K.frenadoMs(r, t + K.FRENO_MS), 0);
  assert.deepEqual(K.anotarFallo(r, t + K.FRENO_MS + 1), { n: 1 });
});

test('la clave nueva pide largo mínimo y repetirla igual', () => {
  assert.match(K.validarNueva('abc', 'abc'), /al menos/);
  assert.match(K.validarNueva('abcdef', 'abcdeg'), /no coinciden/);
  assert.equal(K.validarNueva('abcdef', 'abcdef'), '');
});
