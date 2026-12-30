// Vending Ice Cube Polair · cálculos del panel (sin dependencias, se prueban con Node).
// Horas en milisegundos UTC. Los cortes de día y semana se hacen en hora de Argentina (UTC-3 todo el año,
// sin horario de verano desde 2009). Semanas de lunes a domingo.

export const DIA = 86400000;
const OFF = 3 * 3600000;                       // Argentina = UTC-3
export const ZONA = 'America/Argentina/Buenos_Aires';

// ---------- fechas en hora de Argentina ----------
export const inicioDia = ms => Math.floor((ms - OFF) / DIA) * DIA + OFF;
export function partesAR(ms) {
  const d = new Date(ms - OFF);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(),
    mi: d.getUTCMinutes(), s: d.getUTCSeconds(), dow: (d.getUTCDay() + 6) % 7 };  // dow 0 = lunes
}
export const inicioFecha = (y, m, d) => Date.UTC(y, m - 1, d) + OFF;
export const inicioSemana = ms => inicioDia(ms) - partesAR(ms).dow * DIA;
export function inicioMes(ms) { const p = partesAR(ms); return inicioFecha(p.y, p.m, 1); }
export function sumarMeses(ms, n) { const p = partesAR(ms); return inicioFecha(p.y, p.m + n, 1); }
const pad = n => String(n).padStart(2, '0');
export const claveDia = ms => { const p = partesAR(ms); return p.y + '-' + pad(p.m) + '-' + pad(p.d); };
export const fechaTxt = ms => ms == null ? 'Sin dato' : (p => pad(p.d) + '/' + pad(p.m) + '/' + p.y)(partesAR(ms));
export const horaTxt = (ms, seg) => ms == null ? 'Sin dato' : (p => pad(p.h) + ':' + pad(p.mi) + (seg ? ':' + pad(p.s) : ''))(partesAR(ms));
export const fechaHoraTxt = (ms, seg) => ms == null ? 'Sin dato' : fechaTxt(ms) + ' ' + horaTxt(ms, seg);
export function diaDesdeTxt(txt) {                           // "2026-11-29" -> 00:00 AR
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(txt || ''));
  return m ? inicioFecha(+m[1], +m[2], +m[3]) : null;
}
export const DIAS_SEM = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

// ---------- períodos ----------
export const PERIODOS = { hoy: 'Hoy', ayer: 'Ayer', semana: 'Esta semana', semana_ant: 'Semana anterior',
  mes: 'Este mes', mes_ant: 'Mes anterior', custom: 'Personalizado' };

// Devuelve { desde, hasta, prevDesde, prevHasta, enCurso, nombre, compTxt }. hasta es exclusivo.
export function periodo(nombre, ahora, desdeTxt, hastaTxt) {
  const hoy = inicioDia(ahora);
  let desde, hasta, prevDesde, prevHasta, enCurso = false, compTxt;
  if (nombre === 'ayer') { desde = hoy - DIA; hasta = hoy; prevDesde = desde - DIA; prevHasta = desde; compTxt = 'vs el día anterior'; }
  else if (nombre === 'semana') {
    desde = inicioSemana(ahora); hasta = desde + 7 * DIA; enCurso = true;
    prevDesde = desde - 7 * DIA; prevHasta = prevDesde + (ahora - desde); compTxt = 'vs semana anterior a esta altura';
  } else if (nombre === 'semana_ant') {
    hasta = inicioSemana(ahora); desde = hasta - 7 * DIA; prevDesde = desde - 7 * DIA; prevHasta = desde; compTxt = 'vs la semana previa';
  } else if (nombre === 'mes') {
    desde = inicioMes(ahora); hasta = sumarMeses(ahora, 1); enCurso = true;
    prevDesde = sumarMeses(ahora, -1); prevHasta = Math.min(desde, prevDesde + (ahora - desde)); compTxt = 'vs mes anterior a esta altura';
  } else if (nombre === 'mes_ant') {
    hasta = inicioMes(ahora); desde = sumarMeses(ahora, -1); prevDesde = sumarMeses(ahora, -2); prevHasta = desde; compTxt = 'vs el mes previo';
  } else if (nombre === 'custom') {
    desde = diaDesdeTxt(desdeTxt) ?? hoy; hasta = (diaDesdeTxt(hastaTxt) ?? desde) + DIA;
    if (hasta <= desde) hasta = desde + DIA;
    prevHasta = desde; prevDesde = desde - (hasta - desde); compTxt = 'vs el período anterior de igual duración';
    enCurso = hasta > ahora;
  } else {
    nombre = 'hoy'; desde = hoy; hasta = hoy + DIA; enCurso = true;
    prevDesde = hoy - DIA; prevHasta = prevDesde + (ahora - hoy); compTxt = 'vs ayer a esta hora';
  }
  if (enCurso && nombre === 'custom') { prevHasta = prevDesde + Math.min(hasta, ahora) - desde; }
  return { nombre, desde, hasta, prevDesde, prevHasta, enCurso, compTxt, finVisto: Math.min(hasta, ahora) };
}

// ---------- reglas de ventas ----------
export const esComercial = v => !v.prueba && v.estado_pago === 'aprobado';
export const enRango = (ms, a, b) => ms != null && ms >= a && ms < b;
/** Producto de la venta para agrupar y filtrar: el nombre único que le pone el panel (kilos + bolsa o granel, sin importar
 *  si lo anotó el QR o la máquina). Sin ese nombre, el identificador que trajo el registro. */
export const claveProducto = v => v.producto_nombre || String(v.producto_id) + '|' + v.producto;
export function pasaFiltros(v, f, maquinas) {
  if (f.maquina && v.maquina_id !== f.maquina) return false;
  if (f.sede && (maquinas[v.maquina_id]?.sede || 'Sin sede') !== f.sede) return false;
  if (f.producto && claveProducto(v) !== f.producto) return false;
  if (f.medio && v.medio !== f.medio) return false;
  return true;
}

export const MEDIOS = { debito: 'Débito', credito: 'Crédito', prepaga: 'Prepaga', dinero_cuenta: 'Dinero en cuenta (QR o celular)',
  qr: 'QR', cliente_habitual: 'Cliente habitual', otro: 'Otro medio', point_sin_dato: 'Point Smart · medio sin dato',
  monedas: 'Monedas', billetes: 'Billetes', tarjeta_ic: 'Tarjeta IC' };   // las tres últimas: máquinas de hielo PukuiCloud
// Máquinas de hielo en bolsa conectadas por el servidor polair-hielo (broker PukuiCloud): cobran ellas mismas
// (monedas, billetes y tarjeta) y registran cada venta con los kilos que pesó la balanza.
export const esHielo = m => !!m && m.tipo === 'hielo';
export const NIVEL_EVENTO = { falla: 'Falla', aviso: 'Aviso', info: 'Información', venta: 'Falla venta' };

// Fallas del sistema de ventas: la máquina puede seguir fabricando hielo, pero no puede vender.
// 171 balanza (S17) · 071 bolsas (S7) · 081 aire de empaque (S8).
// 021 (venta detenida) acompaña a 061 (falta de hielo) y no es una falla propia del sistema de ventas.
export const FALLAS_VENTA = [
  { codigo: '171', campo: 'falla_balanza', senal: 'S17', txt: 'Falla de la balanza' },
  { codigo: '071', campo: 'falta_bolsas', senal: 'S7', txt: 'Faltan bolsas o falla de bolsa' },
  { codigo: '081', campo: 'falta_aire_empaque', senal: 'S8', txt: 'Falta presión de aire (empaque)' },
];
const FALLA_VENTA_COD = Object.fromEntries(FALLAS_VENTA.map(f => [f.codigo, f]));
const FALLA_VENTA_CAMPO = Object.fromEntries(FALLAS_VENTA.map(f => [f.campo, f]));
export const codigoEvento = e => String(e?.codigo ?? e ?? '').trim();
export const esFallaVenta = e => !!FALLA_VENTA_COD[codigoEvento(e)];
export const txtFallaVenta = clave => FALLA_VENTA_CAMPO[clave]?.txt || FALLA_VENTA_COD[clave]?.txt || String(clave || '');
/** La placa dice «baja presión» a secas: es la presión del agua de red, no la del gas (28/12/2026, Cristian). */
export const nombreClaro = txt => String(txt ?? '').trim().replace(/(protección por |error de )?baja presión(?! de agua)/i, 'Baja presión de agua');

// Tipos de falla, cada uno con su color (variables --f-<k> en index.html). Los colores se midieron para que se
// distingan entre sí y del naranja (en marcha) y el azul (lleno), también sin distinguir bien el rojo del verde.
export const TIPOS_FALLA = [
  { k: 'alta', txt: 'Alta presión', codigos: ['121'] },
  { k: 'agua', txt: 'Baja presión de agua', codigos: ['131'] },
  { k: 'carga', txt: 'Carga o nivel de agua', codigos: ['101', '111'] },
  { k: 'fabricacion', txt: 'Falla de fabricación', codigos: ['091'] },
  { k: 'balanza', txt: 'Balanza', codigos: ['171'] },
  { k: 'bolsas', txt: 'Faltan bolsas o falla de bolsa', codigos: ['071'] },
  { k: 'otra', txt: 'Apagada u otra falla', codigos: ['081', '010'] },
];
const TIPO_POR_CODIGO = Object.fromEntries(TIPOS_FALLA.flatMap(t => t.codigos.map(c => [c, t.k])));
export const tipoFalla = e => TIPO_POR_CODIGO[codigoEvento(e)] || 'otra';
export const txtTipoFalla = k => TIPOS_FALLA.find(t => t.k === k)?.txt || 'Otra falla';
/** Tipo de falla de un tramo sin venta. Con dos fallas juntas manda la primera de FALLAS_VENTA (la balanza). */
export const tipoDeTramoVenta = t => tipoFalla(FALLAS_VENTA.find(f => (t?.fallas || []).includes(f.campo))?.codigo);
/** Texto del evento: el que trajo el servidor, o el nombre conocido del código si llegó vacío. */
export function txtEvento(e) {
  const t = nombreClaro(e?.txt);
  if (t) return t;
  const f = FALLA_VENTA_COD[codigoEvento(e)];
  if (f) return f.txt;
  const c = codigoEvento(e);
  return c ? 'Código ' + c : '';
}
const bitOn = v => v === true || v === 1 || v === '1';
const boolDefinido = v => v === true || v === false;
/** Fallas de venta prendidas en un cambio de estado. Los documentos viejos pueden no traer los booleanos. */
export function fallasVentaDeEstado(e) {
  if (!e) return [];
  return FALLAS_VENTA.filter(f => e[f.campo] === true).map(f => f.campo);
}
/** Fallas de venta según el estado actual de la máquina (S7, S8, S17). */
export function fallasVentaDeValores(valores) {
  if (!valores) return [];
  return FALLAS_VENTA.filter(f => valores[f.senal] != null && bitOn(valores[f.senal])).map(f => f.campo);
}
function flagsActuales(extra = {}) {
  const act = extra.estadoActual || extra.estado || null;
  const out = {};
  let hay = false;
  if (act) {
    for (const f of FALLAS_VENTA) {
      if (boolDefinido(act[f.campo])) { out[f.campo] = act[f.campo]; hay = true; }
    }
    const val = act.valores || extra.valores || null;
    if (val) {
      const haySenal = FALLAS_VENTA.some(f => val[f.senal] != null);
      for (const f of FALLAS_VENTA) {
        if (out[f.campo] != null) continue;
        if (val[f.senal] != null) { out[f.campo] = bitOn(val[f.senal]); hay = true; }
        else if (haySenal) { out[f.campo] = false; hay = true; }
      }
    }
  } else if (extra.valores) {
    const haySenal = FALLAS_VENTA.some(f => extra.valores[f.senal] != null);
    for (const f of FALLAS_VENTA) {
      if (extra.valores[f.senal] != null) { out[f.campo] = bitOn(extra.valores[f.senal]); hay = true; }
      else if (haySenal) { out[f.campo] = false; hay = true; }
    }
  }
  return hay ? out : null;
}
const txtDeFallas = fallas => (fallas || []).map(txtFallaVenta).join(' · ');
const mismasFallas = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Tramos en los que estuvo activa alguna falla de venta, recortados a [desde, min(hasta, ahora)].
 *  extra.estados: vending_estados (falla_balanza, falta_bolsas, falta_aire_empaque; pueden faltar en docs viejos)
 *  extra.estadoActual: { ms, valores } de m.hielo, para saber si sigue activa hasta ahora
 *  Si no hay estado posterior con esos booleanos, se usa el evento 171/071/081 y el estado actual. */
export function tramosFallaVenta(eventos, desde, hasta, ahora = Date.now(), extra = {}) {
  const fin = Math.min(hasta, ahora);
  if (!(fin > desde)) return [];
  const actuales = flagsActuales(extra);
  const msActual = extra.estadoActual?.ms ?? extra.estado?.ms ?? ahora;
  const porCampo = {};
  for (const f of FALLAS_VENTA) porCampo[f.campo] = tramosDeFallaVenta(f, eventos, extra.estados, actuales, msActual, desde, fin, ahora);
  const cortes = new Set([desde, fin]);
  for (const lista of Object.values(porCampo)) for (const t of lista) { cortes.add(t.desde); cortes.add(t.hasta); }
  const xs = [...cortes].filter(ms => ms >= desde && ms <= fin).sort((a, b) => a - b);
  const tramos = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1];
    if (!(b > a)) continue;
    const fallas = FALLAS_VENTA.filter(f => porCampo[f.campo].some(t => t.desde <= a && t.hasta >= b)).map(f => f.campo);
    if (!fallas.length) continue;
    const u = tramos[tramos.length - 1];
    if (u && u.hasta === a && mismasFallas(u.fallas, fallas)) u.hasta = b;
    else tramos.push({ desde: a, hasta: b, fallas, txt: txtDeFallas(fallas) });
  }
  return tramos;
}
function tramosDeFallaVenta(f, eventos, estados, actuales, msActual, desde, fin, ahora) {
  const defs = (estados || []).filter(e => e && e.ms != null && !esReconexion(e) && boolDefinido(e[f.campo]))
    .map(e => ({ ms: e.ms, on: e[f.campo] === true })).sort((a, b) => a.ms - b.ms);
  const evs = (eventos || []).filter(e => e && e.ms != null && codigoEvento(e) === f.codigo).map(e => e.ms).sort((a, b) => a - b);
  const actualOn = actuales ? actuales[f.campo] : null;
  const out = [];
  const poner = (a, b) => {
    const d = Math.max(a, desde), h = Math.min(b, fin);
    if (h > d) out.push({ desde: d, hasta: h });
  };
  if (defs.length) {
    let on = false, ini = null;
    for (const p of defs) {
      if (p.ms > fin) break;
      if (p.on && !on) { on = true; ini = p.ms; }
      else if (!p.on && on) { poner(ini, p.ms); on = false; ini = null; }
    }
    // eventos posteriores al último estado con booleano: arrancan la falla si el estado todavía no la cerró
    const ultimo = [...defs].reverse().find(p => p.ms <= Math.max(fin, ahora)) || defs[defs.length - 1];
    for (const ms of evs) {
      if (ms <= ultimo.ms) continue;
      if (!on) { on = true; ini = ms; }
    }
    if (on) {
      if (actualOn === false) poner(ini, Math.max(ini, Math.min(msActual, ahora)));
      else poner(ini, ahora);
    } else if (actualOn === true) {
      poner(Math.min(msActual, ahora), ahora);
    }
    return out;
  }
  // sin estados con booleanos: el evento arranca la falla; el estado actual dice si sigue hasta ahora
  if (actualOn === true) {
    const ultimoEv = [...evs].reverse().find(ms => ms <= ahora);
    poner(ultimoEv != null ? ultimoEv : Math.min(msActual, ahora), ahora);
    return out;
  }
  if (actualOn == null && evs.length) {
    const ultimoEv = [...evs].reverse().find(ms => ms <= ahora);
    if (ultimoEv != null) poner(ultimoEv, ahora);
  }
  return out;
}
/** Tramo de falla de venta que cubre ese instante, o null. */
export const fallaVentaEn = (tramos, ms) => (tramos || []).find(t => ms >= t.desde && ms < t.hasta) || null;

// ---------- producción de hielo (marcha y parada) a partir del historial de la máquina ----------
// La máquina anota cuándo arranca a fabricar (041) y por qué para: depósito lleno (051) o una falla o protección.
// Los demás eventos (venta, falta de hielo, bolsas, bloqueo, fallas de venta 071/081/171) no cambian si fabrica o no.
// 081 es falta de aire de empaque: no es una falla de fabricación.
// Además del historial (que solo anota cuando algo se prende), el servidor guarda cada cambio del estado que la máquina
// manda cada minuto (vending_estados: encendida, fabricando, lleno, falta_hielo): con eso se sabe cuándo terminó cada cosa.
// Y mientras la máquina no responde al servidor (desenchufada o sin internet) no se cuenta que fabrica: «sin conexión».
export const ESTADO_PRODUCCION = { marcha: 'En marcha', lleno: 'Parada · depósito lleno', falla: 'Parada · falla, protección o apagada',
  parada: 'Parada · sin fabricar', sin_conexion: 'Sin conexión · no se cuenta', sin_dato: 'Sin dato' };
const CODIGOS_PRODUCCION = { '041': 'marcha', '051': 'lleno', '091': 'falla', '101': 'falla', '111': 'falla', '121': 'falla', '131': 'falla', '010': 'falla' };
export const estadoProduccionDeEvento = codigo => CODIGOS_PRODUCCION[String(codigo ?? '').trim()] || null;
/** Estado de producción según un cambio de estado guardado por el servidor (vending_estados). */
export const estadoProduccionDeEstado = e => e.encendida === false ? 'falla' : e.fabricando ? 'marcha' : e.lleno ? 'lleno' : 'parada';
const txtEstado = e => e.encendida === false ? 'Apagada (estado de la máquina)' : e.fabricando ? 'Fabricando hielo (estado de la máquina)'
  : e.lleno ? 'Depósito de hielo lleno (estado de la máquina)' : 'Sin fabricar (estado de la máquina)';
/** Si venía de una falla y el estado nuevo es solo «sin fabricar», sigue siendo esa falla.
 *  La máquina no se para porque sí: el tiempo detenido después de alta presión u otra falla se informa como esa falla. */
export function estadoTrasCambio(estado, nuevo) {
  if (nuevo === 'parada' && estado === 'falla') return 'falla';
  return nuevo;
}
const totVacio = () => ({ marcha: 0, lleno: 0, falla: 0, parada: 0, sin_conexion: 0, sin_dato: 0 });
/** Parte los tramos con los cortes de conexión de la máquina ([{ desde_ms, hasta_ms|null }]): esos pedazos pasan a «sin conexión». */
export function conCortes(tramos, cortes, ahora = Date.now()) {
  const cs = (cortes || []).map(c => [c.desde_ms, c.hasta_ms ?? ahora]).filter(([a, b]) => a != null && b > a).sort((x, y) => x[0] - y[0]);
  if (!cs.length) return tramos;
  const out = [];
  const poner = t => { const u = out[out.length - 1]; if (u && u.estado === 'sin_conexion' && t.estado === 'sin_conexion' && u.hasta === t.desde) u.hasta = t.hasta; else out.push(t); };
  for (const t of tramos) {
    let ini = t.desde;
    for (const [a, b] of cs) {
      if (b <= ini || a >= t.hasta) continue;
      if (a > ini) poner({ ...t, desde: ini, hasta: a });
      const fin = Math.min(b, t.hasta);
      poner({ desde: Math.max(a, ini), hasta: fin, estado: 'sin_conexion', motivo: 'La máquina no respondía al servidor (desenchufada o sin internet)' });
      ini = fin;
    }
    if (t.hasta > ini) poner({ ...t, desde: ini });
  }
  return out;
}

/** Tramos de marcha y parada de una máquina entre desde y hasta (hasta exclusivo; se corta en 'ahora').
 *  eventos: los de esa máquina (pueden incluir anteriores a 'desde', sirven para saber cómo arrancó el período).
 *  extra.estados: cambios de estado (vending_estados) · extra.cortes: tramos sin conexión de la placa (vending_conexion). */
export function produccion(eventos, desde, hasta, ahora = Date.now(), extra = {}) {
  const fin = Math.min(hasta, ahora);
  const tot = totVacio();
  if (fin <= desde) return { tramos: [], tot, ciclos: [], reposiciones: [], llenadoMedioMs: null, reposicionMediaMs: null, pctMarcha: null, actual: null };
  const cambios = [...eventos.map(e => ({ ms: e.ms, estado: estadoProduccionDeEvento(e.codigo), txt: nombreClaro(e.txt), codigo: codigoEvento(e) })),
    ...(extra.estados || []).filter(e => !esReconexion(e)).map(e => ({ ms: e.ms, estado: estadoProduccionDeEstado(e), txt: txtEstado(e), codigo: e.encendida === false ? '010' : '' }))]
    .filter(c => c.estado && c.ms != null).sort((a, b) => a.ms - b.ms);
  let estado = 'sin_dato', motivo = 'Sin eventos de la máquina antes de este momento', codigo = '', ini = desde;
  for (const c of cambios) {
    if (c.ms > desde) break;
    const sig = estadoTrasCambio(estado, c.estado);
    if (sig === estado && estado === 'falla' && c.estado === 'parada') continue;   // el «sin fabricar» posterior no borra la falla
    estado = sig; motivo = c.txt; codigo = c.codigo;
  }
  let tramos = [];
  const cerrar = h => { if (h > ini) tramos.push({ desde: ini, hasta: h, estado, motivo, ...(estado === 'falla' ? { falla: tipoFalla(codigo) } : {}) }); };
  for (const c of cambios) {
    if (c.ms <= desde) continue;
    if (c.ms >= fin) break;
    const sig = estadoTrasCambio(estado, c.estado);
    // el mismo estado otra vez (otro "fabricando", o el aviso y el estado juntos): sigue igual. Las fallas sí se parten (cambia el motivo).
    if (sig === estado && estado !== 'falla') continue;
    if (sig === estado && estado === 'falla' && c.estado === 'parada') continue;
    cerrar(c.ms);
    if (!(c.estado === 'parada' && sig === 'falla')) { motivo = c.txt; codigo = c.codigo; }
    estado = sig; ini = c.ms;
  }
  cerrar(fin);
  tramos = conCortes(tramos, extra.cortes, ahora);
  for (const t of tramos) tot[t.estado] += t.hasta - t.desde;
  const ll = llenados(eventos, desde, fin);
  const prom = l => l.length ? l.reduce((s, c) => s + c.dur, 0) / l.length : null;
  const conDato = tot.marcha + tot.lleno + tot.falla + tot.parada;
  return { tramos, tot, ciclos: ll.completos, reposiciones: ll.reposiciones, llenadoMedioMs: prom(ll.completos), reposicionMediaMs: prom(ll.reposiciones),
    pctMarcha: conDato ? tot.marcha / conDato : null, actual: tramos.length ? tramos[tramos.length - 1].estado : estado };
}

