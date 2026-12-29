// Solapa Facturas (panel 3.14.0, 12/12/2026): Factura C de las ventas cobradas por QR, que emite el servicio polair-facturas.
// Funciones puras (se prueban con Node). Las facturas están en vending_facturas (o vending_facturas_prueba en homologación).

export const MIN = 60000;
const num = v => (v == null || v === '' ? null : Number(v));
export const fechaFactura = f => (f ? f.slice(6, 8) + '/' + f.slice(4, 6) + '/' + f.slice(0, 4) : '');
export const ESTADOS = { emitida: 'Emitida', emitiendo: 'Emitiéndose', error: 'Rechazada por ARCA', anulada: 'Anulada (rehecha a CUIT)' };
export const esNC = f => Number(f.tipo) === 13;
/** Lo que suma al total: facturas vigentes (ni anuladas ni notas de crédito). */
export const vigente = f => f.estado === 'emitida' && !esNC(f);
export const tipoTxt = f => esNC(f) ? 'Nota de crédito C' : 'Factura C';
export const clienteTxt = f => f.receptor?.doc_label ? (f.receptor.nombre || 'Consumidor final') + ' · ' + f.receptor.doc_label + ' ' + f.receptor.doc_nro : 'Consumidor final';

/** Link a la página pública de la factura (la misma que abre el cliente desde la máquina). */
export function linkFactura(origen, f, prueba) {
  return origen + '/factura/?o=' + encodeURIComponent(f.order_id || f.id) + (prueba || f.entorno && f.entorno !== 'produccion' ? '&prueba=1' : '');
}

/** Por qué una venta por QR cobrada no tiene factura (si ya debería tenerla). */
export function motivoSinFactura(v, ahora) {
  if (num(v.devuelto) > 0) return 'Devuelta: no se factura';
  if (v.estado_entrega === 'falla') return 'La entrega falló: no se factura hasta revisarla';
  if (ahora - num(v.fecha_ms) < 3 * MIN) return 'En proceso';   // desde 15/12 se factura apenas se paga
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
  const emitidas = lista.filter(vigente);
  const errores = lista.filter(f => f.estado === 'error');
  const primera = new Map();
  for (const f of todas) { const t = num(f.venta_ms); if (t != null && (!primera.has(f.maquina_id) || t < primera.get(f.maquina_id))) primera.set(f.maquina_id, t); }
  const conFactura = new Set(todas.map(f => f.order_id || f.id));
  const sinFactura = ventas.filter(v => enSel(v) && ['firebase_qr', 'mercadopago_point'].includes(v.origen) && v.estado_pago === 'aprobado' && v.prueba !== true
      && primera.has(v.maquina_id) && num(v.fecha_ms) >= primera.get(v.maquina_id) && num(v.fecha_ms) >= desde && num(v.fecha_ms) < hasta
      && !conFactura.has(v.order_id || v.venta_id))
    .sort((a, b) => num(b.fecha_ms) - num(a.fecha_ms))
    .map(v => ({ venta: v, motivo: motivoSinFactura(v, ahora) }));
  return {
    lista, emitidas: emitidas.length, errores, sinFactura, aCuit: emitidas.filter(f => f.receptor?.doc_label).length, notasCredito: lista.filter(f => esNC(f) && f.estado === 'emitida').length,
    total: Math.round(emitidas.reduce((s, f) => s + (num(f.total) || 0), 0) * 100) / 100,
    enviadas: emitidas.filter(f => (f.envios || 0) > 0).length,
    mails: emitidas.reduce((s, f) => s + (f.envios || 0), 0),
  };
}

