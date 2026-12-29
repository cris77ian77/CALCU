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

// Pausa manual desde el panel (22/12/2026)
const conControl = (pausa, faltaHielo, ventaDetenida, origen = 'pukuicloud') => ({ qr_pausa: { activa: pausa || !!faltaHielo || !!ventaDetenida, manual_habilitada: true,
  control: { pausaManual: { activa: pausa, motivo: 'limpieza', updatedAt: 9, updatedBy: 'a@x.com' }, maquina: { faltaHielo, ventaDetenida, origen } } } });
test('estado efectivo: cualquiera de las tres causas frena y se muestran separadas', () => {
  const v = (...a) => C.ventaQr(conControl(...a));
  assert.deepStrictEqual([v(false, false, false).bloqueada, v(false, false, false).etiqueta], [false, 'Ventas activas']);
  assert.deepStrictEqual(v(true, false, false).causas, ['pausa_manual']);
  assert.deepStrictEqual(v(true, true, true).causas, ['pausa_manual', 'falta_hielo', 'venta_detenida']);
  assert.strictEqual(v(false, true, false).etiqueta, 'Falta hielo');
  assert.strictEqual(v(false, false, true).etiqueta, 'Venta detenida');
  assert.deepStrictEqual([v(true, false, false).manual.por, v(true, false, false).manual.ms], ['a@x.com', 9]);
});
test('una señal desconocida no se muestra como hielo disponible', () => {
  const sin = C.ventaQr(conControl(false, null, null, null)), corte = C.ventaQr(conControl(true, null, null));
  assert.strictEqual(sin.hielo.txt, 'Estado de hielo no conectado');
  assert.strictEqual(corte.hielo.clave, 'sin_dato');
  assert.strictEqual(C.ventaQr(conControl(false, null, false)).hielo.clave, 'sin_dato');
  assert.strictEqual(C.pausaQr(conControl(false, null, null, null)).clave, 'sin_dato');
  assert.match(C.pausaQr(conControl(true, true, true)).txt, /pausa manual.*falta de hielo/);
});
test('el panel solo deja la orden: no escribe señales de la máquina ni el estado del QR', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /accion: point \? 'pausa_ventas' : 'pausa_qr', activa, motivo,/);
  assert.doesNotMatch(app, /guardarMaquina\([^)]*(qr_pausa|faltaHielo|ventaDetenida)/);
  const i = app.indexOf("async function enviarPausaQr"), f = app.slice(i, app.indexOf('\nfunction ', i));
  assert.doesNotMatch(f, /setDoc|updateDoc|vending_maquinas'/);
});