/** Llenados del depósito que terminan entre desde y hasta.
 *  - completo: desde vacío. Arranca con el primer «Fabricando hielo» después de «Falta hielo» (061) y termina con «Depósito lleno».
 *    Las paradas por falla o protección del medio cuentan dentro del tiempo (y se informan aparte como pausa).
 *  - reposición: vuelve a fabricar después de un «Depósito lleno» sin haberse vaciado (se vendieron algunas bolsas).
 *  dur = tiempo de reloj de punta a punta · marcha = dur menos las pausas. */
export function llenados(eventos, desde, hasta) {
  const evs = eventos.filter(e => e.ms != null).map(e => ({ ms: e.ms, c: String(e.codigo ?? '').trim() })).sort((a, b) => a.ms - b.ms);
  const completos = [], reposiciones = [];
  let vacio = false, abierto = null, pausaDesde = null;
  for (const e of evs) {
    if (e.ms >= hasta) break;
    const est = estadoProduccionDeEvento(e.c);
    if (e.c === '061') { vacio = true; if (abierto) abierto.tipo = 'completo'; continue; }
    if (est === 'marcha') {
      if (!abierto) { abierto = { desde: e.ms, tipo: vacio ? 'completo' : 'reposicion', pausa: 0 }; vacio = false; }
      else if (pausaDesde != null) { abierto.pausa += e.ms - pausaDesde; pausaDesde = null; }
    } else if (est === 'falla') { if (abierto && pausaDesde == null) pausaDesde = e.ms; }
    else if (est === 'lleno') {
      if (abierto) {
        const c = { desde: abierto.desde, hasta: e.ms, dur: e.ms - abierto.desde, pausa: abierto.pausa, marcha: e.ms - abierto.desde - abierto.pausa };
        if (e.ms >= desde) (abierto.tipo === 'completo' ? completos : reposiciones).push(c);
      }
      abierto = null; pausaDesde = null; vacio = false;
    }
  }
  return { completos, reposiciones };
}

// ---------- costos de la máquina de hielo: electricidad (modelo marcha / stand by) y bolsas ----------
// Con las lecturas del medidor (kWh acumulados) y las horas en marcha y paradas de cada tramo entre lecturas
// se ajusta E = kW_marcha · h_marcha + kW_standby · h_parada (mínimos cuadrados).
//  - Cada tramo pesa según su error esperable (5 % de lo medido + 0,1 kWh del medidor): así unas pocas horas con el
//    depósito lleno, que miden bien el stand by, no quedan tapadas por un tramo de una semana.
//  - Un tramo con menos de 3 horas encendida no se usa: unos minutos de diferencia en la hora de la lectura lo cambian todo.
//  - Los dos consumos se calculan solo si hay tramos con una proporción de marcha bien distinta (25 puntos o más).
//    Con proporciones parecidas la cuenta cierra igual, pero da cualquier cosa (la 07 daba 1,6 y 0,85 kW).
//  - Si no, el stand by es el cargado a mano o el estimado, y con él se despeja el de marcha.
//  - Sin lecturas se usa el consumo estimado, y se avisa que es estimado.
//  - Los valores cargados a mano en costos.kw_marcha / kw_standby mandan sobre el cálculo.
// Las lecturas pueden llevar cortes_apagada: en los cortes de conexión desde la lectura anterior la máquina
// estuvo apagada, o sea que esas horas no consumieron (en vez de contar como falta de datos).
/** Consumo de una ICE-450 sin mediciones propias: medidor de la 07, del 04 al 22/12/2026 (el stand by es supuesto). */
export const CONSUMO_DEFECTO = { kw_marcha: 2.85, kw_standby: 0.2 };
const HORAS_TRAMO_MIN = 3, DIF_MARCHA_MIN = 0.25;
export function tramosMedidor(lecturas, eventos, extra = {}) {
  const ls = (lecturas || []).filter(l => l && l.ms != null && Number.isFinite(Number(l.kwh))).map(l => ({ ...l, kwh: Number(l.kwh) })).sort((a, b) => a.ms - b.ms);
  const out = [];
  for (let i = 1; i < ls.length; i++) {
    const a = ls[i - 1], b = ls[i], p = produccion(eventos, a.ms, b.ms, b.ms, extra);
    const h = x => x / 3600000, dur = b.ms - a.ms;
    // sin conexión: no se sabe si consumió (desenchufada o sin internet), salvo que esté marcado que estuvo apagada
    const apagada = b.cortes_apagada === true, corte = p.tot.sin_conexion, falta = p.tot.sin_dato + (apagada ? 0 : corte);
    const t = { desde: a.ms, hasta: b.ms, kwh: b.kwh - a.kwh, hMarcha: h(p.tot.marcha), hParada: h(p.tot.lleno + p.tot.falla + p.tot.parada),
      hApagada: apagada ? h(corte) : 0, hSinDato: h(falta), horas: h(dur) };
    const conDato = t.kwh >= 0 && dur > 0 && falta <= dur * 0.05, corto = t.hMarcha + t.hParada < HORAS_TRAMO_MIN;
    t.valido = conDato && !corto;
    t.motivo = t.kwh < 0 ? 'La lectura es menor que la anterior' : t.valido ? ''
      : conDato ? 'Estuvo encendida muy pocas horas para medir el consumo'
      : !apagada && p.tot.sin_dato <= dur * 0.05 ? 'Hubo cortes de conexión: si la máquina estuvo apagada, marcalo en «Cargar lecturas y precios»'
        : 'Faltan eventos de la máquina en ese tramo';
    out.push(t);
  }
  return out;
}
export function modeloConsumo(costos, eventos, extra = {}) {
  const c = costos || {}, tramos = tramosMedidor(c.lecturas, eventos, extra), ok = tramos.filter(t => t.valido);
  const man = k => (c[k] == null || c[k] === '' || !Number.isFinite(Number(c[k])) ? null : Number(c[k]));
  const manM = man('kw_marcha'), manS = man('kw_standby');
  let kwM = null, kwS = null, metodo = 'sin_datos', aviso = '';
  const sum = f => ok.reduce((s, t) => s + f(t) / (0.05 * t.kwh + 0.1) ** 2, 0);
  const sMM = sum(t => t.hMarcha ** 2), sSS = sum(t => t.hParada ** 2), sMS = sum(t => t.hMarcha * t.hParada);
  const sME = sum(t => t.hMarcha * t.kwh), sSE = sum(t => t.hParada * t.kwh);
  const prop = ok.map(t => t.hMarcha / (t.hMarcha + t.hParada));
  const distintos = prop.length >= 2 && Math.max(...prop) - Math.min(...prop) >= DIF_MARCHA_MIN;
  const det = sMM * sSS - sMS * sMS;
  if (distintos && det > 0) {
    kwM = (sME * sSS - sSE * sMS) / det; kwS = (sSE * sMM - sME * sMS) / det; metodo = 'medido';
    if (kwM < 0 || kwS < 0) { aviso = 'Las lecturas no cierran con un consumo positivo: revisá las fechas y los kWh.'; kwM = kwS = null; metodo = 'sin_datos'; }
  }
  const s = manS ?? kwS ?? CONSUMO_DEFECTO.kw_standby;
  if (sMM > 0 && (kwM == null || manS != null)) {
    const x = (sME - s * sMS) / sMM;
    if (x > 0) { kwM = x; if (metodo !== 'medido') metodo = sSS > 0 ? 'medido_con_standby' : 'medido'; }
    else aviso = 'Las lecturas no cierran con un consumo positivo: revisá las fechas y los kWh.';
  }
  const fuente = { marcha: manM != null ? 'manual' : kwM != null ? 'medido' : 'estimado', standby: manS != null ? 'manual' : kwS != null ? 'medido' : 'estimado' };
  const num = x => x.toFixed(2).replace('.', ',');
  const difiere = (a, b) => a != null && b != null && Math.abs(a - b) > Math.max(0.1, 0.15 * b);
  const distinto = [difiere(manM, kwM) && `en producción el medidor da ${num(kwM)} kW y está cargado ${num(manM)} a mano`,
    difiere(manS, kwS) && `en stand by el medidor da ${num(kwS)} kW y está cargado ${num(manS)} a mano`].filter(Boolean);
  if (aviso) { /* las lecturas no cierran: es lo primero que hay que revisar */ }
  else if (distinto.length) aviso = `Ojo: ${distinto.join(' y ')}. Para usar el medido, borrá el valor a mano.`;
  else if (fuente.marcha === 'estimado') aviso = 'Consumo estimado para una ICE-450. Para medir el de esta máquina, cargá dos lecturas del medidor con unos días de diferencia.';
  else if (kwM != null && kwS == null) aviso = 'El consumo en stand by no está medido. Para medirlo, cargá una lectura con el depósito lleno y otra unas horas después, antes de que vuelva a fabricar.';
  return { kwMarcha: manM ?? kwM ?? CONSUMO_DEFECTO.kw_marcha, kwStandby: s, kwMarchaCalc: kwM, kwStandbyCalc: kwS, metodo, aviso, tramos, validos: ok.length, fuente };
}
/** Costos y ganancia de una máquina en un período. ventas: las ya consolidadas de esa máquina. */
export function costosHielo(m, ventas, eventos, desde, hasta, ahora = Date.now(), extra = {}) {
  const c = m.costos || {}, mod = modeloConsumo(c, eventos, extra), p = produccion(eventos, desde, hasta, ahora, extra);
  const h = x => x / 3600000, hM = h(p.tot.marcha), hS = h(p.tot.lleno + p.tot.falla + p.tot.parada), hSin = h(p.tot.sin_dato + p.tot.sin_conexion);
  const precio = Number(c.precio_kwh) || null, bolsaPrecio = c.costo_bolsa === '' || c.costo_bolsa == null ? null : Number(c.costo_bolsa);
  const kwh = mod.kwMarcha * hM + mod.kwStandby * hS;
  const vs = ventas.filter(v => esComercial(v) && enRango(v.fecha_ms, desde, hasta));
  const bruto = vs.reduce((s, v) => s + (v.monto || 0), 0), devuelto = vs.reduce((s, v) => s + (v.devuelto || 0), 0);
  const comision = vs.reduce((s, v) => s + (v.comision || 0), 0), kg = vs.reduce((s, v) => s + (v.kg || 0), 0);
  const bolsas = vs.reduce((s, v) => s + (v.bolsas || 0), 0);
  const costoElec = kwh != null && precio ? kwh * precio : null, costoBolsas = bolsaPrecio != null ? bolsas * bolsaPrecio : null;
  const ingreso = bruto - devuelto - comision;
  const costo = (costoElec ?? 0) + (costoBolsas ?? 0), completo = costoElec != null && costoBolsas != null;
  // la bolsa de 4 kg (la más vendida): lo cobrado de verdad por cada una, la electricidad de esos 4 kg y la bolsa
  const b4 = vs.filter(v => v.tipo_venta === 'bolsa' && Math.abs((v.kg || 0) - 4) < 0.3), cobrado4 = b4.reduce((s, v) => s + (v.monto || 0) - (v.devuelto || 0) - (v.comision || 0), 0);
  const elec4 = costoElec != null && kg ? costoElec / kg * 4 : null;
  const porBolsa4 = b4.length ? { ventas: b4.length, precio: cobrado4 / b4.length, elec: elec4, bolsa: bolsaPrecio, costo: (elec4 ?? 0) + (bolsaPrecio ?? 0), ganancia: cobrado4 / b4.length - (elec4 ?? 0) - (bolsaPrecio ?? 0) } : null;
  return { porBolsa4, modelo: mod, horas: { marcha: hM, parada: hS, sinDato: hSin }, kwh, precio, bolsaPrecio, costoElec, costoBolsas, costo, completo,
    ventas: vs.length, bruto, devuelto, comision, ingreso, kg, bolsas, ganancia: ingreso - costo, margen: ingreso ? (ingreso - costo) / ingreso : null,
    porKg: kg ? { costo: costo / kg, elec: costoElec != null ? costoElec / kg : null, precio: ingreso / kg, ganancia: (ingreso - costo) / kg } : null };
}
/** Lo que falta para un costo completo (el consumo nunca falta: sin lecturas se usa el estimado). Las mismas cargas que avisa la solapa Costos. */
export function faltanCostosHielo(c) {
  return [!c?.precio && 'el precio del kWh', c?.bolsaPrecio == null && 'el costo de la bolsa'].filter(Boolean);
}
/** Nota del retorno cuando se calcula igual, pero sin alguna de esas cargas. */
export function notaFaltanCostos(faltan) {
  if (!faltan?.length) return '';
  return 'Falta cargar ' + faltan.join(', ').replace(/, ([^,]*)$/, ' y $1') + ' en Costos: el retorno real puede ser más largo.';
}

// ---------- stock estimado de hielo en el depósito ----------
// Balance de kilos: stock = stock en el último aviso + fabricado − vendido (kilos pesados) − derretido.
// Lo fabricado ya no es un valor fijo: con temperatura horaria se usa la tabla de producción de la máquina
// (kg/h según el tramo de temperatura de esa hora). La tabla se aprende en el navegador y no se guarda.
// Sin temperatura de esa hora, se sigue usando la producción cargada.
// Se corrige solo con los avisos de la máquina: «Depósito lleno» (051) = capacidad y «Falta hielo» (061) = 0.
// El estado actual de la máquina (S5 lleno / S6 falta hielo) también sirve de aviso.
// Derretimiento con temperatura (opcional): si está cargado «derretimiento por grado» (k) y hay temperatura de esa hora
// en la ciudad de la máquina, lo que se derrite en la hora es k × temperatura. Si no, se usa el derretimiento fijo.
// k se calibra fuera del panel (con Claude), con las reposiciones de la máquina.
// Valores de arranque (23/12/2026): 75 kg y 6,1 kg por tanda, de las máquinas ICE de Polair. El derretimiento fijo
// sigue en 4 kg/h: es el respaldo de siempre cuando no hay temperatura ni k; no se escala con la capacidad porque
// el derretimiento depende del aislamiento y del calor, no de llenar 75 o 100 kg. Cada máquina puede pisar estos valores.
export const STOCK_DEFECTO = { capacidad_kg: 75, produccion_kg_dia: 450, derretimiento_kg_h: 4, derretimiento_kg_h_c: null, kg_tanda: 6.1 };
export const VARIABLES_STOCK = [
  ['capacidad_kg', 'Capacidad del depósito', 'kg', 'Cuánto hielo hay cuando la máquina avisa «Depósito lleno». Por defecto 75 kg, hasta cargar el de esta máquina.'],
  ['produccion_kg_dia', 'Producción', 'kg cada 24 h', 'Referencia cargada para esta máquina. Sin mediciones se toma a 20 °C; con datos, el stock usa la tabla por temperatura de cada hora.'],
  ['derretimiento_kg_h', 'Derretimiento fijo', 'kg por hora', 'Lo que se pierde por hora, en marcha o parada (igual en los dos casos). Se usa cuando no hay derretimiento por grado o falta la temperatura. Por defecto 4 kg/h (respaldo genérico, no sale de esta máquina).'],
  ['derretimiento_kg_h_c', 'Derretimiento por grado', 'kg por hora por °C', 'Con temperatura: lo que se derrite en cada hora con el depósito lleno y la máquina parada = este valor × la temperatura de esa hora en la ciudad de la máquina. Mientras fabrica se derrite 3 veces eso. Con menos hielo se derrite proporcionalmente menos (con la mitad, la mitad).'],
  ['kg_tanda', 'Kilos por tanda', 'kg', 'Lo que hace cada tanda (siempre lo mismo: la máquina usa la misma agua). Por defecto 6,1 kg. Si hay tandas medidas, el stock aprende el de esta máquina. Cargalo si pesaste una tanda: ahí queda fijo.'],
];
const numOk = v => v !== '' && v != null && Number.isFinite(Number(v)) && Number(v) >= 0;
const coordOk = (v, lim) => v !== '' && v != null && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= lim;
/** Variables del modelo de una máquina: las cargadas en m.stock o, si no hay, las de por defecto. */
export function parametrosStock(m) {
  const s = (m && m.stock) || {}, out = { fuente: {} };
  for (const [k] of VARIABLES_STOCK) {
    const ok = numOk(s[k]);
    out[k] = ok ? Number(s[k]) : STOCK_DEFECTO[k];
    out.fuente[k] = ok ? 'cargado' : STOCK_DEFECTO[k] == null ? 'sin_cargar' : 'por_defecto';
  }
  out.produccion_kg_h = out.produccion_kg_dia / 24;
  out.ubicacion = coordOk(s.lat, 90) && coordOk(s.lon, 180) ? { ciudad: String(s.ciudad || '').trim(), lat: Number(s.lat), lon: Number(s.lon) } : null;
  out.fuente.ubicacion = out.ubicacion ? 'cargado' : 'sin_cargar';
  // sin ubicación cargada y sin cliente: está en la planta (todas arrancan ahí hasta que se llevan a un cliente)
  if (!out.ubicacion && !enCliente(m)) { out.ubicacion = { ...UBICACION_PLANTA }; out.fuente.ubicacion = 'por_defecto'; }
  return out;
}
// Planta de Polair: ahí están las máquinas hasta que se llevan a un cliente (13/12/2026). Coordenadas de Rosario (para la temperatura).
export const UBICACION_PLANTA = { ciudad: 'Rosario · La República 7951 (planta Polair)', lat: -32.95, lon: -60.66 };
/** ¿Está en un cliente? (tiene cargado el cliente en la ficha). Sin cliente = en la planta, de prueba. */
export const enCliente = m => !!String((m && m.cliente) || '').trim();
/** ¿Usa temperatura? Hace falta k cargado, la ubicación y una función temp(ms) → °C (o null si no hay dato de esa hora). */
export const usaTemperatura = (params, temp) => params.derretimiento_kg_h_c != null && !!params.ubicacion && typeof temp === 'function';
/** Derretimiento (kg/h) en un momento: k × temperatura de esa hora (× derretimientoMarcha si está fabricando), o el fijo si no hay temperatura. */
export function derretimientoEn(params, temp, ms, fabricando = false) {
  if (!usaTemperatura(params, temp)) return params.derretimiento_kg_h;
  const T = temp(ms);
  return T == null || !Number.isFinite(T) ? params.derretimiento_kg_h : params.derretimiento_kg_h_c * Math.max(0, T) * factorDerretimiento(fabricando);
}
/** Cuántas veces más se derrite fabricando que parada (idea de Cristian, 27/12/2026). k es siempre el de la máquina parada.
 *  Solo con temperatura: el derretimiento fijo es un respaldo y no se multiplica. */
export const factorDerretimiento = fabricando => fabricando ? AJUSTE_PROD.derretimientoMarcha : 1;
/** Kilos derretidos entre a y b (hora por hora si hay temperatura). */
export function derretidoEntre(params, temp, a, b, fabricando = false) {
  if (!(b > a)) return 0;
  if (!usaTemperatura(params, temp)) return params.derretimiento_kg_h * (b - a) / H;
  let kg = 0;
  for (let t = a; t < b;) { const fin = Math.min(b, Math.floor(t / H) * H + H); kg += derretimientoEn(params, temp, t, fabricando) * (fin - t) / H; t = fin; }
  return kg;
}
/** Temperatura por hora a partir de la respuesta de Open-Meteo pedida con timeformat=unixtime: ms → °C. */
export function tempHoraDesdeOpenMeteo(j) {
  const mapa = new Map(), ts = j?.hourly?.time || [], vs = j?.hourly?.temperature_2m || [];
  ts.forEach((s, i) => { if (vs[i] != null && Number.isFinite(vs[i])) mapa.set(s * 1000, vs[i]); });
  return { mapa, temp: ms => mapa.get(Math.floor(ms / H) * H) ?? null };
}
/** Une varias series horarias (archivo histórico + pronóstico reciente). Las que vienen después pisan el solape. */
export function combinarTemps(partes) {
  const mapa = new Map();
  for (const p of partes || []) for (const [k, v] of (p?.mapa || [])) if (v != null && Number.isFinite(v)) mapa.set(k, v);
  let desde = null;
  for (const k of mapa.keys()) if (desde == null || k < desde) desde = k;
  return { mapa, desde, temp: ms => mapa.get(Math.floor(ms / H) * H) ?? null };
}
/** Ubicación para la temperatura de la gráfica de stock.
 *  1) Coordenadas de las variables del stock (de ahí sale hoy la temperatura horaria del modelo).
 *  2) Si no hay, latitud y longitud de la ficha de Máquinas.
 *  3) Si la máquina no está en un cliente, la planta (parámetros del stock).
 *  Sin coordenadas no se inventa un lugar. */
export function ubicacionClimaStock(m) {
  const par = parametrosStock(m);
  if (par.ubicacion) return { ciudad: par.ubicacion.ciudad, lat: par.ubicacion.lat, lon: par.ubicacion.lon, fuente: par.fuente.ubicacion };
  if (coordOk(m?.lat, 90) && coordOk(m?.lon, 180)) {
    return { ciudad: String(m.ciudad || m.sede || '').trim(), lat: Number(m.lat), lon: Number(m.lon), fuente: 'ficha' };
  }
  return null;
}
/** Hora del día en Argentina, de 0 a 24, con minutos. Sirve para ubicar un fallo en el eje de horarios. */
export function horaDelDia(ms) {
  const p = partesAR(ms);
  return p.h + p.mi / 60 + p.s / 3600;
}
/** Un punto por fallo: horario del día y temperatura de esa hora. Sin temperatura no se inventa el valor. */
export function puntosFallosHorario(eventos, temp) {
  return (eventos || []).filter(e => e && (e.nivel === 'falla' || esFallaVenta(e)) && e.ms != null).map(e => {
    const T = typeof temp === 'function' ? temp(e.ms) : null;
    return { ms: e.ms, hora: horaDelDia(e.ms), T: T != null && Number.isFinite(T) ? T : null, txt: txtEvento(e), codigo: e.codigo || '', tipo: tipoFalla(e) };
  });
}
/** Temperatura hora por hora en [desde, hasta]. Cada punto es el valor de esa hora; un hueco no se rellena. */
export function serieTempHoraria(temp, desde, hasta) {
  if (typeof temp !== 'function' || !(hasta > desde)) return [];
  const out = [];
  for (let t = Math.floor(desde / H) * H; t < hasta; t += H) {
    const ms = Math.max(t, desde);
    const T = temp(ms);
    if (T != null && Number.isFinite(T)) out.push({ ms, T });
  }
  const Tfin = temp(hasta);
  if (Tfin != null && Number.isFinite(Tfin) && (!out.length || out[out.length - 1].ms < hasta)) out.push({ ms: hasta, T: Tfin });
  return out;
}
export const esKgMaquina = v => v.kg_origen === 'maquina' && v.kg > 0;
/** Venta que saca hielo del depósito: pesada por la máquina y cobro comercial (no prueba, pago aprobado). */
export const esVentaStock = v => esKgMaquina(v) && esComercial(v);
const H = 3600000;
/** Ventana fija para aprender kg por tanda, derretimiento y duración: 30 días, o desde la instalación si es más reciente.
 *  Independiente del período que se mira en el gráfico (si no, al cambiar «Hoy» / «Este mes» cambiaban los parámetros). */
