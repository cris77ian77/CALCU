// Historia de bolsas (17/12/2026): continuidad en los cortes de conexión. Caso real de la 07 (14 al 16/12).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Hb from '../historia-bolsas.js';
import * as Fw from '../firmware.js';

const H = 3600000, T0 = Date.parse('2026-12-14T00:00:00-03:00');
const docs = [
  { maquina_id: 'M7', t: [T0, T0 + 5 * H], b: [246, 245] },
  { maquina_id: 'M7', t: [T0 + 59 * H, T0 + 59.1 * H, T0 + 60 * H], b: [238, 237, 236] },
  { maquina_id: 'OTRA', t: [T0], b: [10] },
];
const corte = { desde_ms: T0 + 5.1 * H, hasta_ms: T0 + 58.7 * H };
const ventas = [6, 20, 40, 40.1, 42, 58.5].map((h, i) => ({ fecha_ms: T0 + h * H, bolsas: 1, id: 'v' + i }));

test('puntos de una sola máquina, ordenados', () => {
  const p = Hb.puntosBolsas(docs, 'M7');
  assert.deepEqual(p.map(x => x.b), [246, 245, 238, 237, 236]);
});
test('serie escalonada: mantiene el valor hasta el próximo cambio', () => {
  const s = Hb.serieBolsas(Hb.puntosBolsas(docs, 'M7'), T0 + H, T0 + 61 * H);
  assert.equal(s[0].kg, 246);
  assert.equal(s.at(-1).kg, 236);
  for (let i = 1; i < s.length; i++) assert.ok(s[i].ms >= s[i - 1].ms);
});
test('corte de la 07: faltan 7 bolsas, 6 vendidas en el corte, 1 sin explicar', () => {
  const [c] = Hb.cortesBolsas(Hb.puntosBolsas(docs, 'M7'), [corte], ventas, T0, T0 + 61 * H, T0 + 61 * H);
  assert.equal(c.antes, 245); assert.equal(c.despues, 238); assert.equal(c.faltan, 7);
  assert.equal(c.vendidas, 6); assert.equal(c.sinExplicar, 1);
});
test('cortes de menos de 15 minutos no cuentan', () => {
  assert.equal(Hb.cortesBolsas(Hb.puntosBolsas(docs, 'M7'), [{ desde_ms: T0 + H, hasta_ms: T0 + H + 10 * 60000 }], [], T0, T0 + 61 * H, T0 + 61 * H).length, 0);
});
test('recarga: el contador sube', () => {
  const r = Hb.recargasBolsas([{ ms: 1, b: 18 }, { ms: 2, b: 290 }, { ms: 3, b: 289 }], 0, 10);
  assert.deepEqual(r, [{ ms: 2, de: 18, a: 290, cargadas: 272 }]);
});
test('versiones guardadas: de la más nueva a la más vieja', () => {
  const xs = ['1.0 estable', '1.3.0-beta.6', '1.1', '1.3.0-beta.1', '1.2.0'].map(version => ({ programa: 'vending-qr', version }));
  assert.deepEqual(Fw.ordenarAnteriores(xs).map(x => x.version), ['1.3.0-beta.6', '1.3.0-beta.1', '1.2.0', '1.1', '1.0 estable']);
});
