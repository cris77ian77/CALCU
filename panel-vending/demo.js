// Datos de MUESTRA para la demo pública del panel. No son ventas reales.
// Se generan con una semilla fija para que la demo se vea igual cada vez.
import { DIA, inicioDia, partesAR, produccion, claveDia, TIPO_CAMBIO_FUENTE } from './calculos.js';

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
      ciudad: 'Rosario', lat: -32.95, lon: -60.64, precio_usd: 23500, tipo_cambio: 1450, tipo_cambio_fecha: claveDia(hoy - dias * DIA), tipo_cambio_fuente: TIPO_CAMBIO_FUENTE, instalada_ms: hoy - dias * DIA, ocultar_precio: true,
      precios_qr: { p200: 2000, p400: 3000, p500: 4000, p700: 5000, version: 1, valor_pulso: 1000, configurados: true },
      tec: { equipo: 'esp32-demo-01', ultimo_contacto_ms: ahora - 2000, en_linea: true, umbral_s: 60, servidor_visto_ms: ahora - 20000,
        terminal_id: 'NEWLAND_N950__DEMO1', productos: CATALOGO.map(p => ({ ...p, precio: precio(p.id, ahora, cambio) })) } },
    'DEMO-02': { id: 'DEMO-02', nombre: 'Vending 2 (muestra)', modelo: 'QR y cobro en la Point Smart', programa: 'Vending Point Smart', version: 'protocolo 2', version_fecha: '26/11/2026', valor_pulso: 1000, cliente: 'Cliente de muestra', sede: 'Funes · ruta 9',
      ciudad: 'Funes', lat: -32.92, lon: -60.81, precio_usd: 23500, tipo_cambio: 1450, tipo_cambio_fecha: claveDia(hoy - 50 * DIA), tipo_cambio_fuente: TIPO_CAMBIO_FUENTE, instalada_ms: hoy - 50 * DIA, ocultar_precio: true,
      cobro: { sistema: 'Point Smart', equipo: 'esp-03', terminal_id: 'NEWLAND_N950__DEMO2', ultima_actividad_ms: ahora - 14 * 60000, ultima_actividad_que: 'pidio_cobro', valor_pulso: 1000, factura_qr: true, precios_version: 0,
        productos: CATALOGO.map(p => ({ ...p, precio: precio(p.id, ahora, cambio) })), servidor_visto_ms: ahora - 60000,
        medios: { qr: { estado: 'inicia', ultimo_ms: ahora - 14 * 60000, ultimo_pago_ms: ahora - 95 * 60000 }, tarjeta: { estado: 'no_inicia', ultimo_ms: ahora - 40 * 60000, ultimo_pago_ms: ahora - 3 * DIA, error: 'already_queued_order_on_terminal' } },
        entregas_pendientes: [{ venta_id: 'MUESTRA1', order_id: 'ORDMUESTRA1', estado: 'reservado', producto: '4 kg En bolsa', monto: 3000, medio: 'qr', ms: ahora - 95 * 60000, demorada: true }],
        para_revisar: [{ venta_id: 'MUESTRA2', order_id: 'ORDMUESTRA2', estado: 'revision_pago', producto: '2 kg En bolsa', monto: 2000, medio: 'tarjeta', ms: ahora - 3 * DIA }] },
      qr_pausa: { activa: false, motivo: 'vendiendo', titulo: '', detalle: '', desde_ms: null, pantalla: 'esp-03', alcance: 'ventas', manual_habilitada: true,
        control: { pausaManual: { activa: false, motivo: '', updatedAt: ahora - 30 * 3600000, updatedBy: 'demo@polair.com.ar' }, maquina: { faltaHielo: false, ventaDetenida: false, disponible: true, porque: '', origen: 'pukuicloud', updatedAt: ahora - 60000 } } },
      tec: { equipo: 'esp32-demo-02', ultimo_contacto_ms: ahora - 14 * 60000, en_linea: false, umbral_s: 60, servidor_visto_ms: ahora - 20000,
        terminal_id: 'NEWLAND_N950__DEMO2', productos: CATALOGO.map(p => ({ ...p, precio: precio(p.id, ahora, cambio) })) } },
    'HIELO-DEMO03': { id: 'HIELO-DEMO03', tipo: 'hielo', mcn: 'DEMO0000000003AB', nombre: 'Hielo 3 (muestra)', modelo: 'Hielo en bolsa · monedas, billetes, tarjeta y QR de Mercado Pago', programa: 'PukuiCloud ICE',
      cliente: 'Cliente de muestra', sede: 'Roldán · estación de servicio', ciudad: 'Roldán', lat: -32.9, lon: -60.91, precio_usd: 23500, tipo_cambio: 1450, tipo_cambio_fecha: claveDia(hoy - 40 * DIA), tipo_cambio_fuente: TIPO_CAMBIO_FUENTE, instalada_ms: hoy - 40 * DIA, ocultar_precio: true,
      cobro: { sistema: 'QR fire-000', equipo: 'fire-000', ultima_actividad_ms: ahora - 47 * 60000, ultima_actividad_que: 'confirmo_pulsos' },
      qr_pausa: { activa: true, motivo: 'falta_hielo', titulo: 'Falta hielo', detalle: 'Vuelva en 30 minutos', desde_ms: ahora - 12 * 60000, pantalla: 'fire-000',
        manual_habilitada: true, control: { pausaManual: { activa: false, motivo: '', updatedAt: ahora - 26 * 3600000, updatedBy: 'demo@polair.com.ar' },
          maquina: { faltaHielo: true, ventaDetenida: false, estadoConocido: true, origen: 'pukuicloud', updatedAt: ahora - 12 * 60000 } } },
      stock: { capacidad_kg: 100, produccion_kg_dia: 640, derretimiento_kg_h: 4, derretimiento_kg_h_c: 0.15, ciudad: 'Rosario (muestra)', lat: -32.95, lon: -60.66 },
      tec: { equipo: 'DEMO0000000003AB', ultimo_contacto_ms: ahora - 40000, en_linea: true, umbral_s: 300, servidor_visto_ms: ahora - 60000, servidor_cada_s: 180 },
      hielo: { estado_valido: true, estado_ms: ahora - 40000, encendida: true, bloqueada: false, bolsas: 37,
        alertas: [{ key: 'S6', label: 'Falta hielo', tipo: 'aviso' }], activos: ['Fabricando hielo'],
        valores: { S1: 1, S2: 0, S3: 0, S4: 1, S5: 0, S6: 1, S7: 0, S8: 0, S9: 0, S10: 0, S11: 0, S12: 0, S13: 0, S14: 0, S15: 0, S16: 1, S17: 0 },
        config: { formato: 'ice', raw: 'MUESTRA', reloj: '', luz_on: '19:00', luz_off: '07:00', ph0: 1, retardo_bolsa: 380, sellado: 42, bolsas: 37,
          pulso_moneda: '100.00', pulso_billete: '1000.00', tarjeta_ic: '0.00', vuelto: '100.00',
          // como las ICE-450 de verdad: los canales a granel 3 y 4 vienen con selección 0, y del 5 al 12 los valores de fábrica
          canales: [[2, 2000, 2740, 1], [4, 3000, 5480, 1], [5, 4000, 6850, 0], [7, 5000, 9590, 0]].map(([kg, precio, ad, sel], i) => ({ canal: i + 1, seleccion: sel, peso_ad: ad, precio: precio.toFixed(2), cantidad: kg.toFixed(2) }))
            .concat(Array.from({ length: 8 }, (_, i) => ({ canal: i + 5, seleccion: 0, peso_ad: 1370, precio: '1.00', cantidad: '0.10' }))),
          ph1: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ph2: 1 }, config_ms: ahora - 3 * 3600000 } },
  };
  const temps = {};
  for (let d = dias; d >= 0; d--) {
    const t = hoy - d * DIA;
    temps[t] = Math.round((27 + 5 * Math.sin(d / 6) + (r() - 0.5) * 6) * 10) / 10;
  }
  // temperatura de cada hora: la máxima del día a las 15 h y 9 °C menos a las 3 h
  const tempHora = ms => {
    const h = Math.floor(ms / 3600000) * 3600000, max = temps[inicioDia(h)] ?? 27;
    return Math.round((max - 9 * (1 - (1 + Math.cos(2 * Math.PI * (partesAR(h).h - 15) / 24)) / 2)) * 10) / 10;
  };
  const tramos = [
    { maquina_id: 'DEMO-01', desde_ms: hoy - 9 * DIA + 15.2 * 3600000, hasta_ms: hoy - 9 * DIA + 16.1 * 3600000 },
    { maquina_id: 'DEMO-02', desde_ms: hoy - 4 * DIA + 3 * 3600000, hasta_ms: hoy - 4 * DIA + 3.4 * 3600000 },
    { maquina_id: 'DEMO-02', desde_ms: ahora - 14 * 60000, hasta_ms: null },
  ].map((t, i) => ({ ...t, id: 'demo-tramo-' + i, dur_ms: t.hasta_ms ? t.hasta_ms - t.desde_ms : null, abierta: !t.hasta_ms }));

  const ventas = [], devoluciones = [];
  let n = 0;
  for (const maq of Object.values(maquinas)) {
    if (maq.tipo === 'hielo') continue;                   // la de hielo se genera aparte (cobra ella misma y pesa)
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
    if (maq.tipo === 'hielo') continue;
    let desde = maq.instalada_ms + 10 * 3600000;
    for (let c = desde + 7 * DIA; c < ahora - DIA; c += 7 * DIA) {
      const billetes = Math.round((18000 + r() * 22000) / 100) * 100, monedas = Math.round(1500 + r() * 3500);
      cierres.push({ id: 'cierre-' + maq.id + '-' + c, maquina_id: maq.id, ms: c, desde_ms: desde, billetes, monedas, quien: 'encargado@muestra.com' });
      desde = c;
    }
  }
  const h = demoHielo(r, maquinas['HIELO-DEMO03'], ahora, temps, tempHora);
  ventas.push(...h.ventas);
  // medidor de muestra: 2,1 kW fabricando y 0,15 kW en stand by, con algo de ruido en cada lectura
  const ini = ahora - 12 * DIA + 3 * 3600000;
  const lecturas = [ini, ahora - 7 * DIA, ahora - 3 * DIA + 5 * 3600000, ahora - 2 * 3600000].map((ms, i) => {
    const p = produccion(h.eventos, ini, ms, ms);
    return { ms, kwh: Math.round((8000 + (p.tot.marcha * 2.1 + (p.tot.lleno + p.tot.falla) * 0.15) / 3600000 + (i ? (r() - 0.5) * 0.6 : 0)) * 10) / 10, nota: i === 0 ? 'Primera lectura' : '' };
  });
  maquinas['HIELO-DEMO03'].costos = { precio_kwh: 165, costo_bolsa: 48, lecturas };
  // reconexiones de la placa de muestra: [hace cuántas horas, minutos sin mensajes antes]
  const estados = [[2, 1.5], [9, 0.8], [30, 42], [55, 1.2], [80, 3], [140, 171]].map(([hs, min]) => {
    const ms = ahora - Math.round(hs * 3600000);
    return { id: 'HIELO-DEMO03_' + ms + '_reconexion', maquina_id: 'HIELO-DEMO03', ms, origen: 'reconexion', sin_respuesta_ms: Math.round(min * 60000) };
  });
  estados.push(...(h.estados || []));
  // Puesta en marcha de muestra: queda ANTES de la instalación y no usa la semilla, así el resto de la demo no cambia.
  // En ?demo no se ve mezclada; en ?demo=dueno aparece en la sección aparte.
  const ventaPuesta = (maq, id, diasAntes, hora, monto, kg, producto) => {
    const ms = maq.instalada_ms - diasAntes * DIA + hora * 3600000;
    return { id: maq.id + '_' + id, maquina_id: maq.id, venta_id: id, order_id: 'ORD' + id, pago_id: 'PAY' + id, medio: 'debito', cuotas: null, comision: null, neto: null,
      producto_id: 1, producto, producto_detalle: 'En bolsa', precio: monto, monto, kg, kg_origen: 'catalogo', bolsas: 1, bolsas_origen: 'catalogo', tipo_venta: 'bolsa',
      prueba: false, estado_pago: 'aprobado', estado_entrega: 'pulsos_confirmados', creado_ms: ms, pagado_ms: ms, fecha_ms: ms, devuelto: 0, devoluciones: [],
      origen: 'demo', sin_dato: ['comision_y_neto'], pasos: [{ tipo: 'pagado', ms }] };
  };
  const v1 = maquinas['DEMO-01'], hielo = maquinas['HIELO-DEMO03'];
  ventas.push(ventaPuesta(v1, 'PUESTA1', 2, 15, 2000, 2, '2 kg'));
  ventas.push(ventaPuesta(v1, 'PUESTA2', 5, 18, 3000, 4, '4 kg'));
  ventas.push({ ...ventaPuesta(hielo, 'PUESTA3', 3, 16, 2500, 3, 'Hielo en bolsa'), origen: 'pukuicloud', medio: 'billetes', kg_origen: 'maquina', equipo: hielo.mcn });
  devoluciones.push({ id: 'dev-puesta', maquina_id: v1.id, venta_id: 'PUESTA1', monto: 500, ms: v1.instalada_ms - DIA, total: false, prueba: false });
  cierres.push({ id: 'cierre-puesta', maquina_id: v1.id, ms: v1.instalada_ms - 3 * DIA, desde_ms: v1.instalada_ms - 10 * DIA, billetes: 8000, monedas: 1200, quien: 'puesta-en-marcha' });
  h.eventos.push({ id: hielo.id + '_puesta_061', maquina_id: hielo.id, ms: hielo.instalada_ms - 2 * DIA, codigo: '061', txt: 'Falta hielo (puesta en marcha)', nivel: 'aviso', origen: 'demo' });
  h.comandos.push({ id: 'demo-cmd-puesta', maquina_id: hielo.id, accion: 'control', dato: '4', quien: 'puesta-en-marcha', ms: hielo.instalada_ms - DIA, estado: 'ok', detalle: 'Prueba previa a la instalación' });
  estados.push({ id: hielo.id + '_puesta_reconexion', maquina_id: hielo.id, ms: hielo.instalada_ms - 4 * DIA, origen: 'reconexion', sin_respuesta_ms: 20 * 60000 });
  tramos.push({ id: 'demo-tramo-puesta', maquina_id: v1.id, desde_ms: v1.instalada_ms - 4 * DIA, hasta_ms: v1.instalada_ms - 4 * DIA + 2 * 3600000, dur_ms: 2 * 3600000, abierta: false });
  // notas internas de muestra (chip, WiFi y cobro con Mercado Pago): datos inventados, la demo no guarda nada
  const notasMaq = { 'HIELO-DEMO03': {
    notas: 'Llave del gabinete: la tiene el encargado de la playa.',
    contactos: [{ nombre: 'Encargado (muestra)', rol: 'Encargado', telefono: '341 000-0000', email: '' }],
    conexion: { chip: '341 555-0000 (muestra)', wifi: 'Playa-Clientes', wifi_clave: 'clave-de-muestra' },
    cobro_mp: { ruta: 'activa', equipo: 'fire-demo', firmware: 'fire-demo', cuenta: 'Cuenta de muestra', vendedor: '000000000', sucursal: 'Sucursal de muestra',
      store_id: '00000000', caja: 'HIELO-3', pos: '000000000', external_id: 'HIELO3', ruta_revision: '1', nota: 'Datos de muestra.' },
    editado_ms: ahora, editado_por: 'demo' } };
  return { maquinas, ventas, devoluciones, tramos, temps, tempHora, cierres, eventos: h.eventos, comandos: h.comandos, estados, notasMaq };
}