export const VENTANA_APRENDIZAJE_DIAS = 30;
export function ventanaAprendizaje(ahora = Date.now(), instalada_ms = null) {
  const desde30 = ahora - VENTANA_APRENDIZAJE_DIAS * DIA;
  return instalada_ms != null ? Math.max(desde30, instalada_ms) : desde30;
}
/** ¿La máquina sigue con valores de arranque, sin calibrar capacidad ni kilos por tanda? */
export function stockSinCalibrar(params, tabla = null) {
  const f = params?.fuente || {};
  const cap = f.capacidad_kg === 'por_defecto';
  const tandaCargada = f.kg_tanda === 'cargado';
  const tandaDatos = tabla?.tanda?.fuente === 'datos' || f.kg_tanda === 'datos';
  return { capacidad: cap, tanda: !tandaCargada && !tandaDatos, si: cap || (!tandaCargada && !tandaDatos) };
}
/** Pausa corta a mitad de tanda: si vuelve a fabricar antes de este tiempo, se conserva lo que ya había avanzado.
 *  8 min: menos de media tanda típica (15–22 min) y por debajo del hueco de 15 min que deja el stock sin dato. */
export const PAUSA_TANDA_CORTA_MS = 8 * 60000;
export const MARGEN_MIN_AVISOS = 5;
export const AUTONOMIA_MIN_VENTAS = 20;
export const AUTONOMIA_DIAS_PERFIL = 28;

/** Simula el stock del depósito. eventos y ventas: los de esa máquina (cuantos más hacia atrás, mejor).
 *  estado: { ms, lleno, vacio } leído de la máquina (opcional). Devuelve la serie de puntos dentro de [desde, min(hasta, ahora)],
 *  el stock actual, las correcciones en cada aviso (cuánto se equivocó el modelo) y el balance desde el último aviso. */
// Reglas (pedido de Cristian, 04/12/2026):
//  - Solo fabrica cuando el estado dice «Fabricando hielo» y la máquina está conectada (desenchufada no se cuenta).
//  - «Falta hielo» es 0 en el momento en que aparece. Desde ahí suma cada tanda que termina, aunque el aviso siga prendido (22/12/2026: antes
//    quedaba en 0 hasta que se apagaba, y el modelo mostraba 0 mientras la 07 vendía). Los 061 repetidos no vuelven a 0.
//    Tampoco vuelve a 0 un 061 que llega sin ninguna venta desde el anterior: el hielo que cayó sigue ahí (27/12/2026; el 25/12 la 07
//    lo repitió justo al apagarse, el modelo pasó de 13 a 0 kg y en la media hora siguiente se vendieron 24 kg).
//    Si ya tendría que haber más de FALTA_TANDAS_MAX tandas y el aviso sigue prendido, el hielo no está cayendo (la 06 estuvo 10 días
//    «fabricando» con «Falta hielo»): queda en 0 hasta que el aviso se apague.
//  - Cuando dice «Depósito de hielo lleno», está al 100 %; desde ahí, con la máquina parada, corre el derretimiento por temperatura.
// extra.estados: cambios de estado guardados por el servidor (vending_estados) · extra.cortes: tramos sin conexión de la placa.
/** Hielo máximo creíble con «Falta hielo» prendido, en tandas · sin kg por tanda: parte de la capacidad. En la 07 el aviso se apaga casi
 *  siempre al caer la segunda, pero llegó a tardar 3,4 tandas en un día normal: con 2 se borraba hielo que después se vendía (27/12/2026). */
export const FALTA_TANDAS_MAX = 4, FALTA_CAP_MAX = 0.2;
/** Las ventas hasta 5 minutos después de «Falta hielo» salen del resto que quedaba: no cuentan como venta entre un aviso y el siguiente. */
export const RESTO_FALTA_MS = 5 * 60000;
/** Ventana para unir el aviso del evento y el del estado (p. ej. «Depósito lleno» y «Depósito lleno (estado)»). */
export const DEDUP_AVISOS_MS = 5 * 60000;
/** Avisos del mismo tipo a menos de `ventanaMs` cuentan como uno: se queda el primero. «Depósito lleno» y «Depósito lleno (estado)» son el mismo tipo. */
export function deduplicarAvisos(anclas, ventanaMs = DEDUP_AVISOS_MS) {
  const out = [];
  for (const a of anclas) {
    let prev = null;
    for (let i = out.length - 1; i >= 0; i--) if (out[i].tipo === a.tipo) { prev = out[i]; break; }
    if (prev && a.ms - prev.ms <= ventanaMs) continue;
    out.push(a);
  }
  return out;
}

/** Momento de una venta para el balance: la que vacía el depósito queda anotada 0,14 s después del 061 («Falta hielo» es lo que quedó tras
 *  entregarla), así que va antes del aviso. vacios: momentos de esos avisos. */
export const VENTA_TRAS_VACIO_MS = 2000;
export function momentoVenta(ms, vacios) {
  const a = vacios.find(x => ms > x && ms - x <= VENTA_TRAS_VACIO_MS);
  return a == null ? ms : a;
}
/** Avisos de depósito (lleno = capacidad, vacío = 0), unificados si el evento y el estado llegan juntos.
 *  extra.ventas: con ellas se reconocen los «Falta hielo» repetidos sin ventas de por medio. */
export function avisosDeposito(params, eventos, ahora = Date.now(), estado = null, extra = {}) {
  const C = params.capacidad_kg;
  const anclas = eventos.filter(e => e.ms != null && e.ms <= ahora && ['051', '061'].includes(String(e.codigo ?? '').trim()))
    .map(e => ({ ms: e.ms, kg: String(e.codigo).trim() === '051' ? C : 0, tipo: String(e.codigo).trim() === '051' ? 'lleno' : 'vacio', origen: 'evento' }));
  // cambios de «falta hielo» y «lleno» del estado: el historial guardado más el estado leído ahora (vale desde estado.ms, cuando cambió)
  const hist = (extra.estados || []).filter(e => !esReconexion(e) && e.ms != null && e.ms <= ahora).map(e => ({ ms: e.ms, falta: !!e.falta_hielo, lleno: !!e.lleno }));
  if (estado && estado.ms != null && estado.ms <= ahora && (estado.lleno != null || estado.vacio != null))
    hist.push({ ms: estado.ms, falta: !!estado.vacio, lleno: !!estado.lleno, actual: true });
  hist.sort((a, b) => a.ms - b.ms);
  let previo = null;
  for (const e of hist) {
    if (e.falta && !(previo && previo.falta)) anclas.push({ ms: e.ms, kg: 0, tipo: 'vacio', origen: 'estado' });
    else if (e.lleno && !(previo && previo.lleno)) anclas.push({ ms: e.ms, kg: C, tipo: 'lleno', origen: 'estado' });
    previo = e;
  }
  // a igual instante, el evento va antes que el estado, para que al unificar quede el aviso original
  anclas.sort((a, b) => a.ms - b.ms || (a.origen === b.origen ? 0 : a.origen === 'evento' ? -1 : 1));
  // repetido: el estado ya venía diciendo «Falta hielo» cuando llegó otro 061 (la máquina lo repite al caer cada tanda mientras sigue vacía)
  const avisos = deduplicarAvisos(anclas);
  for (const a of avisos) if (a.tipo === 'vacio' && a.origen === 'evento') { let f = false; for (const e of hist) { if (e.ms >= a.ms) break; f = e.falta; } if (f) a.repetido = true; }
  // también es repetido si no hubo ventas desde el anterior (sin un «Depósito lleno» en el medio): sin vender, el depósito no se vacía
  if (extra.ventas) {
    let ultimo = null;
    for (const a of avisos) {
      if (a.tipo === 'lleno') { ultimo = null; continue; }
      if (ultimo != null && !a.repetido && !extra.ventas.some(v => esComercial(v) && v.fecha_ms > ultimo + RESTO_FALTA_MS && v.fecha_ms <= a.ms + VENTA_TRAS_VACIO_MS)) a.repetido = true;
      if (!a.repetido) ultimo = a.ms;
    }
  }
  return { avisos, hist };
}

// ---------- huecos: apagada o sin conexión más de 15 minutos ----------
// Pedido de Cristian (13/12/2026): si la máquina estuvo apagada o sin conexión más de 15 minutos, no se sabe qué pasó
// con el hielo (pudieron vaciarla, limpiarla, venderse bolsas sin registro o derretirse con la puerta abierta).
// Desde que empieza ese hueco el stock queda «sin dato» y no se intenta adivinar: vuelve con el próximo aviso
// de la máquina («Depósito lleno» o «Falta hielo»), o al volver si sigue diciendo «Falta hielo» (depósito en 0).
export const HUECO_STOCK_MS = 15 * 60000;
/** Huecos de la máquina (extra.cortes: sin conexión · extra.estados: encendida=false). Los que se tocan se unen;
 *  quedan los de más de `minMs`. [{ desde, hasta, motivo: 'sin_conexion' | 'apagada' | 'apagada_sin_conexion' }] */
const PASO_PROP_MS = 10 * 60000;
export function huecosStock(extra = {}, ahora = Date.now(), minMs = HUECO_STOCK_MS) {
  const xs = (extra.cortes || []).filter(c => c && c.desde_ms != null).map(c => ({ desde: c.desde_ms, hasta: Math.min(c.hasta_ms ?? ahora, ahora), motivo: 'sin_conexion' }));
  const es = (extra.estados || []).filter(e => e && e.ms != null && !esReconexion(e)).sort((a, b) => a.ms - b.ms);
  for (let i = 0; i < es.length; i++) {
    if (es[i].encendida !== false || (i > 0 && es[i - 1].encendida === false)) continue;
    const vuelve = es.slice(i + 1).find(e => e.encendida !== false);
    xs.push({ desde: es[i].ms, hasta: Math.min(vuelve ? vuelve.ms : ahora, ahora), motivo: 'apagada' });
  }
  xs.sort((a, b) => a.desde - b.desde);
  const unidos = [];
  for (const x of xs) {
    if (!(x.hasta > x.desde)) continue;
    const u = unidos[unidos.length - 1];
    if (u && x.desde <= u.hasta) { u.hasta = Math.max(u.hasta, x.hasta); if (u.motivo !== x.motivo) u.motivo = 'apagada_sin_conexion'; }
    else unidos.push({ ...x });
  }
  return unidos.filter(h => h.hasta - h.desde > minMs);
}
/** Cortes de conexión en los que la máquina igual siguió trabajando: si en el medio mandó eventos («Fabricando hielo»,
 *  «Depósito lleno», ventas pesadas), estaba prendida y con internet; solo no le contestaba a nuestro servidor.
 *  Esos no se cuentan como «sin conexión» para la producción y el stock (pasó con la 03 entre el 02/12 y el 11/12). */
export function cortesSinActividad(cortes, eventos = [], ventas = [], ahora = Date.now()) {
  const marcas = [...eventos.map(e => e.ms), ...ventas.filter(v => v.kg_origen === 'maquina').map(v => v.fecha_ms)].filter(ms => ms != null).sort((a, b) => a - b);
  return (cortes || []).filter(c => {
    if (!c || c.desde_ms == null) return false;
    const fin = c.hasta_ms ?? ahora;
    return !marcas.some(ms => ms > c.desde_ms && ms < fin);
  });
}
export const MOTIVO_HUECO = { sin_conexion: 'sin conexión', apagada: 'apagada', apagada_sin_conexion: 'apagada y sin conexión' };

// ---------- producción según la temperatura (tabla aprendida con todos los avisos) ----------
// Tramos de 5 °C. Cada intervalo entre dos avisos de la máquina («Depósito lleno» = capacidad, «Falta hielo» = 0)
// es un balance cerrado: hielo al final − hielo al principio + lo vendido (pesado) =
//   Σ kg/h del tramo × horas fabricando a esa temperatura − k × grados·hora (lo derretido).
// Con todos los intervalos juntos se resuelven a la vez los 8 kg/h y k (mínimos cuadrados), con:
//  - suavidad entre tramos vecinos (un tramo con pocas horas sigue a los de al lado, con la forma de la curva),
//  - un ancla débil a la curva de referencia (1,2 % menos por cada °C, desde la producción cargada a 20 °C) y al k cargado,
//  - pesos robustos: un intervalo que no cierra por algo raro (una falla, una limpieza) pesa menos.
// Así un relleno de 18 minutos pesa poco y un día entero vendiendo y fabricando pesa mucho (antes cada intervalo
// era una medición suelta de kg/h, y los cortos metían mucho ruido). No entran los intervalos que cruzan un hueco
// ni los que tienen una venta que la máquina no pesó. Se recalcula en el navegador; no se guarda.
export const PROD_T_DESDE = 0, PROD_T_HASTA = 40, PROD_T_PASO = 5;
export const PROD_REF_C = 20;
export const PROD_PENDIENTE_POR_C = -0.012;
export const PROD_FACTOR_MIN = 0.4, PROD_FACTOR_MAX = 1.6;
/** suavidad y previas en unidades de «horas²»: una previa de 1 pesa como un intervalo con 1 h fabricando.
 *  previaP = 3: con pocos llenados largos los datos casi no separan producción de derretimiento (la 03 casi siempre repone
 *  de a 18 minutos); la curva de referencia los mantiene creíbles hasta que haya más días de venta fuerte. */
export const AJUSTE_PROD = { suavidad: 4, previaP: 3, previaK: 5000, huberKg: 6, vueltas: 6, horasMedido: 1, minIntervalosK: 10, kMax: 0.3,
  derretimientoProporcional: true, derretimientoMarcha: 3, sobranteLleno: true, ignorarSinRegistro: true, minCiclos: 10, cicloMinMin: 8, cicloMaxMin: 75, previaTanda: 100, ciclosMedido: 3, corteKg: 24 };
const NB_PROD = (PROD_T_HASTA - PROD_T_DESDE) / PROD_T_PASO;
const bandaIdx = T => Math.max(0, Math.min(NB_PROD - 1, Math.floor((T - PROD_T_DESDE) / PROD_T_PASO)));

/** kg/h de la curva de referencia en T, pasando por (anclaT, anclaKgH). */
export function curvaProduccion(T, anclaT, anclaKgH) {
  const f = 1 + PROD_PENDIENTE_POR_C * (T - anclaT);
  return anclaKgH * Math.min(PROD_FACTOR_MAX, Math.max(PROD_FACTOR_MIN, f));
}
/** Una venta sin peso a menos de 5 minutos de una pesada es la misma venta registrada dos veces (cobro y máquina). */
const VENTA_DOBLE_MS = 5 * 60000;
// ---------- tandas (ciclos de producción) ----------
// La máquina fabrica por tandas: cada tanda usa siempre la misma cantidad de agua (regulada), así que hace siempre los mismos kg.
// Lo que cambia con el calor es cuánto tarda la tanda. Cuando el depósito baja un poco, arranca («Fabricando», 041) y al terminar
// la tanda avisa «Depósito lleno» (051): ese tiempo es la duración de una tanda (o de dos, si faltaba más hielo).
const COD_CICLO = new Set([...Object.keys(CODIGOS_PRODUCCION), '061']);
/** Tandas medidas: «Fabricando» seguido directo de «Depósito lleno» (sin otro aviso en el medio ni hueco), con la temperatura de ese momento.
 *  Si duró el doble (o el triple) de lo normal, fueron 2 (o 3) tandas seguidas. Cada una: { ms, min (por tanda), tandas, T } */
export function ciclosProduccion(eventos, temp, extra = {}, ahora = Date.now()) {
  if (typeof temp !== 'function') return [];
  const o = AJUSTE_PROD, huecos = huecosStock(extra, ahora);
  const evs = eventos.filter(e => COD_CICLO.has(e.codigo) && e.ms != null).sort((a, b) => a.ms - b.ms);
  const crudos = [];
  for (let i = 0; i < evs.length - 1; i++) {
    const a = evs[i], b = evs[i + 1];
    if (a.codigo !== '041' || b.codigo !== '051') continue;
    const min = (b.ms - a.ms) / 60000;
    if (min < o.cicloMinMin || min > o.cicloMaxMin) continue;
    if (huecos.some(h => h.desde < b.ms && h.hasta > a.ms)) continue;
    const T = temp(a.ms + (b.ms - a.ms) / 2);
    if (T == null || !Number.isFinite(T)) continue;
    crudos.push({ ms: a.ms, dur: min, T });
  }
  if (!crudos.length) return [];
  // duración de una tanda: la mediana de las más cortas (la mayoría de las reposiciones son de una sola tanda)
  const ord = crudos.map(c => c.dur).sort((x, y) => x - y);
  const base = ord[Math.floor(ord.length / 2)] <= 1.5 * ord[0] ? ord[Math.floor(ord.length / 2)] : ord[Math.floor(ord.length / 4)];
  return crudos.map(c => { const n = Math.max(1, Math.round(c.dur / base)); return { ms: c.ms, min: c.dur / n, tandas: n, T: c.T, dur: c.dur }; })
    .filter(c => c.tandas <= 3 && c.min > 0.6 * base && c.min < 1.6 * base);
}
/** Recta de la duración de la tanda según la temperatura (minutos = a + b·(T − 20)), robusta a los ciclos raros.
 *  null si no hay suficientes tandas medidas. minutos(T) se queda dentro de lo razonable (entre la mitad y el doble de a). */
export function curvaCiclos(ciclos) {
  if (!ciclos || ciclos.length < AJUSTE_PROD.minCiclos) return null;
  let usa = ciclos.slice(), a = 0, b = 0;
  for (let vuelta = 0; vuelta < 3; vuelta++) {
    const n = usa.length, mx = usa.reduce((t, c) => t + c.T, 0) / n, my = usa.reduce((t, c) => t + c.min, 0) / n;
    const sxx = usa.reduce((t, c) => t + (c.T - mx) ** 2, 0);
    b = sxx > 1e-9 ? usa.reduce((t, c) => t + (c.T - mx) * (c.min - my), 0) / sxx : 0;
    b = Math.max(0, Math.min(1.5, b));                         // con más calor la tanda no tarda menos
    a = my + b * (PROD_REF_C - mx);
    const res = ciclos.map(c => Math.abs(c.min - (a + b * (c.T - PROD_REF_C)))).sort((x, y) => x - y);
    const lim = Math.max(1, 3 * res[Math.floor(res.length / 2)]);
    const nuevos = ciclos.filter(c => Math.abs(c.min - (a + b * (c.T - PROD_REF_C))) <= lim);
    if (nuevos.length < AJUSTE_PROD.minCiclos || nuevos.length === usa.length) break;
    usa = nuevos;
  }
  if (!(a > 0)) return null;
  const minutos = T => Math.min(2 * a, Math.max(0.5 * a, a + b * (Math.min(45, Math.max(-5, T)) - PROD_REF_C)));
  return { a, b, n: ciclos.length, usados: usa.length, minutos };
}

/** Intervalos entre avisos consecutivos que sirven para aprender: sin hueco, sin ventas sin pesar y con temperatura en todas sus horas.
 *  Cada uno: { desde, hasta, de, a, x: [horas fabricando por tramo…, grados·hora], tb: [°C·h por tramo], y: Δhielo + vendido, vendido, marcha } */
