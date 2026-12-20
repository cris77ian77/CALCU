import test from 'node:test';
import assert from 'node:assert';
import * as C from '../calculos.js';

test('QR frenado por falta de hielo: texto y cartel', () => {
  const p = C.pausaQr({ qr_pausa: { activa: true, motivo: 'falta_hielo', titulo: 'Falta hielo', detalle: 'Vuelva en 30 minutos', desde_ms: 5 } });
  assert.strictEqual(p.activa, true);
  assert.strictEqual(p.cartel, 'Falta hielo · Vuelva en 30 minutos');
  assert.match(p.txt, /falta de hielo/);
  assert.strictEqual(p.desde, 5);
});
test('QR frenado por otra causa de venta detenida', () => {
  const p = C.pausaQr({ qr_pausa: { activa: true, motivo: 'venta_detenida', titulo: 'Falta hielo', detalle: 'Vuelva en 30 minutos' } });
  assert.doesNotMatch(p.txt, /falta de hielo/);
});
test('habilitada, sin dato y máquina sin el campo', () => {
  assert.strictEqual(C.pausaQr({ qr_pausa: { activa: false, motivo: 'vendiendo' } }).clave, 'habilitada');
  assert.strictEqual(C.pausaQr({ qr_pausa: { activa: false, motivo: 'estado_desconocido' } }).clave, 'sin_dato');
  assert.strictEqual(C.pausaQr({}), null);
  assert.strictEqual(C.pausaQr(null), null);
});
