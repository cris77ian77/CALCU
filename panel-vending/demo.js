// Datos de MUESTRA para la demo pública del panel. No son ventas reales.
// Se generan con una semilla fija para que la demo se vea igual cada vez.
import { DIA, inicioDia, partesAR } from './calculos.js';

function azar(semilla) {
  let a = semilla >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const elegir = (r, pesos) => { let x = r() * pesos.reduce((s, p) => s + p[1], 0); for (const [v, p] of pesos) { x -= p; if (x <= 0) return v; } return pesos[0][0]; };

const CATALOGO = [
  { id: 1, nombre: '2 kg', detalle: 'En bolsa', kg: 2, bolsas: 1, canal: 1 },
  { id: 2, nombre: '4 kg', detalle: 'En bolsa', kg: 4, bolsas: 1, canal: 2 },
  { id: 3, nombre: '5 kg', detalle: 'A granel', kg: 5, bolsas: 0, canal: 3 },
  { id: 4, nombre: '7 kg', detalle: 'A granel', kg: 7, bolsas: 0, canal: 4 },
];
const precio = (id, ms, cambio) => ({ 1: ms < cambio ? 1800 : 2000, 2: ms < cambio ? 2700 : 3000, 3: 4000, 4: 5000 })[id];
// ritmo de ventas por hora (ventas/hora en un día templado)
const RITMO = [0, 0, 0, 0, 0, 0, 0.05, 0.15, 0.35, 0.55, 0.8, 1.2, 1.6, 1.5, 1.1, 0.9, 1.0, 1.4, 1.8, 1.6, 1.1, 0.7, 0.35, 0.1];

export function generarDemo(ahora = Date.now()) {
  const r = azar(20261129);
  const hoy = inicioDia(ahora), dias = 75, cambio = hoy - 40 * DIA;
  const maquinas = {
    'DEMO-01': { id: 'DEMO-01', nombre: 'Vending 1 (muestra)', modelo: 'QR en la pantalla del ESP32', programa: 'firmware-mantenimiento-pulsos', version: '1.2.0', version_fecha: '27/11/2026', valor_pulso: 1000, cliente: 'Cliente de muestra', sede: 'Rosario · costanera',
      ciudad: 'Rosario', lat: -32.95, lon: -60.64, precio_usd: 23500, tipo_cambio: 1450, instalada_ms: hoy - dias * DIA, ocultar_precio: true,
      tec: { equipo: 'esp32-demo-01', ultimo_contacto_ms: ahora - 2000, en_linea: true, umbral_s: 60, servidor_visto_ms: ahora - 20000,
        terminal_id: 'NEWLAND_N950__DEMO1', productos: CATALOGO.map(p => ({ ...p, precio: precio(p.id, ahora, cambio) })) } },
    'DEMO-02': { id: 'DEMO-02', nombre: 'Vending 2 (muestra)', modelo: 'QR y cobro en la Point Smart', programa: 'Vending Point Smart', version: 'protocolo 2', version_fecha: '26/11/2026', valor_pulso: 1000, cliente: 'Cliente de muestra', sede: 'Funes · ruta 9',
      ciudad: 'Funes', lat: -32.92, lon: -60.81, precio_usd: 23500, tipo_cambio: 1450, instalada_ms: hoy - 50 * DIA, ocultar_precio: true,
      tec: { equipo: 'esp32-demo-02', ultimo_contacto_ms: ahora - 14 * 60000, en_linea: false, umbral_s: 60, servidor_visto_ms: ahora - 20000,
        terminal_id: 'NEWLAND_N950__DEMO2', productos: CATALOGO.map(p => ({ ...p, precio: precio(p.id, ahora, cambio) })) } },
  };
  const temps = {};
  for (let d = dias; d >= 0; d--) {
    const t = hoy - d * DIA;
    temps[t] = Math.round((27 + 5 * Math.sin(d / 6) + (r() - 0.5) * 6) * 10) / 10;
  }
  const tramos = [
    { maquina_id: 'DEMO-01', desde_ms: hoy - 9 * DIA + 15.2 * 3600000, hasta_ms: hoy - 9 * DIA + 16.1 * 3600000 },
    { maquina_id: 'DEMO-02', desde_ms: hoy - 4 * DIA + 3 * 3600000, hasta_ms: hoy - 4 * DIA + 3.4 * 3600000 },
    { maquina_id: 'DEMO-02', desde_ms: ahora - 14 * 60000, hasta_ms: null },
  ].map((t, i) => ({ ...t, id: 'demo-tramo-' + i, dur_ms: t.hasta_ms ? t.hasta_ms - t.desde_ms : null, abierta: !t.hasta_ms }));

  const ventas = [], devoluciones = [];
  let n = 0;
  for (const maq of Object.values(maquinas)) {
    const factor = maq.id === 'DEMO-01' ? 1 : 0.7;
    for (let t = Math.max(hoy - dias * DIA, maq.instalada_ms); t < ahora; t += 3600000) {
      const p = partesAR(t), dia = inicioDia(t);
      const finde = p.dow >= 5 ? 1.5 : 1;
      const calorF = 0.6 + Math.max(0, (temps[dia] ?? 27) - 20) / 12;
      const lam = RITMO[p.h] * finde * calorF * factor;
      const cuantas = Math.floor(lam + r() * 1.2 - 0.3);
      for (let k = 0; k < cuantas; k++) {
        const creado = t + Math.floor(r() * 3600000);
        if (creado > ahora - 30000) continue;
        if (tramos.some(x => x.maquina_id === maq.id && creado >= x.desde_ms && creado < (x.hasta_ms ?? ahora))) continue;
        const pid = elegir(r, [[1, 35], [2, 30], [3, 20], [4, 15]]);
        const prod = CATALOGO.find(c => c.id === pid), monto = precio(pid, creado, cambio);
        const destino = elegir(r, [['aprobado', 90], ['rechazado', 4], ['vencido', 3], ['cancelado', 3]]);
        const medio = destino === 'aprobado' ? elegir(r, [['debito', 40], ['credito', 20], ['dinero_cuenta', 35], ['point_sin_dato', 5]]) : 'point_sin_dato';
        const pagado = destino === 'aprobado' ? creado + 15000 + Math.floor(r() * 45000) : null;
        const res = pagado ? pagado + 6000 + Math.floor(r() * 14000) : null;
        const id = 'D' + (++n).toString(36).toUpperCase().padStart(5, '0');
        const v = {
          id: maq.id + '_' + id, maquina_id: maq.id, venta_id: id, order_id: 'ORDDEMO' + id, pago_id: pagado ? 'PAYDEMO' + id : null,
          medio, cuotas: medio === 'credito' ? 1 : null, comision: null, neto: null,
          producto_id: pid, producto: prod.nombre, producto_detalle: prod.detalle, canal: prod.canal, precio: monto, monto,
          kg: prod.kg, kg_origen: 'catalogo', bolsas: prod.bolsas, bolsas_origen: 'catalogo', tipo_venta: prod.bolsas ? 'bolsa' : 'granel',
          prueba: false, estado_pago: destino, estado_entrega: pagado ? 'pulsos_confirmados' : 'no_corresponde',
          creado_ms: creado, terminal_ms: creado + 2500, pagado_ms: pagado, asignado_ms: pagado ? pagado + 1500 : null,
          resultado_ms: res, fecha_ms: pagado ?? creado, equipo: maq.tec.equipo, devuelto: 0, devoluciones: [],
          origen: 'demo', sin_dato: medio === 'point_sin_dato' ? ['medio_pago', 'comision_y_neto'] : ['comision_y_neto'],
          pasos: [{ tipo: 'orden_creada', ms: creado }, { tipo: 'en_terminal', ms: creado + 2500 }]
            .concat(pagado ? [{ tipo: 'pagado', ms: pagado }, { tipo: 'asignado', ms: pagado + 1500 }, { tipo: 'entregado', ms: res }]
              : [{ tipo: destino, ms: creado + 40000 }]),
        };
        ventas.push(v);
      }
    }
  }
  const cobradas = ventas.filter(v => v.estado_pago === 'aprobado').sort((a, b) => b.fecha_ms - a.fecha_ms);
  // una falla de entrega con devolución total, una devolución parcial y una entrega sin confirmar hace minutos
  const falla = cobradas[25];
  if (falla) {
    falla.estado_entrega = 'falla'; falla.motivo_falla = 'tanda_interrumpida'; falla.pasos = falla.pasos.map(p => p.tipo === 'entregado' ? { tipo: 'falla_entrega', ms: p.ms } : p);
    const dv = { id: 'dev-' + falla.id, maquina_id: falla.maquina_id, venta_id: falla.venta_id, monto: falla.monto, ms: falla.fecha_ms + 50 * 60000, total: true, prueba: false };
    falla.devuelto = falla.monto; falla.devoluciones = [{ id: 'R1', monto: falla.monto, ms: dv.ms }]; devoluciones.push(dv);
  }
  const parcial = cobradas[60];
  if (parcial) {
    const dv = { id: 'dev-' + parcial.id, maquina_id: parcial.maquina_id, venta_id: parcial.venta_id, monto: 1000, ms: parcial.fecha_ms + 2 * DIA, total: false, prueba: false };
    parcial.devuelto = 1000; parcial.devoluciones = [{ id: 'R2', monto: 1000, ms: dv.ms }]; devoluciones.push(dv);
  }
  const sinPulsos = cobradas.find(v => v.maquina_id === 'DEMO-01' && ahora - v.fecha_ms > 5 * 60000);
  if (sinPulsos) { sinPulsos.estado_entrega = 'en_curso'; sinPulsos.resultado_ms = null; sinPulsos.pasos = sinPulsos.pasos.filter(p => p.tipo !== 'entregado'); }
  // dos cobros de prueba
  for (const [i, off] of [[1, 3 * DIA], [2, 3 * DIA - 600000]]) {
    const c = ahora - off;
    ventas.push({ id: 'DEMO-01_PRUEBA' + i, maquina_id: 'DEMO-01', venta_id: 'PRUEBA' + i, order_id: 'ORDDEMOPRUEBA' + i, medio: 'debito',
      producto_id: 1, producto: '2 kg', producto_detalle: 'En bolsa', precio: 2000, monto: 2000, kg: 2, kg_origen: 'catalogo', bolsas: 1,
      bolsas_origen: 'catalogo', tipo_venta: 'bolsa', prueba: true, estado_pago: 'aprobado', estado_entrega: 'prueba_sin_entrega',
      creado_ms: c, pagado_ms: c + 20000, fecha_ms: c + 20000, devuelto: 0, devoluciones: [], origen: 'demo', sin_dato: [],
      pasos: [{ tipo: 'orden_creada', ms: c }, { tipo: 'pagado', ms: c + 20000 }] });
  }
  // cierres de monedero y billetero: uno por semana en cada máquina
  const cierres = [];
  for (const maq of Object.values(maquinas)) {
    let desde = maq.instalada_ms + 10 * 3600000;
    for (let c = desde + 7 * DIA; c < ahora - DIA; c += 7 * DIA) {
      const billetes = Math.round((18000 + r() * 22000) / 100) * 100, monedas = Math.round(1500 + r() * 3500);
      cierres.push({ id: 'cierre-' + maq.id + '-' + c, maquina_id: maq.id, ms: c, desde_ms: desde, billetes, monedas, quien: 'encargado@muestra.com' });
      desde = c;
    }
  }
  return { maquinas, ventas, devoluciones, tramos, temps, cierres };
}