export function intervalosProduccion(params, eventos, ventas, ahora = Date.now(), temp = null, extra = {}) {
  if (typeof temp !== 'function') return [];
  const { avisos, hist } = avisosDeposito(params, eventos, ahora, extra.estado || null, { ...extra, ventas });
  if (avisos.length < 2) return [];
  const anclas = avisos.filter(a => !a.repetido);
  const vacios = anclas.filter(a => a.tipo === 'vacio').map(a => a.ms);
  const huecos = huecosStock(extra, ahora);
  const tramos = produccion(eventos, avisos[0].ms, ahora + 1, ahora + 1, extra).tramos;
  const vs = ventas.filter(v => v.fecha_ms != null && esComercial(v));
  const pesadas = vs.filter(v => v.kg_origen === 'maquina').map(v => v.fecha_ms);
  const ignorarSinRegistro = extra.ignorarSinRegistro ?? AJUSTE_PROD.ignorarSinRegistro;
  const out = [];
  let jT = 0, jH = 0;
  for (let i = 0; i < anclas.length - 1; i++) {
    const a = anclas[i], b = anclas[i + 1];
    if (!(b.ms > a.ms)) continue;
    if (huecos.some(h => h.desde < b.ms && h.hasta > a.ms)) continue;
    let vendido = 0, sinPeso = false;
    for (const v of vs) {
      const msV = momentoVenta(v.fecha_ms, vacios);
      if (msV <= a.ms || msV > b.ms) continue;
      if (v.kg_origen === 'maquina') vendido += v.kg > 0 ? v.kg : 0;
      // cobrado y la máquina no lo registró: no salió hielo (13/12, Cristian), no toca el stock ni corta el intervalo
      else if (!ignorarSinRegistro && !pesadas.some(ms => Math.abs(ms - v.fecha_ms) <= VENTA_DOBLE_MS)) { sinPeso = true; break; }
    }
    if (sinPeso) continue;
    // puntos donde cambia algo: tramo de marcha/parada, falta hielo, cambio de hora (temperatura)
    const cortes = new Set([a.ms, b.ms]);
    for (const t of tramos) if (t.desde > a.ms && t.desde < b.ms) cortes.add(t.desde);
    for (const e of hist) if (e.ms > a.ms && e.ms < b.ms) cortes.add(e.ms);
    for (let x = Math.floor(a.ms / H) * H + H; x < b.ms; x += H) cortes.add(x);
    const ps = [...cortes].sort((p, q) => p - q);
    const x = new Array(NB_PROD + 1).fill(0), tb = new Array(NB_PROD).fill(0);
    let marcha = 0, sinT = false, tandas = 0, corrida = 0, pausaDesde = null;
    const pasos = [];                                             // [ms, horas, °C × factor de marcha] de cada pedazo que derrite (para el derretimiento según los kg)      // corrida: tandas de la marcha en curso (fracción)
    const minutos = typeof extra.minutosCiclo === 'function' ? extra.minutosCiclo : null;
    const pausaCorta = extra.pausaTandaCortaMs ?? PAUSA_TANDA_CORTA_MS;
    for (let j = 0; j < ps.length - 1; j++) {
      const t = ps[j], dt = (ps[j + 1] - t) / H;
      while (jT + 1 < tramos.length && tramos[jT].hasta <= t) jT++;
      while (jT > 0 && tramos[jT].desde > t) jT--;
      while (jH < hist.length && hist[jH].ms <= t) jH++;
      while (jH > 0 && hist[jH - 1].ms > t) jH--;
      // con «Falta hielo» prendido se cuentan hasta FALTA_TANDAS_MAX tandas, igual que en el stock (sin tandas medidas, ninguna)
      if (jH > 0 && hist[jH - 1].falta && (!minutos || tandas + corrida >= FALTA_TANDAS_MAX)) continue;
      const T = temp(t);
      if (T == null || !Number.isFinite(T)) { sinT = true; break; }
      const tr = tramos[jT], fabrica = !!tr && tr.desde <= t && t < tr.hasta && tr.estado === 'marcha';
      if (fabrica) {
        if (pausaDesde != null && t - pausaDesde > pausaCorta && corrida) { tandas += corrida; corrida = 0; }
        pausaDesde = null;
        const k = bandaIdx(T); x[k] += dt; tb[k] += T * dt; marcha += dt; if (minutos) corrida += dt * 60 / minutos(T);
      } else if (corrida) {
        if (pausaDesde == null) pausaDesde = t;
        if (t - pausaDesde > pausaCorta) { tandas += corrida; corrida = 0; pausaDesde = null; }
      }
      const calor = Math.max(0, T) * factorDerretimiento(fabrica);         // los grados·hora fabricando pesan más: k queda como el de la máquina parada
      x[NB_PROD] -= calor * dt; pasos.push(t, dt, calor);
    }
    if (sinT) continue;
    // la marcha que termina con «Depósito lleno» son tandas enteras: el aviso llega justo al caer la última
    if (corrida) tandas += b.tipo === 'lleno' ? Math.max(1, Math.round(corrida)) : corrida;
    out.push({ desde: a.ms, hasta: b.ms, de: a.tipo, a: b.tipo, x, tb, y: b.kg - a.kg + vendido, vendido, marcha, tandas, pasos });
  }
  return out;
}
function resolverLineal(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) return null;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
/** Tabla de producción por tramo de 5 °C y derretimiento por grado (k), aprendidos juntos con los intervalos entre avisos.
 *  Sin temperatura (o sin intervalos) devuelve la curva de referencia y el k cargado.
 *  k: el que hay que usar · kFuente: 'datos' (con al menos AJUSTE_PROD.minIntervalosK intervalos) o 'cargado'. */
export function tablaProduccion(params, eventos, ventas, ahora = Date.now(), temp = null, extra = {}) {
  // con suficientes tandas medidas: kg por tanda (fijo) ÷ duración de la tanda a cada temperatura
  const ciclos = ciclosProduccion(eventos, temp, extra, ahora), curva = curvaCiclos(ciclos);
  if (curva) { const t = tablaPorTandas(params, eventos, ventas, ahora, temp, extra, ciclos, curva); if (t) return t; }
  return { ...tablaPorTramos(params, eventos, ventas, ahora, temp, extra), tanda: null, ciclos: ciclos.length, listaCiclos: ciclos };
}
/** Producción por tandas: se aprenden solo dos números, los kg de cada tanda y el derretimiento por grado. La duración de la tanda a
 *  cada temperatura sale de los ciclos medidos (recta). Los kg/h de cada tramo = kg por tanda × 60 ÷ minutos de la tanda. */
function tablaPorTandas(params, eventos, ventas, ahora, temp, extra, ciclos, curva) {
  const o = AJUSTE_PROD, nb = NB_PROD;
  const cargado = Number.isFinite(params.produccion_kg_h) ? params.produccion_kg_h : (Number(params.produccion_kg_dia) || 0) / 24;
  const kCargado = params.derretimiento_kg_h_c ?? null;
  const kPrevia = kCargado ?? (params.derretimiento_kg_h > 0 ? params.derretimiento_kg_h / PROD_REF_C : 0);
  const filas = intervalosProduccion(params, eventos, ventas, ahora, temp, { ...extra, minutosCiclo: curva.minutos });
  // kilos por tanda cargados (pesados o copiados de otra máquina igual): quedan fijos y los datos solo calculan el derretimiento
  // cargado a mano: queda fijo. El 6,1 kg de arranque solo sirve de previa; con datos se aprende el de esta máquina.
  const fijo = params.fuente?.kg_tanda === 'cargado' && params.kg_tanda > 0 ? params.kg_tanda
    : (!params.fuente && params.kg_tanda > 0 ? params.kg_tanda : null);
  const mLibre = cargado * curva.a / 60;                           // previa de «lo que dicen los datos», sin pisar con lo cargado
  const mUso = fijo ?? (params.kg_tanda > 0 ? params.kg_tanda : mLibre);
  let libre = ajustarTandas(filas, mLibre, kPrevia, o.previaTanda);   // lo que dicen los datos solos
  let { sol, w } = fijo ? ajustarTandas(filas, fijo, kPrevia, 1e9) : ajustarTandas(filas, mUso, kPrevia, o.previaTanda);
  // derretimiento según los kg que hay: el «grados·hora» de cada intervalo se pesa con el hielo de cada momento (hielo ÷ capacidad),
  // y ese hielo sale de simular el stock con lo aprendido. Dos vueltas alcanzan.
  if (o.derretimientoProporcional && filas.length && params.capacidad_kg > 0) {
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      if (!(sol[0] > 0)) break;
      const pSim = { ...params, derretimiento_kg_h_c: Math.max(0, sol[1]), ubicacion: params.ubicacion || { ciudad: '', lat: 0, lon: 0 } };
      const st = stockHielo(pSim, eventos, ventas, -Infinity, ahora, ahora, extra.estado || null, temp,
        { ...extra, tablaProduccion: { tanda: { kg: sol[0], minutos: curva.minutos } } });
      if (st.sinAncla) break;
      pesarConStock(filas, st.serieCompleta, params.capacidad_kg);
      libre = ajustarTandas(filas, mLibre, kPrevia, o.previaTanda);
      ({ sol, w } = fijo ? ajustarTandas(filas, fijo, kPrevia, 1e9) : ajustarTandas(filas, mUso, kPrevia, o.previaTanda));
    }
  }
  const mPrevia = mUso;
  const m = sol[0];
  if (!(m > 0)) return null;
  const pred = (f, s2) => s2[0] * f.tandas + s2[1] * f.x[nb];
  const horas = new Array(nb).fill(0), tSum = new Array(nb).fill(0), nCic = new Array(nb).fill(0), minCic = Array.from({ length: nb }, () => []);
  filas.forEach((f, q) => { for (let i = 0; i < nb; i++) { horas[i] += w[q] * f.x[i]; tSum[i] += w[q] * f.tb[i]; } });
  for (const c of ciclos) { const i = bandaIdx(c.T); nCic[i]++; minCic[i].push(c.min); }
  const bandas = [];
  for (let d = PROD_T_DESDE, i = 0; d < PROD_T_HASTA; d += PROD_T_PASO, i++) {
    const centro = d + PROD_T_PASO / 2, min = curva.minutos(centro);
    const med = minCic[i].sort((x, y) => x - y)[Math.floor(minCic[i].length / 2)];
    const origen = nCic[i] >= o.ciclosMedido || horas[i] >= o.horasMedido ? 'medido' : 'estimado';
    bandas.push({ desde: d, hasta: d + PROD_T_PASO, centro, kgH: m * 60 / min, minutos: min, ciclos: nCic[i], minutosMedidos: med ?? null,
      horas: horas[i], tMedia: horas[i] > 0 ? tSum[i] / horas[i] : null, origen, detalle: origen === 'medido' ? 'medido' : 'sin datos · sigue la recta de las tandas' });
  }
  const kDatos = filas.length ? Math.min(o.kMax, Math.max(0, sol[1])) : null;
  const kFuente = kDatos != null && filas.length >= o.minIntervalosK ? 'datos' : 'cargado';
  const errores = filas.map(f => pred(f, sol) - f.y), buenos = errores.filter((e, q) => w[q] >= 0.999);
  return { bandas, paso: PROD_T_PASO, refC: PROD_REF_C, pendiente: null, cargadoKgH: cargado,
    intervalos: filas.length, raros: w.filter(x => x < 0.5).length, horasMarcha: horas.reduce((t, v) => t + v, 0),
    errorMedio: buenos.length ? buenos.reduce((t, e) => t + Math.abs(e), 0) / buenos.length : null,
    k: kFuente === 'datos' ? kDatos : kCargado, kDatos, kCargado, kFuente, conTemp: true,
    tanda: { kg: m, fuente: fijo ? 'cargado' : 'datos', kgDatos: libre.sol[0] > 0 ? libre.sol[0] : null, minutos20: curva.a, porGrado: curva.b, minutos: curva.minutos, kgPrevia: mPrevia },
    ciclos: ciclos.length, listaCiclos: ciclos };
}
/** Rehace la columna de grados·hora de cada intervalo pesando cada pedazo con el hielo de ese momento ÷ capacidad. */
function pesarConStock(filas, serie, cap) {
  let j = 0;
  const kgEn = ms => {                                            // como stockEn, pero avanzando (los pedazos van en orden)
    if (!serie.length || ms < serie[0].ms) return null;
    if (serie[j] && serie[j].ms > ms) j = 0;
    while (j + 1 < serie.length && serie[j + 1].ms <= ms) j++;
    const a = serie[j], b = serie[j + 1];
    if (a.kg == null) return null;
    if (!b || b.ms === a.ms || b.kg == null) return a.kg;
    return a.kg + (b.kg - a.kg) * (ms - a.ms) / (b.ms - a.ms);
  };
  for (const f of [...filas].sort((p, q) => p.desde - q.desde)) {
    let D = 0;
    for (let i = 0; i < f.pasos.length; i += 3) {
      const t = f.pasos[i], dt = f.pasos[i + 1], T = f.pasos[i + 2], kg = kgEn(t + dt * H / 2);
      D += T * dt * (kg == null ? 1 : Math.min(1, Math.max(0, kg / cap)));
    }
    f.x[NB_PROD] = -D;
  }
}
/** kg por tanda (m) y derretimiento por grado (k) con mínimos cuadrados robustos, partiendo de lo cargado.
 *  previaM: cuánto se respeta mPrevia (1e9 = fijo). */
function ajustarTandas(filas, mPrevia, kPrevia, previaM) {
  const o = AJUSTE_PROD, nb = NB_PROD;
  let sol = [mPrevia, kPrevia];
  const pred = (f, s2) => s2[0] * f.tandas + s2[1] * f.x[nb];
  // los pesos arrancan desde lo cargado: una falla larga «fabricando» sin hielo (30/11) no puede arrastrar todo a cero
  // (la mayoría de los intervalos son reposiciones sin ventas, y kg = 0 y k = 0 las «explicaría» a todas)
  // un intervalo que no cierra por más de 4 veces el margen (24 kg) no cuenta: es una falla, una limpieza o un dato roto
  const peso = f => { const e = Math.abs(pred(f, sol) - f.y); return e <= o.huberKg ? 1 : e <= o.corteKg ? o.huberKg / e : 0; };
  let w = filas.map(peso);
  for (let it = 0; filas.length && it < o.vueltas; it++) {
    const A = [[previaM, 0], [0, o.previaK]], b = [previaM * mPrevia, o.previaK * kPrevia];
    filas.forEach((f, q) => {
      const x = [f.tandas, f.x[nb]];
      for (let i = 0; i < 2; i++) { b[i] += w[q] * x[i] * f.y; for (let j = 0; j < 2; j++) A[i][j] += w[q] * x[i] * x[j]; }
    });
    const s2 = resolverLineal(A, b);
    if (!s2) break;
    sol = s2;
    w = filas.map(peso);
  }
  return { sol, w };
}
function tablaPorTramos(params, eventos, ventas, ahora, temp, extra) {
  const o = AJUSTE_PROD, nb = NB_PROD, n = nb + 1;
  const cargado = Number.isFinite(params.produccion_kg_h) ? params.produccion_kg_h : (Number(params.produccion_kg_dia) || 0) / 24;
  const kCargado = params.derretimiento_kg_h_c ?? null;
  const kPrevia = kCargado ?? (params.derretimiento_kg_h > 0 ? params.derretimiento_kg_h / PROD_REF_C : 0);
  const bandas = [];
  for (let d = PROD_T_DESDE; d < PROD_T_HASTA; d += PROD_T_PASO) bandas.push({ desde: d, hasta: d + PROD_T_PASO, centro: d + PROD_T_PASO / 2 });
  const previa = bandas.map(b => curvaProduccion(b.centro, PROD_REF_C, cargado));
  const filas = intervalosProduccion(params, eventos, ventas, ahora, temp, extra);
  let w = filas.map(() => 1), sol = [...previa, kPrevia];
  const pred = (f, s) => f.x.reduce((t, v, i) => t + v * s[i], 0);
  for (let it = 0; filas.length && it < o.vueltas; it++) {
    const A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
    filas.forEach((f, q) => { for (let i = 0; i < n; i++) { if (!f.x[i]) continue; b[i] += w[q] * f.x[i] * f.y; for (let j = 0; j < n; j++) A[i][j] += w[q] * f.x[i] * f.x[j]; } });
    // suavidad sobre la diferencia con la curva: un tramo vecino sin datos sigue la forma de la curva, corrida como el medido
    for (let i = 0; i < nb - 1; i++) {
      const c = previa[i] - previa[i + 1], l = o.suavidad;
      A[i][i] += l; A[i + 1][i + 1] += l; A[i][i + 1] -= l; A[i + 1][i] -= l; b[i] += l * c; b[i + 1] -= l * c;
    }
    for (let i = 0; i < nb; i++) { A[i][i] += o.previaP; b[i] += o.previaP * previa[i]; }
    A[nb][nb] += o.previaK; b[nb] += o.previaK * kPrevia;
    const s = resolverLineal(A, b);
    if (!s) break;
    sol = s;
    w = filas.map(f => { const e = Math.abs(pred(f, sol) - f.y); return e <= o.huberKg ? 1 : o.huberKg / e; });
  }
  const horas = new Array(nb).fill(0), tSum = new Array(nb).fill(0);
  filas.forEach((f, q) => { for (let i = 0; i < nb; i++) { horas[i] += w[q] * f.x[i]; tSum[i] += w[q] * f.tb[i]; } });
  bandas.forEach((bd, i) => {
    bd.kgH = Math.max(0, sol[i]);
    if (!(bd.kgH > 0)) bd.kgH = Math.max(0, previa[i]);
    bd.horas = horas[i];
    bd.tMedia = horas[i] > 0 ? tSum[i] / horas[i] : null;
    bd.origen = horas[i] >= o.horasMedido ? 'medido' : 'estimado';
    bd.detalle = bd.origen === 'medido' ? 'medido' : 'sin datos · estimado';
  });
  const kDatos = filas.length ? Math.min(o.kMax, Math.max(0, sol[nb])) : null;
  const kFuente = kDatos != null && filas.length >= o.minIntervalosK ? 'datos' : 'cargado';
  const errores = filas.map(f => pred(f, sol) - f.y);
  const buenos = errores.filter((e, q) => w[q] >= 0.999);
  return { bandas, paso: PROD_T_PASO, refC: PROD_REF_C, pendiente: PROD_PENDIENTE_POR_C, cargadoKgH: cargado,
    intervalos: filas.length, raros: w.filter(x => x < 0.5).length, horasMarcha: horas.reduce((s, v) => s + v, 0),
    errorMedio: buenos.length ? buenos.reduce((s, e) => s + Math.abs(e), 0) / buenos.length : null,
    k: kFuente === 'datos' ? kDatos : kCargado, kDatos, kCargado, kFuente, conTemp: typeof temp === 'function' };
}
/** Las variables de la máquina con el derretimiento por grado que salió de los datos (si alcanzan). */
export function parametrosConTabla(params, tabla) {
  let p = params;
  if (tabla && tabla.kFuente === 'datos' && tabla.k != null) p = { ...p, derretimiento_kg_h_c: tabla.k, fuente: { ...p.fuente, derretimiento_kg_h_c: 'datos' } };
  if (tabla?.tanda?.fuente === 'datos') p = { ...p, kg_tanda: tabla.tanda.kg, fuente: { ...p.fuente, kg_tanda: 'datos' } };
  return p;
}
/** Tramo de la tabla donde cae T (°C). Por debajo del primero y por encima del último se usa el extremo. */
export function bandaProduccion(tabla, T) {
  const bs = tabla?.bandas;
  if (!bs?.length || T == null || !Number.isFinite(T)) return null;
  if (T < bs[0].desde) return bs[0];
  if (T >= bs[bs.length - 1].hasta) return bs[bs.length - 1];
  return bs.find(b => T >= b.desde && T < b.hasta) || null;
}
/** kg/h a fabricar en ese instante. Sin tabla o sin temperatura de esa hora: la producción cargada. */
export function produccionEn(tabla, temp, ms, params) {
  const base = params.produccion_kg_h;
  if (!tabla || typeof temp !== 'function') return base;
  const T = temp(ms);
  if (tabla.tanda && T != null && Number.isFinite(T)) return tabla.tanda.kg * 60 / tabla.tanda.minutos(T);
  const b = bandaProduccion(tabla, T);
  return b && b.kgH > 0 ? b.kgH : base;
}