function cobroQR(maq, vid, ms, monto, bolsa) {
  const id = 'MP-' + vid;
  return { id: maq.id + '_' + id, maquina_id: maq.id, venta_id: id, order_id: 'ORDDEMO' + vid, pago_id: 'PAGODEMO' + vid, medio: 'qr', cuotas: null,
    comision: Math.round(monto * 0.0099), neto: monto - Math.round(monto * 0.0099),
    producto_id: bolsa ? '2' : '4', producto: bolsa ? '4 kg' : '7 kg', producto_detalle: bolsa ? 'En bolsa' : 'A granel',
    precio: monto, monto, kg: bolsa ? 4 : 7, kg_origen: 'catalogo', bolsas: bolsa ? 1 : 0, bolsas_origen: 'catalogo', tipo_venta: bolsa ? 'bolsa' : 'granel',
    prueba: false, estado_pago: 'aprobado', estado_entrega: 'pulsos_confirmados', creado_ms: ms - 20000, pagado_ms: ms, resultado_ms: ms + 6000, fecha_ms: ms,
    devuelto: 0, devoluciones: [], origen: 'firebase_qr', sin_dato: [],
    pasos: [{ tipo: 'orden_creada', ms: ms - 20000 }, { tipo: 'pagado', ms }, { tipo: 'entregado', ms: ms + 6000 }] };
}