/** Facturas de muestra para la demo, armadas desde sus ventas por QR (datos inventados). */
export function facturasDemo(ventas, ahora) {
  const qr = ventas.filter(v => ['firebase_qr', 'mercadopago_point'].includes(v.origen) && v.estado_pago === 'aprobado' && !(num(v.devuelto) > 0) && v.estado_entrega !== 'falla'
    && ahora - num(v.fecha_ms) > 15 * MIN).sort((a, b) => num(a.fecha_ms) - num(b.fecha_ms));
  const lista = qr.map((v, i) => {
    const d = new Date(num(v.fecha_ms) - 3 * 60 * MIN).toISOString().slice(0, 10).replace(/-/g, '');
    const id = v.order_id || v.venta_id || v.id, nro = i + 1;
    return { id, order_id: id, maquina_id: v.maquina_id, entorno: 'produccion', estado: 'emitida', tipo: 11, letra: 'C', pto_vta: 2, nro,
      numero: '00002-' + String(nro).padStart(8, '0'), fecha: d, venta_ms: num(v.fecha_ms), emitida_ms: num(v.fecha_ms) + 6000, total: num(v.monto),
      items: [{ descripcion: v.producto ? 'Hielo · ' + v.producto : 'Hielo' }], cae: '7650' + String(1000000000 + nro).slice(1), cae_vto: d,
      receptor: { condicion_iva: 'Consumidor Final' }, emisor: { razon_social: 'Muestra', cuit: '20000000001' }, envios: i % 4 === 0 ? 1 : 0 };
  });
  // la más nueva se rehízo a un CUIT: queda anulada, con su nota de crédito y la factura nueva
  const o = lista.at(-1);
  if (o) {
    const n = lista.length;
    o.estado = 'anulada'; o.reemplazo = o.id + '-R'; o.anulada_por = o.id + '-NC';
    lista.push({ ...o, id: o.id + '-NC', estado: 'emitida', tipo: 13, nro: 1, numero: '00002-00000001', asociado: { numero: o.numero, fecha: o.fecha }, envios: 0, reemplazo: undefined, anulada_por: undefined });
    lista.push({ ...o, id: o.id + '-R', estado: 'emitida', tipo: 11, nro: n + 1, numero: '00002-' + String(n + 1).padStart(8, '0'), envios: 1, reemplazo: undefined, anulada_por: undefined,
      receptor: { condicion_iva: 'IVA Responsable Inscripto', cuit: '30712345671', doc_label: 'CUIT', doc_nro: '30712345671', nombre: 'Hielería de muestra SA' } });
  }
  return lista;
}

/** Filas para exportar a CSV o Excel (para el contador). */
export function filasExportFacturas(lista, nombreMaq) {
  return [['Fecha', 'Tipo', 'Punto de venta', 'Número', 'Comprobante', 'Máquina', 'Detalle', 'Total', 'CAE', 'Vencimiento CAE', 'Emisor', 'CUIT emisor', 'Receptor', 'CUIT receptor', 'Nombre receptor', 'Comprobante asociado', 'Orden', 'Estado', 'Mails enviados'],
    ...lista.map(f => [fechaFactura(f.fecha), tipoTxt(f), f.pto_vta ?? '', f.nro ?? '', f.numero || '', nombreMaq(f.maquina_id), f.items?.[0]?.descripcion || '', num(f.total) == null ? '' : esNC(f) ? -num(f.total) : num(f.total),
      f.cae || '', fechaFactura(f.cae_vto), f.emisor?.razon_social || '', f.emisor?.cuit || '', f.receptor?.condicion_iva || '', f.receptor?.cuit || '', f.receptor?.nombre || '', f.asociado?.numero || '', f.order_id || f.id, ESTADOS[f.estado] || f.estado || '', f.envios || 0])];
}