export function stockHielo(params, eventos, ventas, desde, hasta, ahora = Date.now(), estado = null, temp = null, extra = {}) {
  const C = params.capacidad_kg, conTemp = usaTemperatura(params, temp);
  const tabla = extra.tablaProduccion || null;
  const cortaHora = conTemp || (!!tabla && typeof temp === 'function');
  const { avisos, hist } = avisosDeposito(params, eventos, ahora, estado, { ...extra, ventas });
  const fin = Math.min(hasta, ahora);
  const vacio = { params, sinAncla: true, serie: [], correcciones: [], actual: null, ancla: null, balance: null, sinDato: [] };
  if (!avisos.length) return vacio;
  const previas = avisos.filter(a => a.ms <= desde);
  const ini = previas.length ? previas[previas.length - 1] : avisos[0];
  const prod = produccion(eventos, ini.ms, ahora + 1, ahora + 1, { estados: extra.estados, cortes: extra.cortes });
  const huecos = huecosStock(extra, ahora).filter(h => h.hasta > ini.ms && h.desde < ahora);
  // puntos donde cambia algo, en orden: cambio de marcha/parada, venta, aviso, falta hielo, hueco
  const pts = [];
  for (const t of prod.tramos) pts.push({ ms: t.desde, tipo: 'tramo', estado: t.estado });
  const vacios = avisos.filter(a => a.tipo === 'vacio').map(a => a.ms);
  for (const v of ventas) {
    if (!esVentaStock(v) || v.fecha_ms > ahora) continue;
    const ms = momentoVenta(v.fecha_ms, vacios);
    if (ms > ini.ms) pts.push({ ms, tipo: 'venta', kg: v.kg });
  }
  for (const a of avisos) if (a.ms > ini.ms) pts.push({ ...a, tipo: 'ancla', ancla: a.tipo });
  for (const e of hist) if (e.ms > ini.ms) pts.push({ ms: e.ms, tipo: 'falta', on: e.falta });
  for (const hu of huecos) { pts.push({ ms: Math.max(hu.desde, ini.ms), tipo: 'hueco', hu }); pts.push({ ms: hu.hasta, tipo: 'hueco_fin', hu }); }
  if (cortaHora) for (let x = Math.floor(ini.ms / H) * H + H; x < ahora; x += H) pts.push({ ms: x, tipo: 'hora' });   // temperatura y producción cambian cada hora
  pts.push({ ms: ahora, tipo: 'fin' });
  // a igual instante: el tramo y la falta de hielo primero, después el fin de un hueco, los avisos y por último el comienzo de un hueco
  const orden = { tramo: 0, falta: 1, hueco_fin: 2, venta: 2.5, hueco: 4 };
  pts.sort((a, b) => a.ms - b.ms || (orden[a.tipo] ?? 3) - (orden[b.tipo] ?? 3));
  // s = stock mostrado (entre 0 y la capacidad) · libre = el mismo balance sin topes: con él se mide el error en cada aviso
  // (si no, al tocar el tope el modelo parecería acertar siempre)
  // sabe = false desde que empieza un hueco hasta el próximo aviso: ahí no hay stock (ni se mide el error).
  let t = ini.ms, s = ini.kg, libre = ini.kg, est = 'sin_dato', ancla = ini, sabe = true, enHueco = false, hueco = null, incierto = false;
  let kgAntesHueco = null, pausaDesde = null, progPausa = 0;
  const pausaCorta = extra.pausaTandaCortaMs ?? PAUSA_TANDA_CORTA_MS;
  let falta = (() => { let f = false; for (const e of hist) { if (e.ms > ini.ms) break; f = e.falta; } return f; })();
  const balNuevo = () => ({ producido: 0, derretido: 0, vendido: 0, horasMarcha: 0, ventas: 0 });
  let bal = balNuevo();
  const serie = [{ ms: t, kg: s }], correcciones = [], sinDato = [];
  const pushKg = (ms, kg) => serie.push(incierto ? { ms, kg, incierto: true } : { ms, kg });
  const prop = extra.derretimientoProporcional ?? AJUSTE_PROD.derretimientoProporcional;
  const sobranteLleno = extra.sobranteLleno ?? AJUSTE_PROD.sobranteLleno;
  // con tandas: el hielo cae al terminar cada tanda (escalón de kg por tanda), no de a poco
  const tanda = tabla && tabla.tanda && typeof temp === 'function' ? tabla.tanda : null;
  const topeFalta = Math.min(C, tanda ? FALTA_TANDAS_MAX * tanda.kg : params.kg_tanda > 0 ? FALTA_TANDAS_MAX * params.kg_tanda : FALTA_CAP_MAX * C);
  let trabada = false;                                             // «Falta hielo» que no se apaga aunque ya tendría que haber hielo
  const revisarFalta = () => { if (falta && (trabada || s > topeFalta + 1e-6)) { trabada = true; s = libre = 0; } };
  let prog = 0;                                                    // parte de la tanda en curso ya hecha (0 a 1)
  const retomar = (ms, kg, a) => { sabe = true; incierto = false; s = libre = kg; ancla = a; bal = balNuevo(); serie.push({ ms, kg }); const u = sinDato[sinDato.length - 1]; if (u && u.hasta == null) u.hasta = ms; };
  const haySinRegistro = (a, b) => ventas.some(v => v.fecha_ms != null && v.fecha_ms >= a && v.fecha_ms < b && esComercial(v) && !esKgMaquina(v));
  const ventasMaqEntre = (a, b) => ventas.filter(v => esVentaStock(v) && v.fecha_ms > a && v.fecha_ms <= b).reduce((acc, v) => acc + v.kg, 0);
  const avanzar = hasta2 => {
    if (hasta2 <= t) return;
    if (!sabe) { t = hasta2; return; }
    // «Depósito lleno» es el 100 % en el momento del aviso (ancla); después, parada, corre el derretimiento por temperatura.
    const M = derretimientoEn(params, temp, t, est === 'marcha');  // constante en el tramo: los tramos no cruzan el cambio de hora
    // derretimiento según el hielo que hay (13/12): M es con el depósito lleno; con la mitad se derrite la mitad y vacío, nada
    // (en un tramo sin fabricar baja de a poco: s × (1 − e^(−M/C·dt)))
    const fundido = dt => prop && C > 0 ? s * (1 - Math.exp(-M / C * dt)) : M * dt;
    const Tt = tanda && est === 'marcha' ? temp(t) : null;
    if (Tt != null && Number.isFinite(Tt)) {
      const dur = tanda.minutos(Tt) * 60000;
      while (t < hasta2) {
        const tope = Math.min(hasta2, t + (1 - prog) * dur), dt = (tope - t) / H, d = fundido(dt);
        bal.derretido += Math.min(d, s); bal.horasMarcha += dt;
        libre = Math.max(Math.min(libre, 0), libre - d);
        s = Math.max(0, s - d); prog += (tope - t) / dur; t = tope; pushKg(t, s);
        if (prog >= 1 - 1e-9) { prog = 0; libre += tanda.kg; bal.producido += tanda.kg; s = Math.min(C, s + tanda.kg); revisarFalta(); pushKg(t, s); }
      }
      return;
    }
    if (prop && C > 0 && hasta2 - t > PASO_PROP_MS) {            // proporcional: de a 10 minutos, con el hielo de cada momento
      for (let x = t + PASO_PROP_MS; x < hasta2; x += PASO_PROP_MS) avanzar(x);
      avanzar(hasta2); return;
    }
    const P = produccionEn(tabla, temp, t, params);
    const Me = prop && C > 0 ? M * Math.min(1, Math.max(0, s / C)) : M;
    const r = (est === 'marcha' ? P : 0) - Me, dt = (hasta2 - t) / H;
    const prodKg = est === 'marcha' ? P * dt : 0;
    bal.producido += prodKg; bal.derretido += Me * dt; if (est === 'marcha') bal.horasMarcha += dt;
    // sin hielo no hay nada que derretir: el derretimiento no lo lleva por debajo de 0 (las ventas sí, y eso es un error del modelo)
    libre = r >= 0 ? libre + r * dt : Math.max(Math.min(libre, 0), libre + r * dt);
    let nuevo = s + r * dt;
    if (nuevo > C && r > 0) { pushKg(t + (C - s) / r * H, C); nuevo = C; }       // el modelo llega a lleno antes que la máquina
    else if (nuevo < 0 && r < 0) { pushKg(t + (s / -r) * H, 0); nuevo = 0; }
    s = Math.min(C, Math.max(0, nuevo)); revisarFalta(); t = hasta2; pushKg(t, s);
  };
  for (const p of pts) {
    avanzar(p.ms);
    if (p.tipo === 'tramo') {
      if (p.estado === 'marcha' && est !== 'marcha') {
        // falla o parada breve: se retoma la tanda donde quedó. Si la pausa fue larga, arranca de cero.
        if (pausaDesde != null && p.ms - pausaDesde <= pausaCorta) prog = progPausa;
        else prog = 0;
        pausaDesde = null;
      } else if (est === 'marcha' && p.estado !== 'marcha') {
        pausaDesde = p.ms; progPausa = prog;
      }
      est = p.estado;
    }
    else if (p.tipo === 'hueco') {
      if (sabe) { pushKg(p.ms, s); serie.push({ ms: p.ms, kg: null }); sinDato.push({ desde: p.ms, hasta: null, motivo: p.hu.motivo }); kgAntesHueco = s; }
      sabe = false; enHueco = true; hueco = p.hu; prog = 0; pausaDesde = null;
    } else if (p.tipo === 'hueco_fin') {
      enHueco = false;
      // vuelve diciendo «Falta hielo»: el depósito está en 0, eso sí se sabe
      if (!sabe && falta) retomar(p.ms, 0, { ms: p.ms, kg: 0, tipo: 'vacio', origen: 'estado' });
      // sin ventas que la máquina no pesó: se puede estimar, marcado como incierto, hasta el próximo aviso real
      // si el hueco llega hasta ahora, la máquina sigue cortada: se deja sin dato
      else if (!sabe && p.ms < ahora && kgAntesHueco != null && hueco && !haySinRegistro(hueco.desde, p.ms)) {
        const dtH = (p.ms - hueco.desde) / H, M = derretimientoEn(params, temp, hueco.desde);
        let kg = kgAntesHueco;
        if (prop && C > 0) kg = kg * Math.exp(-M / C * dtH);
        else kg = Math.max(0, kg - M * dtH);
        kg = Math.max(0, kg - ventasMaqEntre(hueco.desde, p.ms));
        sabe = true; incierto = true; s = libre = Math.min(C, kg); bal = balNuevo();
        pushKg(p.ms, s);
        const u = sinDato[sinDato.length - 1]; if (u && u.hasta == null) u.hasta = p.ms;
      }
    } else if (p.tipo === 'falta') { falta = p.on; if (!falta) trabada = false; }     // el 0 lo pone el aviso (ancla), que llega junto
    else if (p.tipo === 'venta') { if (!sabe) continue; s = Math.max(0, s - p.kg); libre -= p.kg; bal.vendido += p.kg; bal.ventas++; pushKg(p.ms, s); }
    else if (p.tipo === 'ancla') {
      if (sabe && !incierto && p.repetido) continue;           // sigue siendo la misma falta de hielo
      if (enHueco) continue;                      // un aviso en medio del hueco no alcanza: sigue sin saberse
      const a = { ms: p.ms, kg: p.kg, tipo: p.ancla, origen: p.origen };
      if (!sabe) { retomar(p.ms, p.kg, a); continue; }
      const veniaIncierto = incierto;
      incierto = false;
      // «Depósito lleno» llega al caer la tanda: si el modelo la tenía casi terminada, la cuenta antes de comparar
      if (tanda && p.ancla === 'lleno' && prog >= 0.3) { libre += tanda.kg; bal.producido += tanda.kg; s = Math.min(C, s + tanda.kg); prog = 0; }
      // con el sobrante, «lleno» es cualquier cosa entre lleno y lleno + una tanda: el error es lo que queda afuera de eso
      const errLleno = tanda && p.ancla === 'lleno' && sobranteLleno && libre > p.kg ? Math.max(0, libre - p.kg - tanda.kg) : libre - p.kg;
      if (!veniaIncierto && !(p.origen === 'estado' && Math.abs(libre - p.kg) < 1e-9)) correcciones.push({ ms: p.ms, tipo: p.ancla, origen: p.origen, modelado: libre, mostrado: Math.min(C, s), real: p.kg, error: errLleno, horas: (p.ms - ancla.ms) / H });
      // sobrante del lleno: el sensor corta al pasar el nivel de lleno, pero la última tanda cae entera, así que el depósito
      // queda entre lleno y lleno + una tanda. Si el modelo venía por encima de lleno (sin tope), se le cree hasta una tanda.
      const sobra = tanda && p.ancla === 'lleno' && sobranteLleno ? Math.min(tanda.kg, Math.max(0, libre - p.kg)) : 0;
      s = p.kg + sobra; libre = s; ancla = a; bal = balNuevo(); serie.push({ ms: p.ms, kg: Math.min(C, s) });
      if (p.ancla === 'lleno') prog = 0;                          // «Depósito lleno» llega al terminar la tanda
    }
  }
  for (const u of sinDato) if (u.hasta == null) u.hasta = ahora;
  for (const p of serie) if (p.kg > C) p.kg = C;                  // el sobrante del lleno no se muestra: arriba de lleno es «lleno»
  // margen: percentil 80 de los errores reales; si hay pocos avisos, la fórmula de siempre (crece con lo fabricado y lo derretido)
  const margenFallback = Math.min(C / 2, 0.15 * bal.producido + 0.3 * bal.derretido);
  const margen = margenDesdeErrores(correcciones, (ahora - ancla.ms) / H, margenFallback, C);
  const enPeriodo = serie.filter(p => p.ms >= desde && p.ms <= fin);
  const inicio = stockEn(serie, desde);
  if (inicio != null && desde >= serie[0].ms) {
    const p0 = [...serie].reverse().find(p => p.ms <= desde && p.kg != null);
    enPeriodo.unshift(p0?.incierto ? { ms: desde, kg: inicio, incierto: true } : { ms: desde, kg: inicio });
  }
  const alFin = fin < ahora ? stockEn(serie, fin) : null;
  if (alFin != null && enPeriodo.length) enPeriodo.push({ ms: fin, kg: alFin });
  const base = { ms: ahora, estado: est, falta, derretimiento_kg_h: derretimientoEn(params, temp, ahora, est === 'marcha') };
  return { params, sinAncla: false, serie: enPeriodo, serieCompleta: serie, tramos: prod.tramos,
    correcciones: correcciones.filter(c => c.ms >= desde && c.ms <= fin), correccionesTodas: correcciones,
    actual: sabe ? { ...base, kg: Math.min(C, s), pct: C ? Math.min(1, s / C) : null, margen, incierto }
      : { ...base, kg: null, pct: null, margen: null, desconocido: true, hueco, incierto: false },
    ancla, balance: sabe ? bal : null, huecos, sinDato: sinDato.filter(u => u.hasta > desde && u.desde < fin),
    conTemp, conTabla: !!(tabla && typeof temp === 'function'), error: resumenErrorStock(correcciones) };
}
/** Error con signo por tipo de aviso y por horas desde el aviso anterior. sesgo > 0: el modelo estimó de más. */
export function resumenErrorStock(correcciones) {
  const xs = (correcciones || []).filter(c => c && Number.isFinite(c.error));
  const grupo = lista => {
    if (!lista.length) return { n: 0, mae: null, sesgo: null };
    return { n: lista.length, mae: lista.reduce((s, c) => s + Math.abs(c.error), 0) / lista.length,
      sesgo: lista.reduce((s, c) => s + c.error, 0) / lista.length };
  };
  const cortesH = [2, 6, 12, 24, Infinity];
  const porHoras = [];
  let prev = 0;
  for (const h of cortesH) {
    const lista = xs.filter(c => (c.horas ?? 0) >= prev && (c.horas ?? 0) < h);
    porHoras.push({ desdeH: prev, hastaH: h === Infinity ? null : h, ...grupo(lista) });
    prev = h;
  }
  return { n: xs.length, mae: grupo(xs).mae, sesgo: grupo(xs).sesgo,
    lleno: grupo(xs.filter(c => c.tipo === 'lleno')), vacio: grupo(xs.filter(c => c.tipo === 'vacio')), porHoras };
}
/** Margen ± a partir del percentil 80 de los errores absolutos. Con pocos avisos, la fórmula de respaldo. */
export function margenDesdeErrores(correcciones, horasDesdeAncla, fallback, capacidad) {
  const xs = (correcciones || []).filter(c => c && Number.isFinite(c.error));
  if (xs.length < MARGEN_MIN_AVISOS) return fallback;
  const h = horasDesdeAncla ?? 0;
  const mismo = xs.filter(c => {
    const ch = c.horas ?? 0;
    if (h < 2) return ch < 2;
    if (h < 6) return ch >= 2 && ch < 6;
    if (h < 12) return ch >= 6 && ch < 12;
    if (h < 24) return ch >= 12 && ch < 24;
    return ch >= 24;
  });
  const usa = mismo.length >= 3 ? mismo : xs;
  const p80 = percentil(usa.map(c => Math.abs(c.error)), 0.8);
  if (p80 == null) return fallback;
  return Math.min(capacidad / 2, Math.max(1, p80));
}
/** Derretimiento de una corrida, proporcional al hielo que había (igual que el modelo de stock). */
export function derretidoCorrida(params, st, temp, desde, hasta) {
  if (!(hasta > desde)) return 0;
  const C = params.capacidad_kg, prop = AJUSTE_PROD.derretimientoProporcional;
  const tramos = st?.tramos || [];
  let kg = 0;
  for (let t = desde; t < hasta;) {
    const tr = tramos.find(x => x.desde <= t && t < x.hasta);        // la corrida puede tener protecciones adentro: ahí está parada
    const fin = Math.min(hasta, Math.floor(t / H) * H + H, tr ? tr.hasta : Infinity);
    const M = derretimientoEn(params, temp, t, tr ? tr.estado === 'marcha' : true), dt = (fin - t) / H;
    const s = stockEn(st?.serieCompleta || [], t);
    const Me = prop && C > 0 && s != null ? M * Math.min(1, Math.max(0, s / C)) : M;
    kg += Me * dt; t = fin;
  }
  return kg;
}
/** Minutos esperados de una tanda a la temperatura de ese momento. Sin temperatura: el respaldo de 30 min. */
export function minutosTandaEsperados(tabla, temp, ms, respaldo = TANDA_LENTA_MIN) {
  const T = typeof temp === 'function' ? temp(ms) : null;
  if (tabla?.tanda?.minutos && T != null && Number.isFinite(T)) return tabla.tanda.minutos(T);
  const b = bandaProduccion(tabla, T);
  if (b?.minutos > 0) return b.minutos;
  if (tabla?.tanda?.minutos20 > 0) return tabla.tanda.minutos20;
  return respaldo;
}

// ---------- tandas lentas (13/12/2026, duración según temperatura 23/12/2026) ----------
// Una tanda normal tarda 15 a 22 min, más con calor. La máquina no avisa cada tanda: solo cuándo empieza a fabricar y cuándo se llena,
// así que se mira la corrida entera (de «Fabricando» hasta que para, con las protecciones del medio adentro). Con el hielo
// que faltaba al arrancar, lo vendido y lo derretido se sabe cuántas tandas hacían falta; cada una tiene la duración esperada
// a esa temperatura, más una tanda de margen (a veces el depósito pide una más aunque no se haya vendido nada).
// 30 min queda como respaldo si no hay temperatura ni recta aprendida.
export const TANDA_LENTA_MIN = 30;
export function controlTandas(params, st, ventas, tabla, ahora = Date.now(), temp = null, limiteMin = null) {
  const out = { corridas: [], lentas: [], actual: null, limiteMin: limiteMin ?? TANDA_LENTA_MIN };
  if (!st || st.sinAncla || !tabla?.tanda || !(tabla.tanda.kg > 0) || !st.tramos) return out;
  const C = params.capacidad_kg, m = tabla.tanda.kg;
  const vs = ventas.filter(v => esVentaStock(v));
  const tr = st.tramos;
  for (let i = 0; i < tr.length; i++) {
    if (tr[i].estado !== 'marcha' || (i > 0 && (tr[i - 1].estado === 'marcha' || tr[i - 1].estado === 'falla') && tr[i - 1].hasta >= tr[i].desde)) continue;
    let j = i;
    while (j + 1 < tr.length && (tr[j + 1].estado === 'marcha' || tr[j + 1].estado === 'falla') && tr[j + 1].desde <= tr[j].hasta) j++;
    const desde = tr[i].desde, abierta = j === tr.length - 1 && tr[j].hasta >= ahora, hasta = abierta ? ahora : tr[j].hasta;
    const termina = abierta ? 'sigue' : (tr[j + 1]?.estado || 'fin');
    const s0 = stockEn(st.serieCompleta || [], desde);
    const vendido = vs.filter(v => v.fecha_ms > desde && v.fecha_ms <= hasta).reduce((t, v) => t + v.kg, 0);
    const derretido = derretidoCorrida(params, st, temp, desde, hasta);
    const falta = (s0 == null ? C : Math.max(0, C - s0)) + vendido + derretido;
    const necesarias = Math.max(1, Math.ceil(falta / m - 0.15));
    let sumaMin = 0, nMin = 0;
    for (let x = desde; x < hasta; x += H) { sumaMin += minutosTandaEsperados(tabla, temp, x, limiteMin ?? TANDA_LENTA_MIN); nMin++; }
    const lim = limiteMin ?? (nMin ? sumaMin / nMin : minutosTandaEsperados(tabla, temp, desde));
    const minutos = (hasta - desde) / 60000, permitidos = (necesarias + 1) * lim;
    const c = { desde, hasta, abierta, termina, minutos, necesarias, permitidos, faltaKg: falta, sinDatoAlArrancar: s0 == null,
      porTanda: minutos / necesarias, limiteMin: lim, lenta: minutos > permitidos };
    out.corridas.push(c);
    if (c.lenta) out.lentas.push(c);
    if (abierta) out.actual = c;
    out.limiteMin = lim;
  }
  return out;
}
/** Stock en un momento, interpolando la serie. null antes del primer punto o en un tramo sin dato (después de un hueco). */
export function stockEn(serie, ms) {
  if (!serie.length || ms < serie[0].ms) return null;
  let k = 0;
  while (k + 1 < serie.length && serie[k + 1].ms <= ms) k++;
  const a = serie[k], b = serie[k + 1];
  if (a.kg == null) return null;
  if (!b || b.ms === a.ms || b.kg == null) return a.kg;
  return a.kg + (b.kg - a.kg) * (ms - a.ms) / (b.ms - a.ms);
}
/** Producción por hora según los llenados desde vacío: (capacidad + vendido + derretido durante el llenado) ÷ horas fabricando.
 *  No cuenta los llenados que cruzan un hueco (apagada o sin conexión más de 15 min). */
export function produccionSegunDatos(params, eventos, ventas, ahora = Date.now(), temp = null, extra = {}) {
  const huecos = huecosStock(extra, ahora);
  // horas fabricando de cada llenado: sin las pausas por falla ni el tiempo sin conexión (desenchufada)
  const ll = llenados(eventos, -Infinity, ahora + 1).completos
    .filter(c => !huecos.some(h => h.desde < c.hasta && h.hasta > c.desde))
    .map(c => ({ ...c, marcha: Math.min(c.marcha, produccion(eventos, c.desde, c.hasta, c.hasta, extra).tot.marcha) }))
    .filter(c => c.marcha > 30 * 60000);
  if (!ll.length) return null;
  const xs = ll.map(c => {
    const vend = ventas.filter(v => esVentaStock(v) && v.fecha_ms >= c.desde && v.fecha_ms <= c.hasta).reduce((s, v) => s + v.kg, 0);
    // de vacío a lleno el depósito está en promedio por la mitad: si se derrite según el hielo que hay, es la mitad
    const parte = usaTemperatura(params, temp) && AJUSTE_PROD.derretimientoProporcional ? 0.5 : 1;
    return (params.capacidad_kg + vend + parte * derretidoEntre(params, temp, c.desde, c.hasta, true)) / (c.marcha / H);
  });
  const kgH = xs.reduce((a, b) => a + b, 0) / xs.length;
  return { kgH, kgDia: kgH * 24, llenados: ll.length, ultimo: ll[ll.length - 1] };
}
/** Ritmo de venta (kg y bolsas por hora y por día) de los últimos `dias` días. */
export function ritmoHielo(ventas, ahora = Date.now(), dias = 7) {
  const vs = ventas.filter(v => esVentaStock(v) && v.fecha_ms > ahora - dias * DIA && v.fecha_ms <= ahora);
  const kg = vs.reduce((s, v) => s + v.kg, 0), bolsas = vs.reduce((s, v) => s + (v.bolsas || 0), 0);
  return { dias, ventas: vs.length, kg, kgH: kg / (dias * 24), kgDia: kg / dias, bolsasDia: bolsas / dias };
}
/** Perfil de venta (kg) por día de semana y hora. null si no hay suficientes ventas. */
export function perfilVentaHielo(ventas, ahora = Date.now(), dias = AUTONOMIA_DIAS_PERFIL) {
  const vs = ventas.filter(v => esVentaStock(v) && v.fecha_ms > ahora - dias * DIA && v.fecha_ms <= ahora);
  if (vs.length < AUTONOMIA_MIN_VENTAS) return null;
  const kg = Array.from({ length: 7 }, () => Array(24).fill(0)), n = Array.from({ length: 7 }, () => Array(24).fill(0));
  const vistos = new Set();
  for (const v of vs) {
    const p = partesAR(v.fecha_ms), dow = p.dow, h = p.h;
    kg[dow][h] += v.kg; n[dow][h]++;
    vistos.add(claveDia(v.fecha_ms) + '|' + h);
  }
  // promedio por hora de ese día de semana: kilos de esa hora ÷ veces que esa hora existió en el historial
  const diasHist = Math.max(1, Math.min(dias, (ahora - Math.min(...vs.map(v => v.fecha_ms))) / DIA));
  const semanas = Math.max(1, diasHist / 7);
  const perfil = kg.map(fila => fila.map(x => x / semanas));
  return { perfil, ventas: vs.length, dias: diasHist };
}
/** Autonomía del hielo: horas hasta vacío si para de fabricar, y si sigue. Usa perfil por horario y día, y la temperatura
 *  pronosticada. Sin historial suficiente, el promedio de 7 días. */
