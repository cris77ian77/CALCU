// Pantalla QR en Eventos y «QR» en la forma de cobro (panel 3.25.0).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../calculos.js';

test('el cobro suma el QR solo si la máquina tiene pantalla y el texto no lo dice', () => {
  assert.equal(C.textoCobro({ modelo: 'Hielo en bolsa · monedas, billetes y tarjeta' }, true), 'Hielo en bolsa · monedas, billetes, tarjeta y QR de Mercado Pago');
  assert.equal(C.textoCobro({ modelo: 'Hielo en bolsa · monedas, billetes y tarjeta' }, false), 'Hielo en bolsa · monedas, billetes y tarjeta');
  assert.equal(C.textoCobro({ modelo: 'QR en la pantalla del ESP32' }, true), 'QR en la pantalla del ESP32');
  assert.equal(C.textoCobro({ modelo: '' }, true), 'QR de Mercado Pago');
  assert.equal(C.textoCobro({ modelo: 'Monedas' }, true), 'Monedas y QR de Mercado Pago');
});

const base = { maquina_id: 'M', origen: 'servidor', monto: 3000, kg: 2, creado_ms: 1000, fecha_ms: 1000 };
test('cada cobro por QR pasa al historial con su nivel', () => {
  const vs = [
    { ...base, venta_id: 'a', estado_pago: 'aprobado', pagado_ms: 20000, resultado_ms: 32000, estado_entrega: 'pulsos_confirmados' },
    { ...base, venta_id: 'b', estado_pago: 'aprobado', pagado_ms: 40000, estado_entrega: 'falla', pulsos_enviados: 2, pulsos_previstos: 3 },
    { ...base, venta_id: 'c', estado_pago: 'vencido' },
    { ...base, venta_id: 'd', estado_pago: 'rechazado' },
    { ...base, venta_id: 'e', estado_pago: 'aprobado', pagado_ms: 50000, estado_entrega: 'pulsos_confirmados', devoluciones: [{ ms: 90000, monto: 3000 }] },
    { ...base, venta_id: 'p', prueba: true, estado_pago: 'aprobado', pagado_ms: 5 },
    { ...base, venta_id: 'h', origen: 'pukuicloud', estado_pago: 'aprobado', pagado_ms: 5 },
  ];
  const ev = C.eventosQr(vs, x => '$' + x);
  assert.equal(ev.length, 6, 'sin las de prueba ni las de la placa');
  const de = id => ev.filter(e => e.venta_id === id);
  assert.match(de('a')[0].txt, /^Cobro por QR de \$3000 · 2 kg · la máquina confirmó los pulsos en 12 s$/);
  assert.equal(de('a')[0].nivel, 'info');
  assert.equal(de('b')[0].nivel, 'falla');
  assert.match(de('b')[0].txt, /incompleta \(2 de 3\)/);
  assert.match(de('c')[0].txt, /sin pagar · venció sin pagarse/);
  assert.equal(de('c')[0].nivel, 'info');
  assert.equal(de('d')[0].nivel, 'aviso');
  assert.equal(de('e').length, 2);
  assert.ok(ev.every(e => e.origen === 'qr'));
  assert.deepEqual(ev.map(e => e.ms), [...ev.map(e => e.ms)].sort((a, b) => b - a), 'más nuevo primero');
  assert.doesNotMatch(C.eventosQr(vs)[0].txt, /\$/, 'sin formato no muestra montos');
});

test('resumen del período de la pantalla QR', () => {
  const q = C.resumenQr([
    { ...base, estado_pago: 'aprobado', pagado_ms: 21000, resultado_ms: 31000, estado_entrega: 'pulsos_confirmados' },
    { ...base, estado_pago: 'aprobado', pagado_ms: 11000, estado_entrega: 'falla' },
    { ...base, estado_pago: 'cancelado' },
    { ...base, estado_pago: 'pendiente' },
    { ...base, prueba: true, estado_pago: 'aprobado' },
  ]);
  assert.equal(q.pedidos, 4); assert.equal(q.cobrados, 2); assert.equal(q.monto, 6000);
  assert.equal(q.sinPagar, 1); assert.equal(q.esperando, 1); assert.equal(q.incompletas, 1);
  assert.equal(q.nPulsos, 1); assert.equal(q.pulsosMed, 10000);
});

test('los cambios de programa de la pantalla van al historial', () => {
  const ev = C.eventosProgramaQr([{ ms: 5, version: '1.3.0-beta.9', release: 9, orden: 'x' }, { ms: null }], 'M');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].txt, 'La pantalla quedó con la versión 1.3.0-beta.9 (revisión 9) · enviada desde el panel');
});