// Máquina de hielo en bolsa de muestra: cada venta la registra la máquina (monedas, billetes o tarjeta) con los kilos pesados.
function demoHielo(r, maq, ahora, temps, tempHora) {
  const ventas = [], eventos = [], estadosProd = [];
  let n = 0;
  for (let t = maq.instalada_ms; t < ahora; t += 3600000) {
    const p = partesAR(t), dia = inicioDia(t);
    const lam = RITMO[p.h] * (p.dow >= 5 ? 1.6 : 1) * (0.6 + Math.max(0, (temps[dia] ?? 27) - 20) / 12) * 0.9;
    const cuantas = Math.floor(lam + r() * 1.2 - 0.3);
    for (let k = 0; k < cuantas; k++) {
      const ms = t + Math.floor(r() * 3600000);
      if (ms > ahora - 60000) continue;
      const bolsa = r() < 0.8;
      const kg = bolsa ? Math.round((3.9 + r() * 0.25) * 100) / 100 : Math.round((6.8 + r() * 0.4) * 100) / 100;
      const monto = bolsa ? 3000 : 5000;
      const elegido = elegir(r, [['monedas', 15], ['billetes', 55], ['tarjeta_ic', 10], ['qr', 20]]);
      // Cobro por QR de Mercado Pago: la máquina lo recibe como pulsos de monedas y lo anota como venta en monedas
      const medio = elegido === 'qr' ? 'monedas' : elegido;
      const vid = ms.toString(36).toUpperCase() + '-D' + (++n);
      if (elegido === 'qr') ventas.push(cobroQR(maq, vid, ms - 15000 - Math.floor(r() * 30000), monto, bolsa));
      ventas.push({ id: maq.id + '_' + vid, maquina_id: maq.id, venta_id: vid, order_id: null, pago_id: null, medio, cuotas: null, comision: null, neto: null,
        producto_id: bolsa ? '2' : '4', producto: bolsa ? 'Hielo en bolsa' : 'Hielo a granel', producto_detalle: 'Canal ' + (bolsa ? 2 : 4),
        canal: bolsa ? '2' : '4', precio: monto, monto, kg, kg_origen: 'maquina', bolsas: bolsa ? 1 : 0, bolsas_origen: 'maquina', tipo_venta: bolsa ? 'bolsa' : 'granel',
        prueba: false, estado_pago: 'aprobado', estado_entrega: 'no_corresponde', entrega_fisica: 'medida', creado_ms: ms, pagado_ms: ms, fecha_ms: ms,
        devuelto: 0, devoluciones: [], origen: 'pukuicloud', equipo: maq.mcn, sin_dato: medio === 'tarjeta_ic' ? ['comision_y_neto'] : [],
        pasos: [{ tipo: 'venta_maquina', ms, txt: 'Venta registrada por la máquina' }] });
    }
  }
  // un cobro por QR de hace 3 horas que la máquina no anotó: el panel lo marca para revisar
  ventas.push(cobroQR(maq, 'SINREG', ahora - 3 * 3600000, 3000, true));
  // historial: fabricación diaria, falta de hielo en las tardes de calor, bolsas y alguna falla
  const ev = (ms, codigo, txt, nivel) => eventos.push({ id: maq.id + '_' + ms + '_' + codigo, maquina_id: maq.id, ms, codigo, txt, nivel, origen: 'demo' });
  const snap = (ms, estAhora, kg, extra = {}) => estadosProd.push({ id: maq.id + '_' + ms + '_estado' + (extra.falla_balanza || extra.falta_bolsas || extra.falta_aire_empaque ? '_venta' : ''), maquina_id: maq.id, ms, origen: 'estado',
    encendida: true, fabricando: estAhora === 'marcha', lleno: estAhora === 'lleno', falta_hielo: kg < 5, venta_detenida: false,
    falla_balanza: false, falta_bolsas: false, falta_aire_empaque: false, ...extra });
  // producción simulada con el depósito de verdad (100 kg): fabrica ~27 kg/h (menos con calor), se derriten 0,15 kg/h por °C,
  // las ventas sacan los kilos pesados. Avisa «lleno» al llegar a 100 kg, vuelve a fabricar cuando baja 12 kg,
  // y avisa «falta hielo» si las ventas lo vacían. Alguna protección por alta presión en las tardes de calor.
  const CAP = 100, K_DERR = 0.15, PASO = 2 * 60000;
  const vk = ventas.filter(v => v.kg_origen === 'maquina').sort((a, b) => a.fecha_ms - b.fecha_ms);
  let s = 0, est = 'marcha', vuelve = 0, iv = 0, vacioAvisado = true, aguaHecha = false, paradas = 0;
  const t0 = maq.instalada_ms + 6 * 3600000, falloAgua = ahora - 12 * DIA + 3 * 3600000;
  ev(t0 - 120000, '061', 'Falta hielo', 'aviso'); ev(t0, '041', 'Fabricando hielo', 'info');
  snap(t0, 'marcha', 0);
  for (let t = t0; t < ahora; t += PASO) {
    const calor = Math.max(0, (temps[inicioDia(t)] ?? 27) - 24) / 8, hora = partesAR(t).h, dt = PASO / 3600000;
    while (iv < vk.length && vk[iv].fecha_ms < t) { if (vk[iv].fecha_ms >= t0) s -= vk[iv].kg; iv++; }
    if (est === 'marcha') s += 27 * (1 - 0.15 * Math.min(1, calor)) * (0.93 + r() * 0.14) * dt;
    s -= K_DERR * Math.max(0, tempHora(t)) * dt;
    if (s <= 0) { s = 0; if (!vacioAvisado) { ev(t, '061', 'Falta hielo', 'aviso'); vacioAvisado = true; } }
    else if (s > 15) vacioAvisado = false;
    if (est === 'marcha' && s >= CAP) { s = CAP; est = 'lleno'; ev(t, '051', 'Depósito de hielo lleno', 'info'); snap(t, est, s); }
    else if (est === 'lleno' && s <= CAP - 12) { est = 'marcha'; ev(t, '041', 'Fabricando hielo', 'info'); snap(t, est, s); }
    else if (est === 'falla' && t >= vuelve) { est = 'marcha'; ev(t, '041', 'Fabricando hielo', 'info'); snap(t, est, s); }
    else if (est === 'marcha' && !aguaHecha && t >= falloAgua) { aguaHecha = true; est = 'falla'; vuelve = t + 30 * 60000; ev(t, '101', 'Demora en la carga de agua', 'falla'); snap(t, est, s); snap(t + 60000, 'parada', s); ev(vuelve, '100', 'Demora en la carga de agua (se normalizó)', 'info'); }
    else if (est === 'marcha' && hora >= 13 && hora < 19 && r() < (0.002 + calor * 0.004)) { est = 'falla'; vuelve = t + (25 + r() * 40) * 60000; const tipo = ++paradas % 5 === 2 ? ['131', 'Protección por baja presión'] : paradas % 7 === 3 ? ['091', 'Falla de fabricación'] : ['121', 'Protección por alta presión']; ev(t, ...tipo, 'falla'); snap(t, est, s); snap(t + 60000, 'parada', s); }
  }
  // el estado que muestra la pestaña Estado sale de cómo terminó la simulación
  const hl = maq.hielo, vacioAhora = s < 5;
  Object.assign(hl.valores, { S4: est === 'marcha' ? 1 : 0, S5: est === 'lleno' ? 1 : 0, S6: vacioAhora ? 1 : 0 });
  // la venta por QR acompaña a la máquina: frenada solo si en la muestra falta hielo
  const pq = maq.qr_pausa;
  if (pq && pq.control) {
    pq.control.maquina.faltaHielo = vacioAhora;
    if (!vacioAhora) Object.assign(pq, { activa: false, motivo: 'vendiendo', titulo: '', detalle: '', desde_ms: null });
  }
  hl.alertas = vacioAhora ? [{ key: 'S6', label: 'Falta hielo', tipo: 'aviso' }] : [];
  hl.activos = est === 'marcha' ? ['Fabricando hielo'] : est === 'lleno' ? ['Depósito de hielo lleno'] : [];
  if (est === 'falla') hl.alertas = [{ key: 'S12', label: 'Error de alta presión', tipo: 'falla' }];
  snap(ahora, est === 'falla' ? 'parada' : est, s);
  // falla de venta de muestra: la balanza se cae 2 h y la máquina sigue fabricando
  const fallaBal = inicioDia(ahora) - DIA + 15 * 3600000;
  if (fallaBal + 2 * 3600000 < ahora) {
    ev(fallaBal, '171', '', 'falla');
    snap(fallaBal, est === 'falla' ? 'parada' : est, s, { falla_balanza: true });
    snap(fallaBal + 2 * 3600000, est === 'falla' ? 'parada' : est, s, { falla_balanza: false });
    ev(fallaBal + 2 * 3600000, '170', 'Falla de la balanza (se normalizó)', 'info');
  }
  const faltasBolsas = [];
  for (let d = Math.ceil((ahora - maq.instalada_ms) / DIA); d >= 0; d--) {
    const dia = inicioDia(ahora) - d * DIA;
    if (d % 9 === 4 && dia + 11 * 3600000 < ahora) {
      ev(dia + 11 * 3600000, '071', 'Faltan bolsas o falla de bolsa', 'aviso');
      snap(dia + 11 * 3600000, 'marcha', s, { falta_bolsas: true });
      snap(dia + 12 * 3600000, 'marcha', s, { falta_bolsas: false });
      faltasBolsas.push([dia + 11 * 3600000, dia + 12 * 3600000]);
    }
  }
  // los cambios de fabricación del medio no apagan la falla de venta: se mantiene hasta el cierre
  const enTramo = (ms, a, b) => ms >= a && ms < b;
  for (const e of estadosProd) {
    if (fallaBal + 2 * 3600000 < ahora && enTramo(e.ms, fallaBal, fallaBal + 2 * 3600000)) e.falla_balanza = true;
    if (faltasBolsas.some(([a, b]) => enTramo(e.ms, a, b))) e.falta_bolsas = true;
  }
  const comandos = [
    { id: 'demo-cmd-1', maquina_id: maq.id, accion: 'control', dato: '4', quien: 'tecnico@muestra.com', ms: ahora - 2 * DIA, estado: 'ok', detalle: 'La máquina confirmó' },
    { id: 'demo-cmd-2', maquina_id: maq.id, accion: 'control', dato: '5', quien: 'tecnico@muestra.com', ms: ahora - 2 * DIA + 1800000, estado: 'ok', detalle: 'La máquina confirmó' },
    { id: 'demo-cmd-3', maquina_id: maq.id, accion: 'actualizar', quien: 'encargado@muestra.com', ms: ahora - 3600000, estado: 'ok', detalle: 'Datos actualizados' },
    { id: 'demo-cmd-4', maquina_id: maq.id, accion: 'remoto', canal: 1, quien: 'tecnico@muestra.com', ms: ahora - 20 * 60000, estado: 'ok', detalle: 'La máquina confirmó' },
  ];
  // reinicio que la placa no llegó a contestar: se reconectó y volvió sin la falla de la balanza
  if (fallaBal + 2 * 3600000 < ahora) {
    const ms = fallaBal + 2 * 3600000;
    comandos.push({ id: 'demo-cmd-5', maquina_id: maq.id, accion: 'control', dato: '3', quien: 'tecnico@muestra.com', ms: ms - 70000, estado: 'sin_respuesta', detalle: 'La máquina no confirmó en 20 s' });
    estadosProd.push({ id: maq.id + '_' + (ms - 10000) + '_reconexion', maquina_id: maq.id, ms: ms - 10000, origen: 'reconexion', sin_respuesta_ms: 55000 });
  }
  return { ventas, eventos, comandos, estados: estadosProd };
}