export function autonomiaHielo({ kg, ventas, params, temp, ahora = Date.now(), fabricando = false, tabla = null, produccionKgH = null }) {
  if (kg == null || !(kg >= 0) || !params) return null;
  const rit = ritmoHielo(ventas, ahora, 7);
  const perf = perfilVentaHielo(ventas, ahora);
  const C = params.capacidad_kg;
  const melt = (s, ms) => {
    const M = derretimientoEn(params, temp, ms, fabricando);
    return AJUSTE_PROD.derretimientoProporcional && C > 0 ? M * Math.min(1, Math.max(0, s / C)) : M;
  };
  const prod = ms => {
    if (!fabricando) return 0;
    if (produccionKgH != null) return produccionKgH;
    return produccionEn(tabla, temp, ms, params);
  };
  const ventaH = ms => {
    if (!perf) return rit.kgH;
    const p = partesAR(ms);
    return perf.perfil[p.dow][p.h];
  };
  const simular = () => {
    let s = kg, t = ahora;
    if (s <= 0) return 0;
    for (let i = 0; i < 14 * 24; i++) {
      const fin = Math.floor(t / H) * H + H, dt = (fin - t) / H;
      const neto = prod(t) - melt(s, t) - ventaH(t);
      if (neto >= 0) { s = Math.min(C, s + neto * dt); t = fin; if (s >= C - 1e-6 && fabricando) return null; continue; }
      const horas = s / -neto;
      if (horas <= dt) return (t - ahora) / H + horas;
      s += neto * dt; t = fin;
      if (s <= 0) return (t - ahora) / H;
    }
    return s > 0 ? 14 * 24 : 0;
  };
  const horas = simular();
  return { horas, fuente: perf ? 'perfil' : 'promedio7', kgH: rit.kgH, ventasPerfil: perf?.ventas ?? 0, fabricando };
}

/**
 * Autonomía de las bolsas de la máquina: cuándo se terminan las que quedan, con dos ritmos.
 *  - promedio: bolsas por día de los últimos 7 días (o de lo que haya si la máquina vende hace menos);
 *  - pico: el día que más bolsas vendió en los últimos `dias` días (hora de Argentina).
 * El consumo se reparte en las horas del día según las horas de mayor venta del historial, así que un ritmo de 20 por día
 * no gasta bolsas de madrugada si de madrugada no se vende. Devuelve null si no hay dato de bolsas.
 */
export function autonomiaBolsas(ventas, bolsas, ahora = Date.now(), dias = 28) {
  if (bolsas == null || !Number.isFinite(Number(bolsas))) return null;
  bolsas = Math.max(0, Number(bolsas));
  const vs = ventas.filter(v => esComercial(v) && esKgMaquina(v) && Number(v.bolsas) > 0 && v.fecha_ms > ahora - dias * DIA && v.fecha_ms <= ahora);
  if (!vs.length) return { bolsas, dias, sinVentas: true };
  const primera = Math.min(...vs.map(v => v.fecha_ms));
  const semana = vs.filter(v => v.fecha_ms > ahora - 7 * DIA).reduce((s, v) => s + Number(v.bolsas), 0);
  const promedioDia = semana / Math.max(1, Math.min(7, (ahora - Math.max(primera, ahora - 7 * DIA)) / DIA));
  const porDia = new Map();
  for (const v of vs) { const d = inicioDia(v.fecha_ms); porDia.set(d, (porDia.get(d) || 0) + Number(v.bolsas)); }
  let picoDia = 0, picoFecha = null;
  for (const [d, n] of porDia) if (n > picoDia) { picoDia = n; picoFecha = d; }
  const perfil = Array(24).fill(0);
  for (const v of vs) perfil[partesAR(v.fecha_ms).h] += Number(v.bolsas);
  const tot = perfil.reduce((a, b) => a + b, 0);
  for (let h = 0; h < 24; h++) perfil[h] /= tot;
  // hora a hora desde ahora hasta que se terminan (máximo 60 días)
  const agota = porDiaN => {
    if (!(porDiaN > 0)) return null;
    let quedan = bolsas, t = ahora;
    if (quedan <= 0) return ahora;
    for (let i = 0; i < 60 * 24 + 1; i++) {
      const fin = Math.floor(t / H) * H + H, consumo = porDiaN * perfil[partesAR(t).h] * (fin - t) / H;
      if (consumo >= quedan) return t + (quedan / consumo) * (fin - t);
      quedan -= consumo; t = fin;
    }
    return null;
  };
  const agotaPromedioMs = agota(promedioDia), agotaPicoMs = agota(picoDia);
  const hs = x => (x == null ? null : (x - ahora) / H);
  return { bolsas, dias, diasHistorial: Math.min(dias, (ahora - primera) / DIA), promedioDia, picoDia, picoFecha,
    agotaPromedioMs, agotaPicoMs, horasPromedio: hs(agotaPromedioMs), horasPico: hs(agotaPicoMs),
    // la menor de las dos (la del día pico, salvo que no haya ventas esta semana)
    horasMin: [hs(agotaPromedioMs), hs(agotaPicoMs)].filter(x => x != null).reduce((a, b) => Math.min(a, b), Infinity), perfil };
}
/**
 * Avisos de bolsas de una máquina: { bajas, poca_autonomia } según vending_maquinas.bolsas_aviso.
 * Vacío (null) = el valor por defecto. umbral_horas 0 = no avisar por horas; umbral_bolsas 0 = avisar recién cuando se acaban.
 */
export const BOLSAS_AVISO_DEF = { umbral_bolsas: 30, umbral_horas: 24 };
export function avisoBolsas(m, aut) {
  const cfg = {};
  for (const k of Object.keys(BOLSAS_AVISO_DEF)) { const v = m?.bolsas_aviso?.[k]; cfg[k] = v == null || !Number.isFinite(Number(v)) ? BOLSAS_AVISO_DEF[k] : Number(v); }
  if (!aut) return { cfg, bajas: false, poca_autonomia: false };
  const bajas = aut.bolsas <= cfg.umbral_bolsas;
  const poca_autonomia = cfg.umbral_horas > 0 && Number.isFinite(aut.horasMin) && aut.horasMin <= cfg.umbral_horas;
  return { cfg, bajas, poca_autonomia };
}

/**
 * Mantenimiento del agua (filtro / tratamiento) por kg vendidos: vending_maquinas.mantenimiento_agua = { cada_kg, ultimo_ms }.
 * Kg = los que pesó la máquina desde el último cambio. Devuelve null si la máquina no tiene cargado cada cuántos kg.
 */
export function mantenimientoAgua(m, ventas, ahora = Date.now()) {
  const ma = m?.mantenimiento_agua || {}, cada = Number(ma.cada_kg);
  if (!(cada > 0)) return null;
  const desde = Number(ma.ultimo_ms) || null;
  const vs = ventas.filter(v => !v.prueba && esKgMaquina(v) && v.maquina_id === m.id && (desde == null || v.fecha_ms >= desde) && v.fecha_ms <= ahora);
  const kg = vs.reduce((s, v) => s + v.kg, 0);
  const sem = vs.filter(v => v.fecha_ms > ahora - 7 * DIA).reduce((s, v) => s + v.kg, 0);
  const diasVistos = Math.max(1, Math.min(7, (ahora - (desde ?? ahora - 7 * DIA)) / DIA));
  const kgDia = sem / diasVistos, faltan = Math.max(0, cada - kg);
  return { cadaKg: cada, desdeMs: desde, kg, pct: kg / cada, faltanKg: faltan, kgDia, dias: kgDia > 0 ? faltan / kgDia : null, vencido: kg >= cada };
}

/** Parte los tramos por día (hora de Argentina) para dibujar una barra de 0 a 24 h por día. */
export function produccionPorDia(tramos, desde, hasta) {
  const dias = [];
  for (let d = inicioDia(desde); d < hasta; d += DIA) {
    const partes = [], tot = totVacio();
    for (const t of tramos) {
      const a = Math.max(t.desde, d), b = Math.min(t.hasta, d + DIA);
      if (b > a) { partes.push({ ...t, desde: a, hasta: b, ini: (a - d) / DIA, ancho: (b - a) / DIA }); tot[t.estado] += b - a; }
    }
    dias.push({ dia: d, partes, tot });
  }
  return dias;
}
export const ESTADO_PAGO = { aprobado: 'Pagado', pendiente: 'Esperando pago', rechazado: 'No se pagó · rechazado', cancelado: 'No se pagó · cancelado',
  vencido: 'No se pagó · venció', revision: 'Pago por confirmar', error: 'No se pagó · no se inició' };
export const ESTADO_ENTREGA = { pulsos_confirmados: 'Pulsos confirmados', en_curso: 'Enviando pulsos', pendiente: 'Pulsos sin confirmar',
  falla: 'Tanda incompleta', no_corresponde: '—', prueba_sin_entrega: 'Prueba (sin entrega)' };
export const ENTREGA_FISICA = { medida: 'Hielo entregado (medido)', sin_medicion: 'Sin medición' };
// Estado simple que se muestra en las listas: pagó o no pagó.
export function pagoSimple(v) {
  if (v.estado_pago === 'aprobado') return { clave: 'pagado', txt: 'Pagado' };
  if (v.estado_pago === 'pendiente' || v.estado_pago === 'revision') return { clave: 'espera', txt: 'Esperando pago' };
  return { clave: 'no', txt: 'No se pagó' };
}
export const MAX_ESPERA_PULSOS_MS = 2 * 60000;

// Motivo por el que una venta cobrada pide atención (null si está bien).
export function atencion(v, ahora) {
  if (v.prueba) return null;
  if (v.estado_pago === 'revision') return 'Pago para revisar';
  if (v.estado_pago === 'error') return 'Error al iniciar el cobro';
  if (v.estado_pago !== 'aprobado') return null;
  if (v.estado_entrega === 'falla') return 'Pago aprobado y entrega fallida' + (v.motivo_falla ? ' (' + v.motivo_falla + ')' : '');
  if ((v.estado_entrega === 'pendiente' || v.estado_entrega === 'en_curso') && v.pagado_ms && ahora - v.pagado_ms > MAX_ESPERA_PULSOS_MS)
    return 'Pago aprobado sin confirmación de pulsos';
  if (v.sin_registro_maquina) return 'Cobrado por Mercado Pago y la máquina no registró la venta';
  return null;
}

// ---------- Consolidar una máquina de hielo (MCN) que además cobra con Mercado Pago ----------
// El cobro de Mercado Pago (QR del ESP32 o Point) le da el crédito a la máquina por pulsos, y para la máquina
// eso es igual que poner monedas: lo anota como una venta en "monedas". Para no contarla dos veces, cada cobro
// de Mercado Pago aprobado se empareja con UNA venta en monedas de la máquina, del mismo importe, hecha entre
// 2 minutos antes y 20 minutos después del cobro (la más cercana). Esa venta de la máquina deja de contarse y
// le pasa al cobro lo que midió (kilos, canal, bolsa o granel). Las ventas en monedas que quedan sin pareja
// son monedas de verdad. Ej.: 3 en monedas según la máquina y 2 cobros de Mercado Pago -> 2 de Mercado Pago y 1 en monedas.
export const CONSOLIDAR = { antesMs: 2 * 60000, despuesMs: 20 * 60000 };
// Las ventas de la Point Smart (06) llegan ya entregadas y con otro nombre de estado: la placa confirmó los pulsos.
export const ventaPoint = v => v.origen === 'mercadopago_point' && v.estado_entrega === 'entregada' ? { ...v, estado_entrega: 'pulsos_confirmados', pagado_ms: v.pagado_ms ?? v.fecha_ms } : v;
const esRegistroMaquina = v => v.origen === 'pukuicloud';
const refCobro = v => v.resultado_ms ?? v.pagado_ms ?? v.fecha_ms;
export function consolidarMaquinas(ventas, ahora = Date.now(), { antesMs, despuesMs } = CONSOLIDAR) {
  const porMaq = new Map();
  for (const v of ventas) { const l = porMaq.get(v.maquina_id); if (l) l.push(v); else porMaq.set(v.maquina_id, [v]); }
  const out = [];
  let emparejadas = 0;
  for (const lista of porMaq.values()) {
    const registros = lista.filter(esRegistroMaquina);
    const cobros = lista.filter(v => !esRegistroMaquina(v));
    if (!registros.length || !cobros.length) { out.push(...lista); continue; }
    const monedas = registros.filter(r => r.medio === 'monedas' && r.estado_pago === 'aprobado');
    const usados = new Set(), reemplazo = new Map();
    const candidatos = cobros.filter(c => c.estado_pago === 'aprobado' && c.estado_entrega !== 'prueba_sin_entrega').sort((a, b) => refCobro(a) - refCobro(b));
    for (const c of candidatos) {
      const t = refCobro(c);
      let mejor = null, mejorDt = Infinity;
      for (const r of monedas) {
        if (usados.has(r.id) || Math.abs((r.monto || 0) - (c.monto || 0)) > 0.5) continue;
        const dt = r.fecha_ms - t;
        if (dt < -antesMs || dt > despuesMs) continue;
        if (Math.abs(dt) < mejorDt) { mejor = r; mejorDt = Math.abs(dt); }
      }
      if (mejor) {
        usados.add(mejor.id); emparejadas++;
        reemplazo.set(c.id, { ...c, consolidada: true, registro_maquina: { id: mejor.id, venta_id: mejor.venta_id, fecha_ms: mejor.fecha_ms, canal: mejor.canal, kg: mejor.kg, tipo_venta: mejor.tipo_venta },
          kg_catalogo: c.kg, kg: mejor.kg ?? c.kg, kg_origen: mejor.kg != null ? 'maquina' : c.kg_origen, canal: mejor.canal ?? c.canal,
          tipo_venta: mejor.tipo_venta ?? c.tipo_venta, bolsas: mejor.bolsas ?? c.bolsas, entrega_fisica: 'medida' });
      } else if (!c.prueba && t && ahora - t > despuesMs && c.estado_entrega === 'pulsos_confirmados') {
        reemplazo.set(c.id, { ...c, sin_registro_maquina: true });
      }
    }
    for (const v of lista) { if (usados.has(v.id)) continue; out.push(reemplazo.get(v.id) || v); }
  }
  return { ventas: out, emparejadas };
}

const r2 = n => Math.round(n * 100) / 100;
export function totales(ventas, devoluciones, a, b, ahora) {
  const vs = ventas.filter(v => esComercial(v) && enRango(v.fecha_ms, a, b));
  const devs = devoluciones.filter(d => !d.prueba && enRango(d.ms, a, b));
  const bruto = r2(vs.reduce((s, v) => s + v.monto, 0));
  const devuelto = r2(devs.reduce((s, d) => s + d.monto, 0));
  const kg = r2(vs.reduce((s, v) => s + (v.kg || 0), 0));
  const bolsas = vs.reduce((s, v) => s + (v.bolsas || 0), 0);
  const revision = ventas.filter(v => enRango(v.fecha_ms, a, b) && atencion(v, ahora));
  return { ventas: vs.length, bruto, devuelto, neto: r2(bruto - devuelto), ticket: vs.length ? r2(bruto / vs.length) : 0,
    kg, bolsas, revision: revision.length, lista: vs, listaRevision: revision, listaDev: devs,
    kgSinCatalogo: vs.filter(v => v.kg_origen !== 'catalogo').length };
}
export function variacion(actual, anterior) {
  if (!anterior && !actual) return { txt: 'sin cambios', dir: 'eq' };
  if (!anterior) return { txt: 'sin datos para comparar', dir: 'eq' };
  const p = (actual - anterior) / anterior * 100;
  if (Math.abs(p) < 0.5) return { txt: 'igual', dir: 'eq', p: 0 };
  return { txt: (p > 0 ? '+' : '') + p.toFixed(0) + ' %', dir: p > 0 ? 'up' : 'down', p };
}

// ---------- series y agrupaciones ----------
export function granularidad(r) { const d = (r.hasta - r.desde) / DIA; return d <= 2 ? 'hora' : d <= 62 ? 'dia' : 'semana'; }
export function serie(vs, r, gran) {
  const cub = [];
  if (gran === 'hora') {
    for (let t = r.desde; t < r.hasta; t += 3600000) cub.push({ desde: t, hasta: t + 3600000, et: pad(partesAR(t).h) + ' h' });
  } else if (gran === 'dia') {
    for (let t = r.desde; t < r.hasta; t += DIA) { const p = partesAR(t); cub.push({ desde: t, hasta: t + DIA, et: pad(p.d) + '/' + pad(p.m), dow: p.dow }); }
  } else {
    for (let t = inicioSemana(r.desde); t < r.hasta; t += 7 * DIA) cub.push({ desde: t, hasta: t + 7 * DIA, et: 'Sem ' + fechaTxt(t).slice(0, 5) });
  }
  for (const c of cub) {
    const en = vs.filter(v => enRango(v.fecha_ms, c.desde, c.hasta));
    c.ventas = en.length; c.monto = r2(en.reduce((s, v) => s + v.monto, 0)); c.kg = r2(en.reduce((s, v) => s + (v.kg || 0), 0));
    c.lista = en;
  }
  return cub;
}
export function agrupar(vs, clave, nombre) {
  const m = new Map();
  for (const v of vs) {
    const k = clave(v); const x = m.get(k) || { clave: k, nombre: nombre(v), ventas: 0, monto: 0, kg: 0, bolsas: 0, lista: [] };
    x.ventas++; x.monto = r2(x.monto + v.monto); x.kg = r2(x.kg + (v.kg || 0)); x.bolsas += v.bolsas || 0; x.lista.push(v);
    m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.monto - a.monto || b.ventas - a.ventas);
}
export function mapaCalor(vs) {                       // [dow][hora] -> { ventas, monto, lista }
  const g = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ ventas: 0, monto: 0, lista: [] })));
  for (const v of vs) { const p = partesAR(v.fecha_ms); const c = g[p.dow][p.h]; c.ventas++; c.monto = r2(c.monto + v.monto); c.lista.push(v); }
  return g;
}
/** Mapa de calor de cada día del período: { dias: [ms], grid: [día][hora] -> { ventas, monto, lista } }. Los días sin ventas también van. */
export function mapaCalorDias(vs, desde, hasta) {
  const dias = []; for (let d = inicioDia(desde); d < hasta; d += DIA) dias.push(d);
  const pos = new Map(dias.map((d, i) => [d, i]));
  const grid = dias.map(() => Array.from({ length: 24 }, () => ({ ventas: 0, monto: 0, lista: [] })));
  for (const v of vs) { const i = pos.get(inicioDia(v.fecha_ms)); if (i == null) continue; const c = grid[i][partesAR(v.fecha_ms).h]; c.ventas++; c.monto = r2(c.monto + v.monto); c.lista.push(v); }
  return { dias, grid };
}
// Feriados nacionales de fecha fija (los que se trasladan cambian cada año y no se marcan).
const FERIADOS_FIJOS = { '1/1': 'Año Nuevo', '24/3': 'Día de la Memoria', '2/4': 'Malvinas', '1/5': 'Día del Trabajador', '25/5': 'Revolución de Mayo',
  '20/6': 'Día de la Bandera', '9/7': 'Independencia', '8/12': 'Inmaculada Concepción', '25/12': 'Navidad' };
export const feriadoFijo = ms => { const p = partesAR(ms); return FERIADOS_FIJOS[p.d + '/' + p.m] || ''; };
/** Ventas que la máquina anotó como monedas sin un cobro QR cerca, juntadas en tandas (menos de `hueco` entre una y otra).
 *  La más nueva primero: { desde, hasta, n, monto, cadaMs, lista } */
