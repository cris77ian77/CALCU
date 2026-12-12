// Solapa Facturas (panel 3.14.0, 12/12/2026): Factura C de las ventas cobradas por QR, que emite el servicio polair-facturas.
// Funciones puras (se prueban con Node). Las facturas están en vending_facturas (o vending_facturas_prueba en homologación).

export const MIN = 60000;
const num = v => (v == null || v === '' ? null : Number(v));
export const fechaFactura = f => (f ? f.slice(6, 8) + '/' + f.slice(4, 6) + '/' + f.slice(0, 4) : '');
export const ESTADOS = { emitida: 'Emitida', emitiendo: 'Emitiéndose', error: 'Rechazada por ARCA' };

/** Link a la página pública de la factura (la misma que abre el cliente desde la máquina). */
export function linkFactura(origen, f, prueba) {
  return origen + '/factura/?o=' + encodeURIComponent(f.order_id || f.id) + (prueba || f.entorno && f.entorno !== 'produccion' ? '&prueba=1' : '');
}

/** Por qué una venta por QR cobrada no tiene factura (si ya debería tenerla). */
export function motivoSinFactura(v, ahora) {
  if (num(v.devuelto) > 0) return 'Devuelta: no se factura';
  if (v.estado_entrega === 'falla') return 'La entrega falló: no se factura hasta revisarla';
  if (ahora - num(v.fecha_ms) < 15 * MIN) return 'En proceso';
  return 'Pendiente: el servicio todavía no la emitió';
}

/**
 * Resumen de la solapa para el período y la máquina elegidos.
 * facturas: [doc], ventas: [doc de vending_ventas], { desde, hasta, maquina ('' = todas), ahora }
 * Las ventas sin factura se buscan solo en máquinas que ya facturan, desde la primera venta facturada de cada una
 * (así no aparecen como pendientes las ventas de antes de arrancar ni las de máquinas que no facturan).
 */
export function resumenFacturas(facturas, ventas, { desde, hasta, maquina = '', ahora }) {
  const enSel = x => !maquina || x.maquina_id === maquina;
  const fechaDe = f => num(f.venta_ms) ?? num(f.emitida_ms) ?? num(f.error_ms) ?? 0;
  const todas = facturas.filter(enSel);
  const lista = todas.filter(f => { const t = fechaDe(f); return t >= desde && t < hasta; }).sort((a, b) => fechaDe(b) - fechaDe(a));
  const emitidas = lista.filter(f => f.estado === 'emitida');
  const errores = lista.filter(f => f.estado === 'error');
  const primera = new Map();
  for (const f of todas) { const t = num(f.venta_ms); if (t != null && (!primera.has(f.maquina_id) || t < primera.get(f.maquina_id))) primera.set(f.maquina_id, t); }
  const conFactura = new Set(todas.map(f => f.order_id || f.id));
  const sinFactura = ventas.filter(v => enSel(v) && v.origen === 'firebase_qr' && v.estado_pago === 'aprobado' && v.prueba !== true
      && primera.has(v.maquina_id) && num(v.fecha_ms) >= primera.get(v.maquina_id) && num(v.fecha_ms) >= desde && num(v.fecha_ms) < hasta
      && !conFactura.has(v.order_id || v.venta_id))
    .sort((a, b) => num(b.fecha_ms) - num(a.fecha_ms))
    .map(v => ({ venta: v, motivo: motivoSinFactura(v, ahora) }));
  return {
    lista, emitidas: emitidas.length, errores, sinFactura,
    total: Math.round(emitidas.reduce((s, f) => s + (num(f.total) || 0), 0) * 100) / 100,
    enviadas: emitidas.filter(f => (f.envios || 0) > 0).length,
    mails: emitidas.reduce((s, f) => s + (f.envios || 0), 0),
  };
}

/** Facturas de muestra para la demo, armadas desde sus ventas por QR (datos inventados). */
export function facturasDemo(ventas, ahora) {
  const qr = ventas.filter(v => v.origen === 'firebase_qr' && v.estado_pago === 'aprobado' && !(num(v.devuelto) > 0) && v.estado_entrega !== 'falla'
    && ahora - num(v.fecha_ms) > 15 * MIN).sort((a, b) => num(a.fecha_ms) - num(b.fecha_ms));
  return qr.map((v, i) => {
    const d = new Date(num(v.fecha_ms) - 3 * 60 * MIN).toISOString().slice(0, 10).replace(/-/g, '');
    const id = v.order_id || v.venta_id || v.id, nro = i + 1;
    return { id, order_id: id, maquina_id: v.maquina_id, entorno: 'produccion', estado: 'emitida', tipo: 11, letra: 'C', pto_vta: 2, nro,
      numero: '00002-' + String(nro).padStart(8, '0'), fecha: d, venta_ms: num(v.fecha_ms), emitida_ms: num(v.fecha_ms) + 6000, total: num(v.monto),
      items: [{ descripcion: v.producto ? 'Hielo · ' + v.producto : 'Hielo' }], cae: '7650' + String(1000000000 + nro).slice(1), cae_vto: d,
      receptor: { condicion_iva: 'Consumidor Final' }, emisor: { razon_social: 'Muestra', cuit: '20000000001' }, envios: i % 4 === 0 ? 1 : 0 };
  });
}

/** Filas para exportar a CSV o Excel (para el contador). */
export function filasExportFacturas(lista, nombreMaq) {
  return [['Fecha', 'Tipo', 'Punto de venta', 'Número', 'Comprobante', 'Máquina', 'Detalle', 'Total', 'CAE', 'Vencimiento CAE', 'Emisor', 'CUIT emisor', 'Receptor', 'Orden', 'Estado', 'Mails enviados'],
    ...lista.map(f => [fechaFactura(f.fecha), 'Factura C', f.pto_vta ?? '', f.nro ?? '', f.numero || '', nombreMaq(f.maquina_id), f.items?.[0]?.descripcion || '', num(f.total) ?? '',
      f.cae || '', fechaFactura(f.cae_vto), f.emisor?.razon_social || '', f.emisor?.cuit || '', f.receptor?.condicion_iva || '', f.order_id || f.id, ESTADOS[f.estado] || f.estado || '', f.envios || 0])];
}
