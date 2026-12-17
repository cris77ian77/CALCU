// Historia de bolsas de las máquinas de hielo (17/12/2026).
// El servicio polair-bolsas publica en vending_bolsas un documento por máquina y por día (hora de Argentina) con
// los cambios del contador de bolsas de la placa: t[] (ms) y b[] (bolsas). Con eso el panel dibuja la línea y, en cada
// corte de conexión, compara las bolsas de antes y de después con las ventas que la placa entregó al volver.

const MIN_CORTE = 15 * 60000;   // igual que el stock de hielo: menos de 15 minutos sin conexión no cuenta como corte

// Puntos crudos [{ ms, b }] de una máquina, ordenados.
export function puntosBolsas(docs, maquinaId) {
  const out = [];
  for (const d of docs || []) {
    if (d.maquina_id !== maquinaId) continue;
    const t = d.t || [], b = d.b || [];
    for (let i = 0; i < t.length; i++) if (b[i] != null) out.push({ ms: t[i], b: b[i] });
  }
  out.sort((x, y) => x.ms - y.ms);
  return out.filter((p, i) => i === 0 || p.b !== out[i - 1].b || p.ms !== out[i - 1].ms);
}

export function bolsasEn(puntos, ms) {
  let v = null;
  for (const p of puntos) { if (p.ms > ms) break; v = p.b; }
  return v;
}
const primeroDesde = (puntos, ms) => puntos.find(p => p.ms >= ms) || null;

// Serie escalonada para linea(): mantiene el valor hasta el próximo cambio. Usa la clave kg porque así la lee linea().
export function serieBolsas(puntos, desde, hasta) {
  const serie = [];
  const ini = bolsasEn(puntos, desde);
  if (ini != null) serie.push({ ms: desde, kg: ini });
  let ant = ini;
  for (const p of puntos) {
    if (p.ms <= desde) continue;
    if (p.ms > hasta) break;
    if (ant != null) serie.push({ ms: p.ms, kg: ant });
    serie.push({ ms: p.ms, kg: p.b });
    ant = p.b;
  }
  if (ant != null && serie.length) serie.push({ ms: hasta, kg: ant });
  return serie;
}

// Recargas: el contador sube (se cargaron bolsas).
export function recargasBolsas(puntos, desde, hasta) {
  const out = [];
  for (let i = 1; i < puntos.length; i++) {
    const p = puntos[i], a = puntos[i - 1];
    if (p.ms < desde || p.ms > hasta || p.b <= a.b) continue;
    out.push({ ms: p.ms, de: a.b, a: p.b, cargadas: p.b - a.b });
  }
  return out;
}

// Cortes de conexión de la placa en el período, con la cuenta de bolsas.
//  tramos: [{ desde_ms, hasta_ms }] (vending_conexion, sistema 'maquina'); ventas: las de esa máquina (con bolsas y fecha_ms)
//  antes: bolsas al cortarse · despues: primera lectura al volver · faltan: antes − después
//  vendidas: bolsas de las ventas que la placa registró durante el corte · sinExplicar: faltan − vendidas
export function cortesBolsas(puntos, tramos, ventas, desde, hasta, ahora) {
  const out = [];
  for (const t of tramos || []) {
    const a = t.desde_ms, b = t.hasta_ms ?? ahora;
    if (b - a < MIN_CORTE || b < desde || a > hasta) continue;
    const antes = bolsasEn(puntos, a);
    const vuelta = t.hasta_ms != null ? primeroDesde(puntos, t.hasta_ms) : null;
    const despues = vuelta ? vuelta.b : null;
    const vs = (ventas || []).filter(v => v.fecha_ms >= a && v.fecha_ms <= b);
    const vendidas = vs.reduce((s, v) => s + (v.bolsas || 0), 0);
    const faltan = antes != null && despues != null ? antes - despues : null;
    out.push({ desde: a, hasta: b, abierto: t.hasta_ms == null, antes, despues, faltan, ventas: vs.length, vendidas,
      sinExplicar: faltan != null && faltan >= 0 ? faltan - vendidas : null, recargaEnElCorte: faltan != null && faltan < 0 });
  }
  return out.sort((x, y) => y.desde - x.desde);
}

// Datos de muestra para la demo: el contador baja con cada venta en bolsa, una recarga y un corte de un día.
export function demoBolsas(ventas, maquinaId, desde, ahora, corte = null) {
  const vs = (ventas || []).filter(v => v.maquina_id === maquinaId && v.bolsas).sort((a, b) => a.fecha_ms - b.fecha_ms);
  const recarga = ahora - 6 * 86400000;
  const inicial = vs.filter(v => v.fecha_ms >= desde && v.fecha_ms <= recarga).reduce((s, v) => s + v.bolsas, 0) + 25;
  let b = inicial, recargado = false, volvio = false;
  const t = [desde], bs = [b];
  for (const v of vs) {
    if (v.fecha_ms < desde) continue;
    if (!recargado && v.fecha_ms > recarga) { recargado = true; b = 250; t.push(recarga); bs.push(b); }
    if (corte && !volvio && v.fecha_ms >= corte.hasta_ms) { volvio = true; t.push(corte.hasta_ms); bs.push(b); }   // lectura al reconectar
    b = Math.max(0, b - v.bolsas);
    if (corte && v.fecha_ms >= corte.desde_ms && v.fecha_ms < corte.hasta_ms) continue;   // sin conexión: la placa no informa
    t.push(v.fecha_ms); bs.push(b);
  }
  return [{ id: maquinaId + '_demo', maquina_id: maquinaId, ms: desde, t, b: bs }];
}