export function rachasMonedas(ventas, hueco = 5 * 60000) {
  const out = [];
  for (const v of ventas.filter(v => esComercial(v) && v.origen === 'pukuicloud' && v.medio === 'monedas').sort((a, b) => a.fecha_ms - b.fecha_ms)) {
    const u = out[out.length - 1];
    if (u && v.maquina_id === u.lista[0].maquina_id && v.fecha_ms - u.hasta <= hueco) { u.hasta = v.fecha_ms; u.lista.push(v); } else out.push({ desde: v.fecha_ms, hasta: v.fecha_ms, lista: [v] });
  }
  return out.map(r => ({ ...r, n: r.lista.length, monto: r2(r.lista.reduce((s, v) => s + v.monto, 0)), cadaMs: r.lista.length > 1 ? (r.hasta - r.desde) / (r.lista.length - 1) : null })).reverse();
}
export function horasPico(vs) {
  const h = Array.from({ length: 24 }, (_, i) => ({ hora: i, ventas: 0, monto: 0 }));
  for (const v of vs) { const x = h[partesAR(v.fecha_ms).h]; x.ventas++; x.monto = r2(x.monto + v.monto); }
  return h;
}
export function porDiaSemana(vs, r) {
  const d = DIAS_SEM.map((n, i) => ({ dow: i, nombre: n, ventas: 0, monto: 0, dias: 0 }));
  for (let t = r.desde; t < r.finVisto; t += DIA) d[partesAR(t).dow].dias++;
  for (const v of vs) { const x = d[partesAR(v.fecha_ms).dow]; x.ventas++; x.monto = r2(x.monto + v.monto); }
  for (const x of d) x.promedio = x.dias ? r2(x.ventas / x.dias) : 0;
  return d;
}
export function estadosPago(ventas, a, b) {
  const vs = ventas.filter(v => !v.prueba && enRango(v.fecha_ms, a, b));
  const c = {}; for (const k of Object.keys(ESTADO_PAGO)) c[k] = 0;
  for (const v of vs) c[v.estado_pago] = (c[v.estado_pago] || 0) + 1;
  const decididos = c.aprobado + c.rechazado;
  return { conteo: c, intentos: vs.length, tasaRechazo: decididos ? c.rechazado / decididos : null,
    abandonos: c.cancelado + c.vencido, lista: vs };
}
export function percentil(arr, p) {
  if (!arr.length) return null;
  const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))];
}
export function tiempos(vs) {
  const cobro = vs.filter(v => v.pagado_ms && v.creado_ms && v.origen !== 'pukuicloud').map(v => v.pagado_ms - v.creado_ms).filter(x => x >= 0);
  const pulsos = vs.filter(v => v.resultado_ms && v.pagado_ms).map(v => v.resultado_ms - v.pagado_ms).filter(x => x >= 0);
  return { cobroMed: percentil(cobro, 0.5), cobroP90: percentil(cobro, 0.9), nCobro: cobro.length,
    pulsosMed: percentil(pulsos, 0.5), pulsosP90: percentil(pulsos, 0.9), nPulsos: pulsos.length };
}
// ---------- Pantalla QR (ESP32) en Eventos y en «Cobro» ----------
// Cómo cobra la máquina (campo «Cómo cobra»). Si tiene pantalla QR y el texto no lo dice, se suma el QR de Mercado Pago:
// «Hielo en bolsa · monedas, billetes y tarjeta» → «Hielo en bolsa · monedas, billetes, tarjeta y QR de Mercado Pago».
// Venta por QR frenada mientras la máquina de hielo tiene la venta detenida (20/12/2026). La escribe el sincronizador
// (polair_panel_sync, pausa_qr.cjs) en vending_maquinas/{id}.qr_pausa a la vez que avisa al servidor de cobro.
// motivo: falta_hielo | venta_detenida | vendiendo | estado_desconocido (placa sin conexión: no se frena).
export function pausaQr(m) {
  const v = ventaQr(m);
  if (!v) return null;
  if (v.bloqueada) {
    const falta = v.causas.includes('falta_hielo'), noDisp = v.causas.includes('no_disponible'), maquina = falta || noDisp || v.causas.includes('venta_detenida');
    const deMaquina = noDisp && !falta ? v.hielo.txt.charAt(0).toLowerCase() + v.hielo.txt.slice(1) : 'la máquina tiene la venta detenida' + (falta ? ' por falta de hielo' : '');
    return { activa: true, clave: 'frenada', desde: v.desde, cartel: v.cartel,
      txt: 'Frenada: ' + (v.causas.includes('pausa_manual') ? 'pausa manual desde el panel' + (maquina ? ' y además ' + deMaquina : '') : deMaquina) };
  }
  if (v.hielo.clave !== 'ok') return { activa: false, clave: 'sin_dato', txt: 'Sin dato de la máquina: no se frena' };
  return { activa: false, clave: 'habilitada', txt: 'Habilitada' };
}
// Estado de las ventas por QR (22/12/2026): ventaBloqueada = pausaManual OR faltaHielo OR ventaDetenida.
// Lo calcula el servidor (pausa_qr.cjs); acá solo se lee la copia vending_maquinas/{id}.qr_pausa. Una señal en null no se
// sabe: no frena, pero nunca se muestra como «hay hielo». Sin «control» (máquinas sin pausa manual) sale del motivo.
export const CAUSA_QR = { pausa_manual: 'Pausa manual', falta_hielo: 'Falta hielo', venta_detenida: 'Venta detenida', no_disponible: 'Máquina no disponible' };
const PORQUE_NO = { sin_conexion: 'Sin dato: la máquina está sin conexión', apagada: 'La máquina está apagada', bloqueada: 'La máquina está bloqueada', sin_dato: 'La máquina no informa su estado' };
export function ventaQr(m) {
  const p = m && m.qr_pausa;
  if (!p || typeof p !== 'object') return null;
  const ctl = p.control || null, mq = ctl && ctl.maquina, pm = ctl && ctl.pausaManual;
  const s = mq ? { faltaHielo: mq.faltaHielo ?? null, ventaDetenida: mq.ventaDetenida ?? null, origen: mq.origen || null }
    : p.motivo === 'estado_desconocido' ? { faltaHielo: null, ventaDetenida: null, origen: 'pukuicloud' }
      : { faltaHielo: p.motivo === 'falta_hielo', ventaDetenida: !!p.activa, origen: 'pukuicloud' };
  const causas = [];
  if (pm ? pm.activa === true : p.motivo === 'pausa_manual') causas.push('pausa_manual');
  if (s.faltaHielo === true) causas.push('falta_hielo');
  if (s.ventaDetenida === true) causas.push('venta_detenida');
  // En la Point Smart (alcance «ventas») lo que no se sabe también frena; en la 03 y la 07 no.
  const noDisponible = !!mq && mq.disponible === false;
  if (noDisponible) causas.push('no_disponible');
  const hielo = s.faltaHielo === true ? { clave: 'falta', txt: 'Falta hielo' + (s.ventaDetenida === true ? ' · venta detenida' : '') }
    : s.ventaDetenida === true ? { clave: 'detenida', txt: 'Venta detenida' }
      : noDisponible ? { clave: 'no_disponible', txt: PORQUE_NO[mq.porque] || 'Máquina no disponible' }
      : !s.origen ? { clave: 'no_conectado', txt: 'Estado de hielo no conectado' }
        : s.faltaHielo === null || s.ventaDetenida === null ? { clave: 'sin_dato', txt: 'Sin dato: la máquina está sin conexión' }
          : { clave: 'ok', txt: 'La máquina no informa falta de hielo ni venta detenida' };
  const todas = p.alcance === 'ventas';
  return { bloqueada: causas.length > 0, causas, todas, ventas: todas ? 'ventas' : 'ventas QR', titulo: todas ? 'Ventas (QR y tarjeta)' : 'Ventas por QR', desde: p.desde_ms ?? null, hielo, pantalla: p.pantalla || '',
    etiqueta: causas.length ? CAUSA_QR[causas[0]] : 'Ventas activas',
    cartel: [p.titulo, p.detalle].filter(Boolean).join(' · '), manualHabilitada: p.manual_habilitada === true,
    manual: { activa: causas.includes('pausa_manual'), motivo: (pm && pm.motivo) || '', ms: (pm && pm.updatedAt) || null, por: (pm && pm.updatedBy) || '' } };
}
export function textoCobro(m, conQr) {
  const t = String((m && m.modelo) || '').trim();
  if (!conQr || /\bqr\b/i.test(t)) return t;
  if (!t) return 'QR de Mercado Pago';
  const y = t.match(/^(.*\S)\s+y\s+([^,·]+)$/);
  return y ? `${y[1]}, ${y[2].trim()} y QR de Mercado Pago` : t + ' y QR de Mercado Pago';
}
// Cobros hechos con la pantalla QR (no los que anota la placa de hielo ni los de prueba).
export const esCobroQr = v => !!v && !v.prueba && v.origen !== 'pukuicloud';
const SIN_PAGAR = { rechazado: 'rechazado', cancelado: 'cancelado', vencido: 'venció sin pagarse', error: 'no se inició' };
// Cada cobro por QR pasa a registros del historial de Eventos: cobrado (con los pulsos), sin pagar, esperando pago y devoluciones.
// fmt: formato del monto; null para no mostrar montos (quien no ve dinero).
export function eventosQr(vs, fmt = null) {
  const out = [];
  for (const v of vs || []) {
    if (!esCobroQr(v)) continue;
    const de = x => fmt ? ' de ' + fmt(x) : '';
    const que = v.kg ? ' · ' + String(v.kg).replace('.', ',') + ' kg' : '';
    const base = { maquina_id: v.maquina_id, origen: 'qr', venta_id: v.venta_id || v.id || null };
    const p = pagoSimple(v);
    if (p.clave === 'pagado') {
      const ms = v.pagado_ms || v.fecha_ms;
      let txt = 'Cobro por QR' + de(v.monto) + que, nivel = 'info';
      const dt = v.resultado_ms && v.pagado_ms && v.resultado_ms >= v.pagado_ms ? v.resultado_ms - v.pagado_ms : null;
      if (v.estado_entrega === 'pulsos_confirmados') txt += ' · la máquina confirmó los pulsos' + (dt != null ? ' en ' + duracionTxt(dt) : '');
      else if (v.estado_entrega === 'falla') { nivel = 'falla'; txt += ' · tanda de pulsos incompleta' + (v.pulsos_enviados != null && v.pulsos_previstos ? ` (${v.pulsos_enviados} de ${v.pulsos_previstos})` : ''); }
      else if (v.estado_entrega === 'pendiente') { nivel = 'aviso'; txt += ' · la máquina no confirmó los pulsos'; }
      else if (v.estado_entrega === 'en_curso') txt += ' · enviando pulsos';
      out.push({ ...base, ms, txt, nivel });
    } else if (p.clave === 'no') {
      out.push({ ...base, ms: v.creado_ms || v.fecha_ms, txt: 'QR' + de(v.monto) + que + ' sin pagar · ' + (SIN_PAGAR[v.estado_pago] || 'no se pagó'),
        nivel: v.estado_pago === 'rechazado' || v.estado_pago === 'error' ? 'aviso' : 'info' });
    } else out.push({ ...base, ms: v.creado_ms || v.fecha_ms, txt: 'QR' + de(v.monto) + que + ' · esperando pago', nivel: 'info' });
    for (const d of v.devoluciones || []) if (d && d.ms) out.push({ ...base, ms: d.ms, txt: 'Devolución' + de(d.monto) + ' de un cobro por QR', nivel: 'aviso' });
  }
  return out.filter(e => e.ms).sort((a, b) => b.ms - a.ms);
}
// Resumen del período para la tarjeta «Pantalla QR».
export function resumenQr(vs) {
  const qr = (vs || []).filter(esCobroQr), pag = qr.filter(v => pagoSimple(v).clave === 'pagado');
  const t = tiempos(pag);
  return {
    pedidos: qr.length, cobrados: pag.length, monto: pag.reduce((s, v) => s + (v.monto || 0), 0),
    sinPagar: qr.filter(v => pagoSimple(v).clave === 'no').length, esperando: qr.filter(v => pagoSimple(v).clave === 'espera').length,
    incompletas: pag.filter(v => v.estado_entrega === 'falla').length, sinConfirmar: pag.filter(v => v.estado_entrega === 'pendiente').length,
    devoluciones: qr.reduce((s, v) => s + (v.devoluciones || []).length, 0),
    cobroMed: t.cobroMed, pulsosMed: t.pulsosMed, nPulsos: t.nPulsos,
  };
}
// Cambios de programa de la pantalla (historial de vending_firmware_equipos), como registros del historial.
export function eventosProgramaQr(historial, maquinaId) {
  return (historial || []).filter(x => x && msDe(x.ms)).map(x => ({ maquina_id: maquinaId, origen: 'qr', nivel: 'info', ms: msDe(x.ms),
    txt: 'La pantalla quedó con ' + (x.version ? 'la versión ' + x.version : 'otro programa') + (x.release != null ? ' (revisión ' + x.release + ')' : '') + (x.orden ? ' · enviada desde el panel' : '') }));
}
export function duracionTxt(ms) {
  if (ms == null) return 'Sin dato';
  const s = Math.round(ms / 1000);
  if (s < 60) return s + ' s';
  const m = Math.round(s / 60);
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60), mm = m % 60;
  if (h < 48) return h + ' h' + (mm ? ' ' + mm + ' min' : '');
  return Math.floor(h / 24) + ' días ' + (h % 24) + ' h';
}

// Número de milisegundos, Timestamp de Firestore (toMillis, o seconds/nanoseconds) o null.
export function msDe(x) {
  if (x == null || x === '') return null;
  if (typeof x === 'number') return Number.isFinite(x) ? x : null;
  if (typeof x === 'object') {
    if (typeof x.toMillis === 'function') {
      try {
        const n = x.toMillis();
        return typeof n === 'number' && Number.isFinite(n) ? n : null;
      } catch { return null; }
    }
    const sec = typeof x.seconds === 'number' ? x.seconds : (typeof x._seconds === 'number' ? x._seconds : null);
    if (sec != null && Number.isFinite(sec)) {
      const nano = typeof x.nanoseconds === 'number' ? x.nanoseconds : (typeof x._nanoseconds === 'number' ? x._nanoseconds : 0);
      return sec * 1000 + Math.floor((Number.isFinite(nano) ? nano : 0) / 1e6);
    }
  }
  return null;
}

// ---------- reconexiones de la placa (aviso "online" a la nube de Pukui, guardado en vending_estados) ----------
export const esReconexion = e => !!e && e.origen === 'reconexion';
// Reiniciar corta la placa: muchas veces no llega a contestar la orden, pero el resultado se ve. Se mira lo que pasó
// después: si la placa se reconectó, si volvió a fabricar y si la falla de antes ya no está (28/12/2026).
export const REINICIO_MS = 5 * 60000, REINICIO_ESTADO_MS = 10 * 60000;
/** Orden de reinicio (3 = sistema de venta, 6 = fabricación) que la máquina no confirmó: { ok, txt } según lo que pasó, o null si no se puede saber. */
export function efectoReinicio(c, estados) {
  if (!c || c.accion !== 'control' || !['3', '6'].includes(String(c.dato)) || c.estado !== 'sin_respuesta') return null;
  const es = (estados || []).filter(e => e.maquina_id === c.maquina_id && e.ms != null).sort((a, b) => a.ms - b.ms);
  const rec = es.find(e => esReconexion(e) && e.ms > c.ms && e.ms <= c.ms + REINICIO_MS);
  const lect = es.filter(e => !esReconexion(e)), antes = lect.filter(e => e.ms <= c.ms).pop();
  const desde = rec ? rec.ms : c.ms;
  const despues = lect.filter(e => e.ms > desde && e.ms <= c.ms + REINICIO_ESTADO_MS);
  const fallasAntes = fallasVentaDeEstado(antes), ult = despues[despues.length - 1];
  const siguen = ult ? fallasAntes.filter(f => ult[f] !== false) : [], libres = ult ? fallasAntes.filter(f => ult[f] === false) : [];
  const volvioAFabricar = !!antes && !antes.fabricando && despues.some(e => e.fabricando);
  const nom = l => l.map(f => txtFallaVenta(f).toLowerCase()).join(' y ');
  if (rec && siguen.length) return { ok: true, sigue: true, txt: 'Se reinició, pero sigue con ' + nom(siguen) };
  if (libres.length && !siguen.length) return { ok: true, txt: (rec ? 'Se reinició y volvió sin ' : 'Quedó sin ') + nom(libres) };
  if (rec) return { ok: true, txt: 'Se reinició y volvió a conectarse' + (volvioAFabricar ? ', fabricando' : '') };
  if (String(c.dato) === '6' && volvioAFabricar) return { ok: true, txt: 'Volvió a fabricar' };
  return null;
}
/** Reconexiones de una máquina, la más nueva primero, con cuántas hubo en 24 h y en 7 días.
 *  umbralMs: a partir de cuánto tiempo sin mensajes el panel marca "sin conexión" (corte largo). */
export function resumenReconexiones(estados, maquina_id, ahora, umbralMs = 5 * 60000) {
  const lista = (estados || []).filter(e => esReconexion(e) && e.maquina_id === maquina_id && e.ms != null && e.ms <= ahora)
    .sort((a, b) => b.ms - a.ms)
    .map(e => ({ ...e, tipo: e.sin_respuesta_ms == null ? 'primera' : e.sin_respuesta_ms >= umbralMs ? 'larga' : 'corta' }));
  const en = d => lista.filter(e => e.ms > ahora - d).length;
  return { lista, n24: en(DIA), n7: en(7 * DIA), largas7: lista.filter(e => e.ms > ahora - 7 * DIA && e.tipo === 'larga').length };
}

// ---------- conexión ----------
const SERVIDOR_VIEJO_MS = 3 * 60000;
export function estadoConexion(maq, ahora) { return estadoConexionDe(maq && maq.tec, ahora); }
// Una máquina puede tener dos sistemas, cada uno con su conexión:
//  - el sistema de cobro (QR del ESP32 o Point Smart), en "tec";
//  - la placa de la máquina de hielo (PukuiCloud), en "hielo.conexion".
// En una HIELO-<MCN> la placa cobra monedas, billetes y tarjeta: no hay sistema de cobro aparte.
export const esHieloPropia = m => !!m && String(m.id || '').startsWith('HIELO-');
export const tieneCobroAparte = m => !!m && !esHieloPropia(m);
// Cobra con Mercado Pago (QR o Point): las de cobro aparte y las HIELO- con un equipo de cobro cargado (la 07 con el QR fire-002)
export const cobraConQr = m => tieneCobroAparte(m) || !!(m && m.cobro && m.cobro.sistema);
export function datosConexionMaquina(m) { return m?.hielo?.conexion || (esHieloPropia(m) ? m.tec : null) || null; }
export function estadoConexionMaquina(m, ahora) {
  const t = datosConexionMaquina(m);
  const c = estadoConexionDe(t, ahora);
  // el servidor la está buscando pero la placa nunca contestó (apagada, sin internet o MCN mal cargado)
  if (c.clave === 'sin_datos' && t && t.ultimo_contacto_ms == null && t.servidor_visto_ms && ahora - t.servidor_visto_ms <= Math.max(SERVIDOR_VIEJO_MS, (t.servidor_cada_s || 0) * 2000 + 60000))
    return { clave: 'fuera', txt: 'Todavía no respondió' };
  return c;
}
export const sistemaCobro = m => cobroPoint(m) || /point/i.test(m?.modelo || '') ? 'Point Smart' : /esp32|qr/i.test(m?.modelo || '') ? 'QR del ESP32' : m?.tec?.terminal_id ? 'Point Smart' : 'QR del ESP32';
// Cortes de conexión: los que anota el servidor de hielo llevan sistema 'maquina'.
export const tramoDeMaquina = (m, t) => esHieloPropia(m) || t.sistema === 'maquina';
export function estadoConexionDe(t, ahora) {
  if (!t || t.ultimo_contacto_ms == null) return { clave: 'sin_datos', txt: 'Sin datos de conexión' };
  // el servidor de las máquinas de hielo publica cada `servidor_cada_s`: se da por caído si faltan dos publicaciones
  const viejo = Math.max(SERVIDOR_VIEJO_MS, (t.servidor_cada_s || 0) * 2000 + 60000);
  if (!t.servidor_visto_ms || ahora - t.servidor_visto_ms > viejo)
    return { clave: 'sin_datos', txt: 'Sin datos del servidor desde ' + fechaHoraTxt(t.servidor_visto_ms) };
  const umbral = (t.umbral_s || 60) * 1000;
  const hace = ahora - t.ultimo_contacto_ms;
  if (t.en_linea && hace <= umbral + 30000) return { clave: 'en_linea', txt: 'En línea' };
  return { clave: 'fuera', txt: 'Sin conexión hace ' + duracionTxt(hace), desde: t.ultimo_contacto_ms };
}
// Máquinas que no informan su conexión (Vending 1): la última vez que hizo algo
// (alguien pidió un QR en la pantalla, la máquina tomó o confirmó pulsos). No dice si está en línea.
export const ACTIVIDAD_QUE = { pidio_qr: 'pidieron un QR en la pantalla', tomo_pulsos: 'la máquina tomó los pulsos', confirmo_pulsos: 'la máquina confirmó los pulsos', pidio_cobro: 'pidieron un cobro en la pantalla', pagaron: 'se pagó una compra', estado: 'la máquina cambió de estado' };
export function ultimaActividad(maq, ahora) { return ultimaActividadDe(tecCobro(maq), ahora); }
// Máquina de hielo que además cobra con una pantalla QR de la flota (fire-NNN): el estado de ese QR lo escribe
// el sincronizador en "cobro" ({ sistema, equipo, ultima_actividad_ms, ultima_actividad_que }), porque "tec" es de la placa.
// Máquina con su propio servidor de cobro Point Smart (la 06, 29/12/2026): lo publica polair_point_06_panel en "cobro".
// "tec" queda del kiosco anterior, que sigue escribiendo su último contacto: con esto deja de mostrarse como si fuera el cobro.
export const cobroPoint = m => m && m.cobro && m.cobro.sistema === 'Point Smart' && m.cobro.equipo ? m.cobro : null;
export const tecCobro = m => {
  const c = cobroPoint(m);
  return c ? { equipo: c.equipo, terminal_id: c.terminal_id || null, productos: c.productos || null, ultima_actividad_ms: c.ultima_actividad_ms ?? null, ultima_actividad_que: c.ultima_actividad_que || null } : (m && m.tec) || null;
};
// Estado de cada medio de pago según el último cobro que se pidió. No prueba la terminal: cuenta qué pasó la última vez.
const ERROR_MEDIO = { already_queued_order_on_terminal: 'la Point tiene una orden trabada: Mercado Pago no acepta otra' };
export function estadoMedios(m) {
  const c = cobroPoint(m), xs = (c && c.medios) || {};
  return ['qr', 'tarjeta'].filter(k => xs[k]).map(k => {
    const x = xs[k];
    return { medio: k, nombre: k === 'qr' ? 'QR' : 'Tarjeta en la Point', clave: x.estado === 'inicia' ? 'ok' : x.estado === 'no_inicia' ? 'falla' : 'sin',
      txt: x.estado === 'inicia' ? 'Inicia los cobros' : x.estado === 'no_inicia' ? 'No inicia cobros' : 'Sin datos',
      porque: x.estado === 'no_inicia' ? ERROR_MEDIO[x.error] || x.detalle || '' : '', ultimo_ms: x.ultimo_ms ?? null, pago_ms: x.ultimo_pago_ms ?? null };
  });
}
export const ESTADO_REVISAR = { falla_entrega: 'Pagada: la máquina no confirmó la entrega', revision_pago: 'Orden sin resolver en la Point', pago_tardio: 'Se pagó tarde: no se entregó' };
export const cobroQrHielo = m => esHieloPropia(m) && m.cobro && m.cobro.equipo ? m.cobro : null;
export function ultimaActividadDe(t, ahora) {
  if (!t || t.ultimo_contacto_ms != null || !t.ultima_actividad_ms) return null;
  const hace = Math.max(0, ahora - t.ultima_actividad_ms);
  return { ms: t.ultima_actividad_ms, hace, txt: 'Última actividad hace ' + duracionTxt(hace), que: ACTIVIDAD_QUE[t.ultima_actividad_que] || '' };
}
// La pantalla del ESP32 avisa cada 5 min (ultima_conexion_ms en vending_firmware_equipos).
// En línea si el último aviso llegó hace como mucho dos intervalos (12 min). Si no hay aviso,
// el llamador usa la última actividad de cobros o pulsos.
export const ESP32_LATIDO_MS = 5 * 60000;
export const ESP32_EN_LINEA_MS = 12 * 60000;
export function estadoConexionEsp32(ultima, ahora) {
  const ms = msDe(ultima);
  if (ms == null) return null;
  const hace = Math.max(0, ahora - ms);
  if (hace <= ESP32_EN_LINEA_MS) return { clave: 'en_linea', txt: 'En línea', ms, hace };
  return { clave: 'fuera', txt: 'Sin conexión hace ' + duracionTxt(hace), ms, hace, desde: ms };
}
// Prioridad del cobro: el latido de la pantalla, si no la última actividad, si no lo que informe "tec".
export function textoConexionCobro(ultimaConexion, tec, ahora) {
  const esp = estadoConexionEsp32(ultimaConexion, ahora);
  if (esp) return { origen: 'esp32', ...esp };
  const act = ultimaActividadDe(tec, ahora);
  if (act) return { origen: 'actividad', clave: 'sin_datos', txt: act.txt, ms: act.ms, hace: act.hace, que: act.que };
  return { origen: 'tec', ...estadoConexionDe(tec, ahora) };
}
// Tramos sin conexión que se superponen con [a, b), recortados. Un tramo abierto llega hasta "ahora".
export function tramosEn(tramos, a, b, ahora) {
  return tramos.map(t => {
    const fin = t.hasta_ms ?? ahora;
    const ini = Math.max(a, t.desde_ms), fn = Math.min(b, fin);
    return fn > ini ? { ...t, ini, fin: fn, dur: fn - ini } : null;
  }).filter(Boolean).sort((x, y) => y.ini - x.ini);
}
export function disponibilidad(tramos, a, b, ahora, desdeMonitoreo) {
  const ini = Math.max(a, desdeMonitoreo ?? a), fin = Math.min(b, ahora);
  if (fin <= ini) return null;
  const fuera = tramosEn(tramos, ini, fin, ahora).reduce((s, t) => s + t.dur, 0);
  return { pct: Math.max(0, 1 - fuera / (fin - ini)), fueraMs: fuera, observadoMs: fin - ini };
}
// Ventas que probablemente se perdieron mientras estuvo sin conexión: ritmo promedio de esa hora del día.
export function ventasPerdidas(tramos, vsHistorial, diasHistorial) {
  if (!diasHistorial) return null;
  const porHora = horasPico(vsHistorial).map(h => ({ v: h.ventas / diasHistorial, m: h.monto / diasHistorial }));
  let ventas = 0, monto = 0;
  for (const t of tramos) {
    for (let x = t.ini; x < t.fin; ) {
      const h = partesAR(x).h, finHora = Math.min(t.fin, Math.floor(x / 3600000) * 3600000 + 3600000);
      const frac = (finHora - x) / 3600000;
      ventas += porHora[h].v * frac; monto += porHora[h].m * frac; x = finHora;
    }
  }
  return { ventas: r2(ventas), monto: Math.round(monto) };
}

