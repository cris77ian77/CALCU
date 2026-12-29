// ICE-450-06 con cobro Point Smart (3.37.0, 29/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../calculos.js';
import * as Fw from '../firmware.js';
import * as Fa from '../facturas.js';
import { generarDemo } from '../demo.js';
const T = Date.parse('2026-12-29T15:00:00Z'), H = 3600000;
const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const maq = (pausa = {}, extra = {}) => ({ id: 'VENDING-2', tipo: 'vending', mcn: 'X', modelo: 'QR y cobro en la Point Smart',
  tec: { equipo: 'viejo', terminal_id: 'T-VIEJA', ultimo_contacto_ms: T - 26 * 24 * H, en_linea: false, umbral_s: 60 },
  cobro: { sistema: 'Point Smart', equipo: 'esp-03', terminal_id: 'T-06', ultima_actividad_ms: T - H, ultima_actividad_que: 'pidio_cobro', productos: [{ id: 1, precio: 2000 }],
    medios: { qr: { estado: 'inicia', ultimo_ms: T - H, ultimo_pago_ms: T - 2 * H }, tarjeta: { estado: 'no_inicia', error: 'already_queued_order_on_terminal', ultimo_ms: T } } },
  qr_pausa: { activa: false, alcance: 'ventas', manual_habilitada: true, pantalla: 'esp-03', ...pausa,
    control: { pausaManual: { activa: false }, maquina: { faltaHielo: false, ventaDetenida: false, disponible: true, porque: '', origen: 'pukuicloud', updatedAt: T }, ...(pausa.control || {}) } }, ...extra });
const con = (manual, maquina) => maq({ activa: true, control: { pausaManual: { activa: manual }, maquina: { faltaHielo: false, ventaDetenida: false, disponible: true, porque: '', origen: 'pukuicloud', updatedAt: T, ...maquina } } });

test('el cobro sale del servidor Point Smart y no del kiosco anterior', () => {
  const t = C.tecCobro(maq());
  assert.deepEqual([t.equipo, t.terminal_id, t.productos.length, t.ultimo_contacto_ms], ['esp-03', 'T-06', 1, undefined]);
  assert.equal(C.ultimaActividad(maq(), T).ms, T - H);
  const vieja = { tec: { equipo: 'a' } }; assert.equal(C.tecCobro(vieja), vieja.tec, 'las demás máquinas no cambian');
  assert.equal(C.cobroPoint({ cobro: { sistema: 'QR fire-000', equipo: 'fire-000' } }), null);
});
test('estado de cada medio de pago', () => {
  const [qr, tj] = C.estadoMedios(maq());
  assert.equal(qr.clave, 'ok'); assert.equal(tj.clave, 'falla'); assert.match(tj.porque, /orden trabada/);
});
test('disponibilidad: sin conexión, apagada o sin hielo frenan aunque no haya pausa manual', () => {
  assert.equal(C.ventaQr(maq()).bloqueada, false);
  for (const [m, causa] of [[con(false, { faltaHielo: true }), 'falta_hielo'], [con(false, { ventaDetenida: true }), 'venta_detenida'], [con(false, { faltaHielo: null, disponible: false, porque: 'sin_conexion' }), 'no_disponible'], [con(true, {}), 'pausa_manual']]) {
    const v = C.ventaQr(m); assert.deepEqual([v.bloqueada, v.causas, v.todas, v.ventas], [true, [causa], true, 'ventas']);
  }
  assert.deepEqual(C.ventaQr(con(true, { faltaHielo: true })).causas, ['pausa_manual', 'falta_hielo']);
});
test('la 03 y la 07 siguen con «ventas QR» y su propia lista de órdenes', () => {
  const m = maq({ alcance: undefined, control: { pausaManual: { activa: false }, maquina: { faltaHielo: false, ventaDetenida: false, origen: 'pukuicloud', updatedAt: T } } });
  const v = C.ventaQr(m); assert.deepEqual([v.todas, v.ventas, v.bloqueada], [false, 'ventas QR', false]);
  assert.match(app, /point \? 'vending_comandos_point' : 'vending_comandos_qr'/); assert.match(app, /point \? 'pausa_ventas' : 'pausa_qr'/);
});
test('la pantalla esp-03 es de VENDING-2 y no comparte programa con la 07', () => {
  const p = Fw.PANTALLAS.find(x => x.equipo === 'esp-03'); assert.deepEqual([p.maquina_id, p.modelo], ['VENDING-2', 'ICE-450-06']);
  assert.equal(new Set(Fw.PANTALLAS.map(x => x.maquina_id)).size, Fw.PANTALLAS.length);
  assert.equal(Fw.pantallaDeMaquina(maq(), Fw.PANTALLAS, new Map()).equipo, 'esp-03');
  const d = Fw.demoFirmware(T); assert.equal(Fw.compilacionesPara(d.catalogo, 'esp-03', d.equipos.find(e => e.equipo === 'esp-03')).length, 0);
});
test('una venta de la Point ya entregada se cruza con lo que anotó la máquina y no se cuenta dos veces', () => {
  const p = { id: 'point-06-O1', origen: 'mercadopago_point', maquina_id: 'VENDING-2', order_id: 'O1', venta_id: 'V1', estado_pago: 'aprobado', estado_entrega: 'entregada', prueba: false, fecha_ms: T, monto: 2000, kg: 2, medio: 'tarjeta' };
  const r = { id: 'V2_x', origen: 'pukuicloud', maquina_id: 'VENDING-2', venta_id: 'x', estado_pago: 'aprobado', estado_entrega: 'no_corresponde', medio: 'monedas', fecha_ms: T + 20000, monto: 2000, kg: 2, bolsas: 1, canal: '1' };
  const x = C.consolidarMaquinas([p, r].map(C.ventaPoint), T + 2 * H);
  assert.equal(x.ventas.length, 1); assert.deepEqual([x.emparejadas, x.ventas[0].medio, x.ventas[0].bolsas, x.ventas[0].estado_entrega], [1, 'tarjeta', 1, 'pulsos_confirmados']);
  assert.equal(C.ventaPoint(r), r);
});
test('una venta de la Point sin factura aparece como pendiente', () => {
  const v = (o, ms) => ({ id: o, order_id: o, venta_id: o, maquina_id: 'VENDING-2', origen: 'mercadopago_point', estado_pago: 'aprobado', estado_entrega: 'pulsos_confirmados', monto: 2000, fecha_ms: ms });
  const f = [{ id: 'O1', order_id: 'O1', maquina_id: 'VENDING-2', estado: 'emitida', venta_ms: T - 5 * H, total: 2000 }];
  const r = Fa.resumenFacturas(f, [v('O1', T - 5 * H), v('O2', T - H)], { desde: T - 24 * H, hasta: T + H, ahora: T });
  assert.deepEqual(r.sinFactura.map(x => x.venta.order_id), ['O2']);
});
test('la demo trae la máquina Point Smart completa', () => {
  const m = generarDemo(T).maquinas['DEMO-02']; assert.ok(C.cobroPoint(m)); assert.equal(C.ventaQr(m).todas, true); assert.equal(C.estadoMedios(m).length, 2);
});