// Mails de factura que el cliente pidió y no salieron (3.20.2). Los pedidos están en vending_facturas_pedidos (solo admin):
// el mail queda guardado ahí, no en la factura (que se lee sin login). Se mira el último pedido de cada orden.
export const ESTADOS_MAIL = { error: 'No salió', sin_factura: 'No había factura', tope_factura: 'Llegó al tope de envíos', pendiente: 'Reintentando' };
export function mailsSinEnviar(pedidos, facturas, ahora) {
  const ultimo = new Map();
  for (const p of pedidos) { const u = ultimo.get(p.orden); if (!u || num(p.ms) > num(u.ms)) ultimo.set(p.orden, p); }
  const porOrden = new Map(facturas.map(f => [f.order_id || f.id, f]));
  return [...ultimo.values()]
    .filter(p => p.estado !== 'enviado' && p.estado !== 'email_invalido' && ESTADOS_MAIL[p.estado] && !(p.estado === 'pendiente' && ahora - num(p.ms) < 2 * MIN))
    .map(p => { const f = porOrden.get(p.orden); const r = f?.reemplazo ? porOrden.get(f.reemplazo) : null;
      return { orden: p.orden, email: p.email, ms: num(p.ms), estado: p.estado, error: p.error || '', numero: (r || f)?.numero || '', maquina_id: (r || f)?.maquina_id || '',
        reenviable: !!(r || f) && (r || f).estado === 'emitida' && p.estado !== 'pendiente' && p.estado !== 'tope_factura' }; })
    .sort((a, b) => b.ms - a.ms);
}

// Visitas a la página de la factura (3.26.0). La página guarda en vending_facturas_visitas (solo admin) { orden, evento, ms }:
// 'visita' = alguien abrió la factura de esa orden (una por pestaña), 'info' = tocó «Quiero más información sobre las máquinas».
// No se cuentan la demo, las de prueba ni el «Ver» del panel. Se agrupan por la orden de la venta.
export function visitasPorOrden(visitas) {
  const m = new Map();
  for (const v of visitas) {
    if (!v.orden) continue;
    const x = m.get(v.orden) || { visitas: 0, info: 0, primera_ms: null };
    if (v.evento === 'info') x.info++; else { x.visitas++; if (x.primera_ms == null || num(v.ms) < x.primera_ms) x.primera_ms = num(v.ms); }
    m.set(v.orden, x);
  }
  return m;
}
// Una venta = su primera factura (sin las notas de crédito ni la rehecha a CUIT, que llevan la misma orden).
const ordenDe = f => f.order_id || f.id;
const esVentaOriginal = f => !esNC(f) && !String(f.id || '').endsWith('-R');
export function resumenVisitas(lista, porOrden) {
  const ventas = lista.filter(f => esVentaOriginal(f) && f.estado !== 'error');
  let abiertas = 0, visitas = 0, info = 0, conInfo = 0;
  for (const f of ventas) {
    const x = porOrden.get(ordenDe(f)); if (!x) continue;
    if (x.visitas) abiertas++;
    if (x.info) conInfo++;
    visitas += x.visitas; info += x.info;
  }
  return { ventas: ventas.length, abiertas, visitas, info, conInfo };
}
/** Texto de la columna «Visitas» de una factura ('' en las notas de crédito y la rehecha a CUIT). */
export function visitasTxt(f, porOrden) {
  if (!esVentaOriginal(f)) return '';
  const x = porOrden.get(ordenDe(f));
  if (!x || (!x.visitas && !x.info)) return 'No la abrió';
  return x.visitas + (x.visitas === 1 ? ' vez' : ' veces') + (x.info ? ' · tocó «más información»' + (x.info > 1 ? ' ×' + x.info : '') : '');
}
/** Visitas de muestra para la demo (datos inventados): abre más o menos la mitad y una toca «más información». */
export function visitasDemo(facturas) {
  const out = [];
  facturas.filter(esVentaOriginal).forEach((f, i) => {
    const ms = (num(f.venta_ms) || 0) + 40000;
    if (i % 2 === 0) out.push({ id: 'demo-v' + i, orden: ordenDe(f), evento: 'visita', ms });
    if (i % 6 === 0) out.push({ id: 'demo-i' + i, orden: ordenDe(f), evento: 'info', ms: ms + 30000 });
  });
  return out;
}