// ---------- efectivo de monedero y billetero (cierres cargados a mano) ----------
// Cada cierre cubre desde el cierre anterior (desde_ms) hasta su fecha (ms). El total se reparte por día
// según las ventas electrónicas cobradas de ese día; si en el plazo no hubo ninguna, se reparte por tiempo.
export function repartoCierre(c, ventasMaq) {
  const total = (Number(c.billetes) || 0) + (Number(c.monedas) || 0);
  const ini = c.desde_ms, fin = c.ms;
  if (!(total > 0) || ini == null || fin == null || fin <= ini) return [];
  const tramos = [];
  for (let t = ini; t < fin;) { const sig = Math.min(fin, inicioDia(t) + DIA); tramos.push({ desde: t, hasta: sig, n: 0 }); t = sig; }
  for (const v of ventasMaq) if (esComercial(v)) { const tr = tramos.find(x => v.fecha_ms >= x.desde && v.fecha_ms < x.hasta); if (tr) tr.n++; }
  const nTot = tramos.reduce((s, x) => s + x.n, 0);
  const peso = x => nTot ? x.n / nTot : (x.hasta - x.desde) / (fin - ini);
  return tramos.map(x => ({ ...x, monto: total * peso(x), cierre: c }));
}
export function efectivoEn(cierres, ventas, a, b) {
  let total = 0; const porDia = new Map(), usados = [];
  for (const c of cierres) {
    const partes = repartoCierre(c, ventas.filter(v => v.maquina_id === c.maquina_id));
    let suma = 0;
    for (const p of partes) {
      const ini = Math.max(a, p.desde), fn = Math.min(b, p.hasta);
      if (fn <= ini) continue;
      const m = p.monto * (fn - ini) / (p.hasta - p.desde);
      suma += m; const k = claveDia(p.desde); porDia.set(k, (porDia.get(k) || 0) + m);
    }
    if (suma > 0) { total += suma; usados.push({ cierre: c, enPeriodo: Math.round(suma) }); }
  }
  for (const [k, m] of porDia) porDia.set(k, Math.round(m));
  return { total: Math.round(total), porDia, cierres: usados };
}

// ---------- ritmo de facturación ----------
export function ritmo(vs, r, ahora) {
  const com = vs.filter(v => esComercial(v) && enRango(v.fecha_ms, r.desde, r.hasta)).sort((x, y) => x.fecha_ms - y.fecha_ms);
  const fin = Math.min(r.hasta, ahora), dias = Math.max(1, (fin - r.desde) / DIA);
  const ult = com[com.length - 1];
  // minutos entre ventas contando solo las horas en que la máquina vende (7 a 24 h)
  let horasActivas = 0;
  for (let t = r.desde; t < fin; t += 3600000) { const h = partesAR(t).h; if (h >= 7) horasActivas += Math.min(1, (fin - t) / 3600000); }
  return { ventas: com.length, ultima: ult || null, haceMs: ult ? ahora - ult.fecha_ms : null,
    cadaMs: com.length ? horasActivas * 3600000 / com.length : null, porDia: r2(com.reduce((s, v) => s + v.monto, 0) / dias),
    ventasPorDia: r2(com.length / dias) };
}

// ---------- retorno de la inversión ----------
// El precio en pesos no cambia: contado en USD con IVA 10,5 % × el dólar de la fecha de instalación.
// En una máquina que no es de hielo, el ritmo es lo cobrado (bruto).
// En una de hielo, el ritmo es la ganancia de costosHielo en la misma ventana: lo cobrado menos
// comisiones de Mercado Pago, devoluciones, electricidad y bolsas. No se duplica esa cuenta.
export const RETORNO_MAX_MESES = 12;       // en máquinas reales se muestra solo si se paga en menos de un año
/** IVA de las máquinas en los presupuestos de Polair (camara.html: "+ IVA (10,5%)"). */
export const IVA_MAQUINA = 0.105;
/** Contado sin IVA de la MV-450, en USD. vending/index.html → const MV450.contado */
export const PRECIO_MV450_CONTADO_USD = 23500;
/** Cotización que se guarda en la máquina cuando la trae el panel. */
export const TIPO_CAMBIO_FUENTE = 'Dólar oficial vendedor (argentinadatos.com)';
export const TIPO_CAMBIO_MANUAL = 'Cargado a mano';
/** Si el día de instalación no tiene cotización, se prueba cada día anterior hasta este tope. */
export const DIAS_ATRAS_DOLAR = 7;
const mesesFmt = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function precioContadoUsd(maq) {
  const p = Number(maq?.precio_usd);
  return p >= 1000 ? p : PRECIO_MV450_CONTADO_USD;
}

// https://api.argentinadatos.com/v1/cotizaciones/dolares/oficial/YYYY/MM/DD → { casa, compra, venta, fecha }
export function urlDolarOficial(ms) {
  const p = partesAR(inicioDia(ms));
  return `https://api.argentinadatos.com/v1/cotizaciones/dolares/oficial/${p.y}/${pad(p.m)}/${pad(p.d)}`;
}
function fechaTipoCambio(v) {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  if (typeof v === 'number' && Number.isFinite(v)) return claveDia(v);
  if (v && typeof v.toMillis === 'function') { const ms = v.toMillis(); return Number.isFinite(ms) ? claveDia(ms) : null; }
  return null;
}
/**
 * Dólar oficial vendedor del día (hora de Argentina). Si ese día no tiene dato
 * (respuesta que no es 200, o sin venta), retrocede de a un día hasta DIAS_ATRAS_DOLAR.
 * Un fallo de red no se disfraza de día sin dato: se corta y se informa.
 * fetchImpl se puede reemplazar en las pruebas.
 */
export async function dolarOficial(fechaMs, fetchImpl = globalThis.fetch) {
  const inicio = inicioDia(fechaMs);
  if (!Number.isFinite(inicio)) return { ok: false, error: 'Falta la fecha de instalación' };
  for (let i = 0; i <= DIAS_ATRAS_DOLAR; i++) {
    const dia = inicio - i * DIA;
    let res;
    try { res = await fetchImpl(urlDolarOficial(dia)); }
    catch (e) { return { ok: false, error: 'No se pudo consultar el dólar oficial' + (e?.message ? ' (' + e.message + ')' : '') }; }
    if (!res || !res.ok) continue;
    let json = null;
    try { json = await res.json(); } catch { continue; }
    const venta = Number(json?.venta);
    if (!(venta >= 100)) continue;
    const pedida = claveDia(dia);
    const fecha = fechaTipoCambio(json?.fecha) || pedida;
    if (fecha !== pedida) continue;   // la respuesta es de otro día: se sigue retrocediendo
    return { ok: true, tipo_cambio: venta, tipo_cambio_fecha: fecha, tipo_cambio_fuente: TIPO_CAMBIO_FUENTE, diasAtras: i };
  }
  return { ok: false, error: 'No hay cotización del dólar oficial en el día de instalación ni en los 7 días anteriores' };
}
function tasaEnVentana(maq, inst) {
  const tc = Number(maq?.tipo_cambio);
  if (!(tc >= 100)) return null;
  const fecha = fechaTipoCambio(maq?.tipo_cambio_fecha);
  const fechaMs = fecha ? diaDesdeTxt(fecha) : null;
  if (fechaMs == null) return null;
  const instDia = inicioDia(inst);
  if (fechaMs > instDia || instDia - fechaMs > DIAS_ATRAS_DOLAR * DIA) return null;
  return { tipoCambio: tc, fecha, fechaMs };
}
/** Cotización oficial guardada que corresponde a la fecha de instalación (ese día, o hasta 7 días antes). */
export function tipoCambioOficial(maq) {
  const inst = instalacionDe(maq);
  if (inst == null || maq?.tipo_cambio_fuente !== TIPO_CAMBIO_FUENTE) return null;
  const t = tasaEnVentana(maq, inst);
  return t ? { ...t, oficial: true } : null;
}
export function tipoCambioManual(maq) {
  const inst = instalacionDe(maq);
  if (inst == null || maq?.tipo_cambio_fuente !== TIPO_CAMBIO_MANUAL) return null;
  const tc = Number(maq.tipo_cambio);
  if (!(tc >= 100)) return null;
  const fecha = fechaTipoCambio(maq.tipo_cambio_fecha) || claveDia(inst);
  const fechaMs = diaDesdeTxt(fecha);
  if (fechaMs == null) return null;
  return { tipoCambio: tc, fecha, fechaMs, oficial: false };
}
/** «menos de 1 mes» por debajo de 1. De 1 en adelante, un decimal (12,0). Nunca «0 meses». */
export function textoMeses(meses) {
  if (meses == null || !Number.isFinite(meses) || meses < 0) return null;
  if (meses < 1) return 'menos de 1 mes';
  return mesesFmt.format(meses) + ' meses';
}
/**
 * En una máquina real la tarjeta se muestra solo si se paga en menos de un año.
 * La demo muestra también los retornos más largos. Si el neto no recupera la inversión,
 * se muestra igual, en la demo y en una máquina real. Sin precio en pesos y con ritmo
 * positivo, la ve solo el admin, para cargar el dólar.
 */
export function mostrarRetorno(roi, { demo = false, admin = false } = {}) {
  if (!roi) return false;
  if (roi.noRecupera) return true;
  if (!(roi.mensual > 0)) return false;
  const meses1 = roi.meses == null ? null : Math.round(roi.meses * 10) / 10;
  const cabe = roi.meses != null && roi.meses >= 0 && (demo || roi.meses < 1 || meses1 < RETORNO_MAX_MESES);
  return cabe || !!(roi.faltaTipoCambio && admin && !demo);
}
/**
 * Ritmo mensual = resultado desde la instalación (o desde la primera venta comercial, si no hay fecha)
 * ÷ días transcurridos (mínimo 1) × 30. Precio en pesos = contado USD con IVA × dólar de esa fecha.
 * Sin una cotización usable (>= 100, de ese día) no hay cifra en pesos: faltaTipoCambio.
 * En una máquina de hielo el resultado es la ganancia de costosHielo. La ventana se recorta con
 * desdeOperacion y el corte (corteDe en el panel), el mismo recorte que la solapa Costos.
 * opts: { eventos, extra, corte } — eventos y extra son los de esa solapa; corte, el de corteDe.
 */
export function retorno(maq, ventas, ahora = Date.now(), opts) {
  const o = opts || {};
  const inst = instalacionDe(maq);
  const lista = ventas || [];
  const comerciales = lista.filter(v => esComercial(v) && v.fecha_ms != null && v.fecha_ms <= ahora);
  let desde, sinFechaInstalacion = false;
  if (inst != null) desde = inst;
  else if (comerciales.length) { desde = comerciales.reduce((m, v) => Math.min(m, v.fecha_ms), Infinity); sinFechaInstalacion = true; }
  else return null;
  const hielo = esHielo(maq);
  if (hielo) {
    const corte = Object.prototype.hasOwnProperty.call(o, 'corte') ? o.corte : inst;
    desde = desdeOperacion(desde, corte);
  }
  const enPeriodo = comerciales.filter(v => v.fecha_ms >= desde);
  const diasExactos = Math.max(1, (ahora - desde) / DIA);
  let mensualExacto = enPeriodo.reduce((s, v) => s + (Number(v.monto) || 0), 0) / diasExactos * 30;
  let neto = false, noRecupera = false, costos = null;
  if (hielo) {
    const c = costosHielo(maq, lista, o.eventos || [], desde, ahora, ahora, o.extra || {});
    mensualExacto = c.ganancia / diasExactos * 30;
    neto = true;
    noRecupera = !(mensualExacto > 0);
    costos = {
      ingreso: c.ingreso, bruto: c.bruto, devuelto: c.devuelto, comision: c.comision,
      costoElec: c.costoElec, costoBolsas: c.costoBolsas, costo: c.costo, ganancia: c.ganancia,
      completo: c.completo, faltan: faltanCostosHielo(c), bolsas: c.bolsas, kwh: c.kwh,
    };
  }
  const usdSinIva = precioContadoUsd(maq);
  const usdConIva = Math.round(usdSinIva * (1 + IVA_MAQUINA));
  const tasa = tipoCambioOficial(maq) || tipoCambioManual(maq);
  const precioArs = tasa ? Math.round(usdConIva * tasa.tipoCambio) : null;
  const meses = precioArs != null && mensualExacto > 0 ? precioArs / mensualExacto : null;
  return {
    desde, sinFechaInstalacion, dias: Math.max(1, Math.round(diasExactos)), diasExactos,
    mensual: Math.round(mensualExacto), mensualExacto, usdSinIva, usdConIva,
    precioLista: !(Number(maq?.precio_usd) >= 1000),
    tipoCambio: tasa?.tipoCambio ?? null, tcFechaMs: tasa?.fechaMs ?? null, oficial: !!tasa?.oficial,
    faltaTipoCambio: !tasa, precioArs, meses, neto, noRecupera, costos,
  };
}

// ---------- cierre de caja ----------
export function cierre(ventas, devoluciones, a, b, cierresEfectivo = []) {
  const dias = new Map();
  const fila = k => dias.get(k) || dias.set(k, { dia: k, ventas: 0, bruto: 0, devuelto: 0, comision: 0, conComision: 0,
    acreditado: 0, conNeto: 0, sinLiquidacion: 0, efectivo: 0 }).get(k);
  const ef = efectivoEn(cierresEfectivo, ventas, a, b);
  for (const [k, m] of ef.porDia) fila(k).efectivo = m;
  const vs = ventas.filter(v => esComercial(v) && enRango(v.fecha_ms, a, b));
  for (const v of vs) {
    const f = fila(claveDia(v.fecha_ms));
    f.ventas++; f.bruto = r2(f.bruto + v.monto);
    if (v.comision != null) { f.comision = r2(f.comision + v.comision); f.conComision++; }
    if (v.neto != null) { f.acreditado = r2(f.acreditado + v.neto); f.conNeto++; } else f.sinLiquidacion++;
  }
  const devs = devoluciones.filter(d => !d.prueba && enRango(d.ms, a, b));
  for (const d of devs) { const f = fila(claveDia(d.ms)); f.devuelto = r2(f.devuelto + d.monto); }
  const filas = [...dias.values()].sort((x, y) => x.dia.localeCompare(y.dia));
  for (const f of filas) { f.neto = r2(f.bruto - f.devuelto); f.total = r2(f.neto + f.efectivo); }
  const campos = ['ventas', 'bruto', 'devuelto', 'comision', 'conComision', 'acreditado', 'conNeto', 'sinLiquidacion', 'neto', 'efectivo', 'total'];
  const t = filas.reduce((s, f) => { for (const k of campos) s[k] = r2(s[k] + f[k]); return s; }, Object.fromEntries(campos.map(k => [k, 0])));
  const faltan = [];
  if (t.sinLiquidacion) faltan.push(t.sinLiquidacion + ' ventas sin comisión ni neto informados por Mercado Pago (falta integrar la liquidación)');
  return { filas, total: t, ventas: vs, devoluciones: devs, faltan, efectivo: ef };
}

// ---------- notificaciones (02/12/2026) ----------
// Cada persona elige, por máquina, qué avisos recibe y por dónde. Se guarda en vending_notif/{email}.reglas[maquina][aviso][canal].
export const CANALES_NOTIF = [
  { k: 'email', txt: 'Email' }, { k: 'push', txt: 'Celular' }, { k: 'whatsapp', txt: 'WhatsApp (Claudio)' },
];
export const EVENTOS_NOTIF = [
  { k: 'venta', txt: 'Cada venta cobrada', para: 'todas' },
  { k: 'resumen_dia', txt: 'Resumen del día', ayuda: 'a las 22 h, con lo facturado y las ventas', para: 'todas' },
  { k: 'cobro_conexion', txt: 'El cobro se queda sin conexión', ayuda: 'más de 15 min, y cuando vuelve', para: 'cobro' },
  { k: 'pago_sin_entrega', txt: 'Pago cobrado y la máquina no entregó', ayuda: 'solo con la máquina en un cliente; en la planta, de prueba, es normal', para: 'qr' },
  { k: 'maquina_conexion', txt: 'La máquina se queda sin conexión', ayuda: 'más de 15 min, y cuando vuelve', para: 'hielo' },
  { k: 'maquina_falla', txt: 'La máquina avisa una falla o una protección', para: 'hielo' },
  { k: 'stock_bajo', txt: 'Poco hielo en el depósito', ayuda: 'según la solapa Stock', para: 'hielo' },
  { k: 'tanda_lenta', txt: 'Las tandas tardan más de lo esperado', ayuda: 'según la temperatura; posible falla: agua, condensador sucio o gas', para: 'hielo' },
  { k: 'bolsas_bajas', txt: 'Bolsas para menos de 24 h', ayuda: 'cuando alcanzan para menos de 24 h, y también si quedan menos que el mínimo cargado (solapa Stock)', para: 'hielo' },
];
export function eventosNotif(m) {
  return EVENTOS_NOTIF.filter(e => e.para === 'todas' || (e.para === 'cobro' && tieneCobroAparte(m)) || (e.para === 'qr' && cobraConQr(m)) || (e.para === 'hielo' && esHielo(m)));
}
// WhatsApp en formato internacional, solo números (Argentina: 549 + característica sin 0 + número sin 15). '' = sin número.
export function normalizarWhatsapp(txt) {
  const d = String(txt || '').replace(/[^\d]/g, '');
  if (!d) return { ok: true, numero: '' };
  if (!/^[1-9]\d{10,14}$/.test(d)) return { ok: false, error: 'Revisá el WhatsApp: va con código de país y de área, solo números (ej. 5493411234567)' };
  if (d.startsWith('54') && !d.startsWith('549')) return { ok: false, error: 'Para celulares de Argentina va 549 + característica sin 0 + número sin 15 (ej. 5493411234567)' };
  return { ok: true, numero: d };
}

// ---------- precios del QR de la Vending 1 (03/12/2026) ----------
// Mismas reglas que el backend QR (checkedPrices): entero, múltiplo de $100, de $100 a $1.000.000 y de 1 a 100 pulsos
// con el valor por pulso de la máquina. Si el precio no es múltiplo del valor por pulso, la máquina entrega los pulsos
// enteros y el resto se cobra igual (el backend lo guarda como remainderArs): se avisa como "sobran".
export const PRODUCTOS_QR = [['p200', '2 kg'], ['p400', '4 kg'], ['p500', '5 kg'], ['p700', '7 kg']];
export function validarPreciosQr(precios, valorPulso) {
  const vp = Number(valorPulso);
  if (!Number.isInteger(vp) || vp <= 0) return { ok: false, error: 'La máquina no tiene un valor por pulso válido' };
  const detalle = {};
  for (const [k, txt] of PRODUCTOS_QR) {
    const a = precios?.[k], pulsos = Math.floor(a / vp);
    if (!Number.isSafeInteger(a)) return { ok: false, error: `Falta el precio de ${txt} (en pesos, sin centavos)` };
    if (a < 100 || a > 1000000 || a % 100 !== 0) return { ok: false, error: `El precio de ${txt} tiene que ser múltiplo de $100, entre $100 y $1.000.000` };
    if (pulsos < 1 || pulsos > 100) return { ok: false, error: `El precio de ${txt} da ${pulsos} pulsos con $${vp} por pulso; tiene que dar de 1 a 100` };
    detalle[k] = { pulsos, sobran: a - pulsos * vp };
  }
  return { ok: true, detalle };
}

// ---------- fecha de instalación ----------
// En la ficha, "Fecha de instalación" se guarda como instalada_ms: las 00:00 de Argentina de ese día.
// Sin fecha no hay corte y el panel muestra todo, igual que antes. Lo anterior a esa fecha es la
// puesta en marcha: no entra en ventas, gráficos, stock, cierres ni exportaciones.
export function instalacionDe(maquina) {
  const raw = maquina?.instalada_ms;
  const ms = raw && typeof raw.toMillis === 'function' ? raw.toMillis() : raw;
  return Number.isFinite(ms) ? ms : null;
}
/** El instante cuenta para la operación (desde la instalación, inclusive). Sin fecha, todo cuenta. */
export function enOperacion(ms, instalada_ms) {
  if (instalada_ms == null || ms == null) return true;
  return ms >= instalada_ms;
}
/** Anterior a la instalación. Sin fecha, nada es puesta en marcha. */
export function esPuestaEnMarcha(ms, instalada_ms) {
  return instalada_ms != null && ms != null && ms < instalada_ms;
}
/** Separa ítems de una o varias máquinas. maquinas: { id: { instalada_ms } }. Sin instante, queda en la operación. */
export function partirPorInstalacion(items, maquinas, msDe) {
  const operacion = [], puesta = [];
  for (const it of items || []) {
    const corte = instalacionDe(maquinas?.[it.maquina_id]);
    if (esPuestaEnMarcha(msDe(it), corte)) puesta.push(it);
    else operacion.push(it);
  }
  return { operacion, puesta };
}
/** Recorta un tramo de conexión al arranque de la operación. null si terminó antes de la instalación. */
export function tramoEnOperacion(tramo, instalada_ms) {
  if (!tramo || instalada_ms == null) return tramo || null;
  if (tramo.hasta_ms != null && tramo.hasta_ms <= instalada_ms) return null;
  if (tramo.desde_ms == null || tramo.desde_ms >= instalada_ms) return tramo;
  return { ...tramo, desde_ms: instalada_ms };
}
/** Un gráfico o un total no arranca antes de la instalación. */
export function desdeOperacion(desde, instalada_ms) {
  if (instalada_ms == null || desde == null) return desde;
  return Math.max(desde, instalada_ms);
}