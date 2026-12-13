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
export function pasaFiltros(v, f, maquinas) {
  if (f.maquina && v.maquina_id !== f.maquina) return false;
  if (f.sede && (maquinas[v.maquina_id]?.sede || 'Sin sede') !== f.sede) return false;
  if (f.producto && String(v.producto_id) + '|' + v.producto !== f.producto) return false;
  if (f.medio && v.medio !== f.medio) return false;
  return true;
}

export const MEDIOS = { debito: 'Débito', credito: 'Crédito', prepaga: 'Prepaga', dinero_cuenta: 'Dinero en cuenta (QR o celular)',
  qr: 'QR', otro: 'Otro medio', point_sin_dato: 'Point Smart · medio sin dato',
  monedas: 'Monedas', billetes: 'Billetes', tarjeta_ic: 'Tarjeta IC' };   // las tres últimas: máquinas de hielo PukuiCloud
// Máquinas de hielo en bolsa conectadas por el servidor polair-hielo (broker PukuiCloud): cobran ellas mismas
// (monedas, billetes y tarjeta) y registran cada venta con los kilos que pesó la balanza.
export const esHielo = m => !!m && m.tipo === 'hielo';
export const NIVEL_EVENTO = { falla: 'Falla', aviso: 'Aviso', info: 'Información' };

// ---------- producción de hielo (marcha y parada) a partir del historial de la máquina ----------
// La máquina anota cuándo arranca a fabricar (041) y por qué para: depósito lleno (051) o una falla o protección.
// Los demás eventos (venta, falta de hielo, bolsas, bloqueo) no cambian si fabrica o no.
// Además del historial (que solo anota cuando algo se prende), el servidor guarda cada cambio del estado que la máquina
// manda cada minuto (vending_estados: encendida, fabricando, lleno, falta_hielo): con eso se sabe cuándo terminó cada cosa.
// Y mientras la máquina no responde al servidor (desenchufada o sin internet) no se cuenta que fabrica: «sin conexión».
export const ESTADO_PRODUCCION = { marcha: 'En marcha', lleno: 'Parada · depósito lleno', falla: 'Parada · falla, protección o apagada',
  parada: 'Parada · sin fabricar', sin_conexion: 'Sin conexión · no se cuenta', sin_dato: 'Sin dato' };
const CODIGOS_PRODUCCION = { '041': 'marcha', '051': 'lleno', '081': 'falla', '091': 'falla', '101': 'falla', '111': 'falla', '121': 'falla', '131': 'falla', '010': 'falla' };
export const estadoProduccionDeEvento = codigo => CODIGOS_PRODUCCION[String(codigo ?? '').trim()] || null;
/** Estado de producción según un cambio de estado guardado por el servidor (vending_estados). */
export const estadoProduccionDeEstado = e => e.encendida === false ? 'falla' : e.fabricando ? 'marcha' : e.lleno ? 'lleno' : 'parada';
const txtEstado = e => e.encendida === false ? 'Apagada (estado de la máquina)' : e.fabricando ? 'Fabricando hielo (estado de la máquina)'
  : e.lleno ? 'Depósito de hielo lleno (estado de la máquina)' : 'Sin fabricar (estado de la máquina)';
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
  const cambios = [...eventos.map(e => ({ ms: e.ms, estado: estadoProduccionDeEvento(e.codigo), txt: e.txt })),
    ...(extra.estados || []).filter(e => !esReconexion(e)).map(e => ({ ms: e.ms, estado: estadoProduccionDeEstado(e), txt: txtEstado(e) }))]
    .filter(c => c.estado && c.ms != null).sort((a, b) => a.ms - b.ms);
  let estado = 'sin_dato', motivo = 'Sin eventos de la máquina antes de este momento', ini = desde;
  for (const c of cambios) { if (c.ms > desde) break; estado = c.estado; motivo = c.txt; }
  let tramos = [];
  const cerrar = h => { if (h > ini) tramos.push({ desde: ini, hasta: h, estado, motivo }); };
  for (const c of cambios) {
    if (c.ms <= desde) continue;
    if (c.ms >= fin) break;
    // el mismo estado otra vez (otro "fabricando", o el aviso y el estado juntos): sigue igual. Las fallas sí se parten (cambia el motivo).
    if (c.estado === estado && estado !== 'falla') continue;
    cerrar(c.ms);
    estado = c.estado; motivo = c.txt; ini = c.ms;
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
//  - 2 o más tramos con distinta proporción de marcha: se calculan los dos consumos.
//  - 1 solo tramo: hace falta el de stand by (cargado a mano); con él se despeja el de marcha.
//  - Los valores cargados a mano en costos.kw_marcha / kw_standby mandan sobre el cálculo.
export function tramosMedidor(lecturas, eventos, extra = {}) {
  const ls = (lecturas || []).filter(l => l && l.ms != null && Number.isFinite(Number(l.kwh))).map(l => ({ ...l, kwh: Number(l.kwh) })).sort((a, b) => a.ms - b.ms);
  const out = [];
  for (let i = 1; i < ls.length; i++) {
    const a = ls[i - 1], b = ls[i], p = produccion(eventos, a.ms, b.ms, b.ms, extra);
    const h = x => x / 3600000, dur = b.ms - a.ms;
    // sin conexión: no se sabe si consumió (desenchufada o sin internet), cuenta como falta de datos
    const t = { desde: a.ms, hasta: b.ms, kwh: b.kwh - a.kwh, hMarcha: h(p.tot.marcha), hParada: h(p.tot.lleno + p.tot.falla + p.tot.parada), hSinDato: h(p.tot.sin_dato + p.tot.sin_conexion), horas: h(dur) };
    t.valido = t.kwh >= 0 && dur > 0 && p.tot.sin_dato + p.tot.sin_conexion <= dur * 0.05;
    t.motivo = t.kwh < 0 ? 'La lectura es menor que la anterior' : !t.valido ? 'Faltan eventos de la máquina en ese tramo' : '';
    out.push(t);
  }
  return out;
}
export function modeloConsumo(costos, eventos, extra = {}) {
  const c = costos || {}, tramos = tramosMedidor(c.lecturas, eventos, extra), ok = tramos.filter(t => t.valido);
  const man = k => (c[k] == null || c[k] === '' || !Number.isFinite(Number(c[k])) ? null : Number(c[k]));
  let kwM = null, kwS = null, metodo = 'sin_datos', aviso = '';
  const sMM = ok.reduce((s, t) => s + t.hMarcha ** 2, 0), sSS = ok.reduce((s, t) => s + t.hParada ** 2, 0), sMS = ok.reduce((s, t) => s + t.hMarcha * t.hParada, 0);
  const sME = ok.reduce((s, t) => s + t.hMarcha * t.kwh, 0), sSE = ok.reduce((s, t) => s + t.hParada * t.kwh, 0);
  const det = sMM * sSS - sMS * sMS;
  if (ok.length >= 2 && det > 1e-6 * Math.max(1, sMM * sSS)) {
    kwM = (sME * sSS - sSE * sMS) / det; kwS = (sSE * sMM - sME * sMS) / det; metodo = 'medido';
    if (kwM < 0 || kwS < 0) { aviso = 'Las lecturas no cierran con un consumo positivo: revisá las fechas y los kWh.'; kwM = Math.max(0, kwM); kwS = Math.max(0, kwS); }
  } else if (ok.length >= 1) {
    const s = man('kw_standby');
    if (s != null && sMM > 0) { kwS = s; kwM = Math.max(0, (sME - s * sMS) / sMM); metodo = 'medido_con_standby'; }
    else if (sMM > 0 && sSS === 0) { kwM = sME / sMM; kwS = null; metodo = 'medido'; }
    else aviso = 'Con un solo tramo de lecturas falta un dato: cargá el consumo en stand by o pasá otra lectura en un momento con distinta proporción de marcha.';
  }
  if (ok.length >= 2 && metodo === 'sin_datos') aviso = 'Los tramos tienen la misma proporción de marcha y parada: hace falta una lectura en otro momento (por ejemplo con el depósito lleno).';
  const fuente = { marcha: man('kw_marcha') != null ? 'manual' : kwM != null ? 'medido' : null, standby: man('kw_standby') != null ? 'manual' : kwS != null ? 'medido' : null };
  return { kwMarcha: man('kw_marcha') ?? kwM, kwStandby: man('kw_standby') ?? kwS, kwMarchaCalc: kwM, kwStandbyCalc: kwS, metodo, aviso, tramos, validos: ok.length, fuente };
}
/** Costos y ganancia de una máquina en un período. ventas: las ya consolidadas de esa máquina. */
export function costosHielo(m, ventas, eventos, desde, hasta, ahora = Date.now(), extra = {}) {
  const c = m.costos || {}, mod = modeloConsumo(c, eventos, extra), p = produccion(eventos, desde, hasta, ahora, extra);
  const h = x => x / 3600000, hM = h(p.tot.marcha), hS = h(p.tot.lleno + p.tot.falla + p.tot.parada), hSin = h(p.tot.sin_dato + p.tot.sin_conexion);
  const precio = Number(c.precio_kwh) || null, bolsaPrecio = c.costo_bolsa === '' || c.costo_bolsa == null ? null : Number(c.costo_bolsa);
  const kwh = mod.kwMarcha != null ? mod.kwMarcha * hM + (mod.kwStandby ?? 0) * hS : null;
  const vs = ventas.filter(v => esComercial(v) && enRango(v.fecha_ms, desde, hasta));
  const bruto = vs.reduce((s, v) => s + (v.monto || 0), 0), devuelto = vs.reduce((s, v) => s + (v.devuelto || 0), 0);
  const comision = vs.reduce((s, v) => s + (v.comision || 0), 0), kg = vs.reduce((s, v) => s + (v.kg || 0), 0);
  const bolsas = vs.reduce((s, v) => s + (v.bolsas || 0), 0);
  const costoElec = kwh != null && precio ? kwh * precio : null, costoBolsas = bolsaPrecio != null ? bolsas * bolsaPrecio : null;
  const ingreso = bruto - devuelto - comision;
  const costo = (costoElec ?? 0) + (costoBolsas ?? 0), completo = costoElec != null && costoBolsas != null;
  return { modelo: mod, horas: { marcha: hM, parada: hS, sinDato: hSin }, kwh, precio, bolsaPrecio, costoElec, costoBolsas, costo, completo,
    ventas: vs.length, bruto, devuelto, comision, ingreso, kg, bolsas, ganancia: ingreso - costo, margen: ingreso ? (ingreso - costo) / ingreso : null,
    porKg: kg ? { costo: costo / kg, elec: costoElec != null ? costoElec / kg : null, precio: ingreso / kg, ganancia: (ingreso - costo) / kg } : null };
}
/** Lo que falta para un costo completo. Las mismas tres cargas que avisa la solapa Costos. */
export function faltanCostosHielo(c) {
  return [!c?.precio && 'el precio del kWh', c?.bolsaPrecio == null && 'el costo de la bolsa', c?.kwh == null && 'el consumo de la máquina (lecturas del medidor)'].filter(Boolean);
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
export const STOCK_DEFECTO = { capacidad_kg: 100, produccion_kg_dia: 450, derretimiento_kg_h: 4, derretimiento_kg_h_c: null };
export const VARIABLES_STOCK = [
  ['capacidad_kg', 'Capacidad del depósito', 'kg', 'Cuánto hielo hay cuando la máquina avisa «Depósito lleno».'],
  ['produccion_kg_dia', 'Producción', 'kg cada 24 h', 'Referencia cargada para esta máquina. Sin mediciones se toma a 20 °C; con datos, el stock usa la tabla por temperatura de cada hora.'],
  ['derretimiento_kg_h', 'Derretimiento fijo', 'kg por hora', 'Lo que se pierde por hora, en marcha o parada. Se usa cuando no hay derretimiento por grado o falta la temperatura.'],
  ['derretimiento_kg_h_c', 'Derretimiento por grado', 'kg por hora por °C', 'Con temperatura: lo que se derrite en cada hora = este valor × la temperatura de esa hora en la ciudad de la máquina.'],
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
  return out;
}
/** ¿Usa temperatura? Hace falta k cargado, la ubicación y una función temp(ms) → °C (o null si no hay dato de esa hora). */
export const usaTemperatura = (params, temp) => params.derretimiento_kg_h_c != null && !!params.ubicacion && typeof temp === 'function';
/** Derretimiento (kg/h) en un momento: k × temperatura de esa hora, o el fijo si no hay temperatura. */
export function derretimientoEn(params, temp, ms) {
  if (!usaTemperatura(params, temp)) return params.derretimiento_kg_h;
  const T = temp(ms);
  return T == null || !Number.isFinite(T) ? params.derretimiento_kg_h : params.derretimiento_kg_h_c * Math.max(0, T);
}
/** Kilos derretidos entre a y b (hora por hora si hay temperatura). */
export function derretidoEntre(params, temp, a, b) {
  if (!(b > a)) return 0;
  if (!usaTemperatura(params, temp)) return params.derretimiento_kg_h * (b - a) / H;
  let kg = 0;
  for (let t = a; t < b;) { const fin = Math.min(b, Math.floor(t / H) * H + H); kg += derretimientoEn(params, temp, t) * (fin - t) / H; t = fin; }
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
export const esKgMaquina = v => v.kg_origen === 'maquina' && v.kg > 0;
const H = 3600000;

/** Simula el stock del depósito. eventos y ventas: los de esa máquina (cuantos más hacia atrás, mejor).
 *  estado: { ms, lleno, vacio } leído de la máquina (opcional). Devuelve la serie de puntos dentro de [desde, min(hasta, ahora)],
 *  el stock actual, las correcciones en cada aviso (cuánto se equivocó el modelo) y el balance desde el último aviso. */
// Reglas (pedido de Cristian, 04/12/2026):
//  - Solo fabrica cuando el estado dice «Fabricando hielo» y la máquina está conectada (desenchufada no se cuenta).
//  - Mientras la máquina dice «Falta hielo», el depósito está en 0 (aunque ya esté fabricando): recién cuando se apaga el aviso empieza a sumar.
//  - Cuando dice «Depósito de hielo lleno», está al 100 %; desde ahí, con la máquina parada, corre el derretimiento por temperatura.
// extra.estados: cambios de estado guardados por el servidor (vending_estados) · extra.cortes: tramos sin conexión de la placa.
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

/** Avisos de depósito (lleno = capacidad, vacío = 0), unificados si el evento y el estado llegan juntos. */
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
  return { avisos: deduplicarAvisos(anclas), hist };
}

// ---------- producción según la temperatura ----------
// Tramos de 5 °C. Con pocos llenados no alcanza para un kg/h distinto en cada tramo: donde hay mediciones
// se usa el promedio ponderado por horas; entre medias se interpola; afuera (o si no hay ninguna) se usa
// una curva de referencia de fabricadora de hielo: 1,2 % menos por cada °C más caliente, apoyada en la
// medición más cercana o, si no hay, en la producción cargada tomada a 20 °C. Tope: 40 % a 160 % del ancla.
export const PROD_T_DESDE = 0, PROD_T_HASTA = 40, PROD_T_PASO = 5;
export const PROD_REF_C = 20;
export const PROD_PENDIENTE_POR_C = -0.012;
export const PROD_FACTOR_MIN = 0.4, PROD_FACTOR_MAX = 1.6;
export const PROD_MEDICION_MIN_MS = 30 * 60000;
export const PROD_COB_MIN = 0.5;                 // hace falta temperatura en al menos la mitad de las horas fabricando
export const PROD_RANGO_MIN = 0.25, PROD_RANGO_MAX = 3;   // veces la producción cargada: afuera se descarta

/** kg/h de la curva de referencia en T, pasando por (anclaT, anclaKgH). */
export function curvaProduccion(T, anclaT, anclaKgH) {
  const f = 1 + PROD_PENDIENTE_POR_C * (T - anclaT);
  return anclaKgH * Math.min(PROD_FACTOR_MAX, Math.max(PROD_FACTOR_MIN, f));
}
/** Temperatura media durante los tramos en marcha, ponderada por tiempo. cobertura = horas con dato ÷ horas en marcha. */
export function tempMediaMarcha(tramos, temp) {
  let num = 0, den = 0, con = 0;
  for (const tr of tramos || []) {
    if (tr.estado !== 'marcha') continue;
    for (let t = tr.desde; t < tr.hasta;) {
      const fin = Math.min(tr.hasta, Math.floor(t / H) * H + H);
      const dt = (fin - t) / H;
      den += dt;
      if (typeof temp === 'function') {
        const T = temp(t);
        if (T != null && Number.isFinite(T)) { num += T * dt; con += dt; }
      }
      t = fin;
    }
  }
  return { t: con > 0 ? num / con : null, horas: den, cobertura: den > 0 ? con / den : 0 };
}
function ventasIntervalo(ventas, a, b) {
  let kg = 0, desconocidas = 0;
  for (const v of ventas) {
    if (v.fecha_ms == null || v.fecha_ms < a || v.fecha_ms >= b || !esComercial(v)) continue;
    if (v.kg_origen === 'maquina') kg += v.kg > 0 ? v.kg : 0;
    else desconocidas++;
  }
  return { kg, desconocidas };
}
function cerrarMedicion(params, m) {
  const base = params.produccion_kg_h;
  let descartada = false, motivo = '';
  if (!(m.kgH > 0) || !Number.isFinite(m.kgH)) { descartada = true; motivo = 'no da una producción'; }
  else if (base > 0) {
    const r = m.kgH / base;
    if (r < PROD_RANGO_MIN || r > PROD_RANGO_MAX) { descartada = true; motivo = 'muy lejos de la producción cargada'; }
  }
  return { ...m, descartada, motivo };
}
/** Mediciones de kg/h con su temperatura: llenados desde vacío e intervalos entre avisos con ventas conocidas.
 *  Cada una es un balance cerrado (se sabe el hielo al empezar y al terminar). No usa la tabla: no hay círculo.
 *  extra.estado: lectura actual de la máquina, igual que en stockHielo. */
export function medicionesProduccion(params, eventos, ventas, ahora = Date.now(), temp = null, extra = {}) {
  const out = [], Ckg = params.capacidad_kg;
  const ll = llenados(eventos, -Infinity, ahora + 1).completos.map(c => {
    const p = produccion(eventos, c.desde, c.hasta, c.hasta, extra);
    return { ...c, marcha: Math.min(c.marcha, p.tot.marcha), tramos: p.tramos };
  }).filter(c => c.marcha > PROD_MEDICION_MIN_MS);
  for (const c of ll) {
    const vend = ventas.filter(v => esKgMaquina(v) && v.fecha_ms >= c.desde && v.fecha_ms <= c.hasta).reduce((s, v) => s + v.kg, 0);
    const horas = c.marcha / H;
    const tm = tempMediaMarcha(c.tramos, temp);
    out.push(cerrarMedicion(params, {
      fuente: 'llenado', desde: c.desde, hasta: c.hasta, horas, kgH: (Ckg + vend + derretidoEntre(params, temp, c.desde, c.hasta)) / horas,
      t: tm.cobertura >= PROD_COB_MIN ? tm.t : null, cobertura: tm.cobertura,
    }));
  }
  const { avisos } = avisosDeposito(params, eventos, ahora, extra.estado || null, extra);
  for (let i = 0; i < avisos.length - 1; i++) {
    const a = avisos[i], b = avisos[i + 1];
    if (!(b.ms > a.ms) || (a.tipo === 'vacio' && b.tipo === 'vacio')) continue;
    // el vacío → lleno ya está en los llenados (con el arranque real de «fabricando»); no contarlo dos veces
    if (a.tipo === 'vacio' && b.tipo === 'lleno' && ll.some(c => Math.abs(c.hasta - b.ms) <= DEDUP_AVISOS_MS && c.desde >= a.ms - DEDUP_AVISOS_MS)) continue;
    const vi = ventasIntervalo(ventas, a.ms, b.ms);
    if (vi.desconocidas) continue;
    const p = produccion(eventos, a.ms, b.ms, b.ms, extra);
    if (p.tot.marcha <= PROD_MEDICION_MIN_MS) continue;
    const producido = (b.tipo === 'lleno' ? Ckg : 0) - (a.tipo === 'lleno' ? Ckg : 0) + vi.kg + derretidoEntre(params, temp, a.ms, b.ms);
    if (!(producido > 0)) continue;
    const horas = p.tot.marcha / H, tm = tempMediaMarcha(p.tramos, temp);
    out.push(cerrarMedicion(params, {
      fuente: 'intervalo', desde: a.ms, hasta: b.ms, horas, kgH: producido / horas, tramoAvisos: a.tipo + '-' + b.tipo,
      t: tm.cobertura >= PROD_COB_MIN ? tm.t : null, cobertura: tm.cobertura,
    }));
  }
  return out;
}
/** Tabla de kg/h por tramo de 5 °C. origen: 'medido' o 'estimado' (detalle: interpolado o curva). */
export function tablaProduccion(params, mediciones) {
  const lista = Array.isArray(mediciones) ? mediciones : [];
  const bandas = [];
  for (let desde = PROD_T_DESDE; desde < PROD_T_HASTA; desde += PROD_T_PASO)
    bandas.push({ desde, hasta: desde + PROD_T_PASO, centro: desde + PROD_T_PASO / 2, kgH: null, n: 0, horas: 0, tMedia: null, origen: 'estimado', detalle: 'sin datos · estimado' });
  const utiles = lista.filter(m => m && !m.descartada && m.t != null && Number.isFinite(m.t) && m.kgH > 0 && m.horas > 0);
  for (const m of utiles) {
    let i = Math.floor((m.t - PROD_T_DESDE) / PROD_T_PASO);
    if (i < 0) i = 0;
    if (i >= bandas.length) i = bandas.length - 1;
    const b = bandas[i];
    b.n++; b.horas += m.horas;
    b._kg = (b._kg || 0) + m.kgH * m.horas;
    b._t = (b._t || 0) + m.t * m.horas;
  }
  for (const b of bandas) if (b.n) {
    b.kgH = b._kg / b.horas; b.tMedia = b._t / b.horas; b.origen = 'medido'; b.detalle = 'medido';
    delete b._kg; delete b._t;
  }
  const medidos = bandas.filter(b => b.origen === 'medido');
  const cargado = Number.isFinite(params.produccion_kg_h) ? params.produccion_kg_h : (Number(params.produccion_kg_dia) || 0) / 24;
  for (const b of bandas) {
    if (b.origen === 'medido') continue;
    const izq = medidos.filter(m => m.centro < b.centro).pop();
    const der = medidos.find(m => m.centro > b.centro);
    if (izq && der) {
      const t0 = izq.tMedia, t1 = der.tMedia, span = t1 - t0;
      const u = span ? Math.min(1, Math.max(0, (b.centro - t0) / span)) : 0.5;
      b.kgH = izq.kgH + (der.kgH - izq.kgH) * u;
      b.detalle = 'sin datos · interpolado';
    } else if (izq || der) {
      const a = izq || der;
      b.kgH = curvaProduccion(b.centro, a.tMedia, a.kgH);
    } else b.kgH = curvaProduccion(b.centro, PROD_REF_C, cargado);
    if (!(b.kgH > 0)) b.kgH = Math.max(0, cargado);
  }
  const de = f => utiles.filter(m => m.fuente === f).length;
  return { bandas, paso: PROD_T_PASO, refC: PROD_REF_C, pendiente: PROD_PENDIENTE_POR_C, cargadoKgH: cargado,
    mediciones: lista.length, usadas: utiles.length, llenados: de('llenado'), intervalos: de('intervalo'),
    sinTemp: lista.filter(m => m && !m.descartada && !(m.t != null && Number.isFinite(m.t))).length,
    descartadas: lista.filter(m => m && m.descartada).length };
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
  const b = bandaProduccion(tabla, temp(ms));
  return b && b.kgH > 0 ? b.kgH : base;
}

export function stockHielo(params, eventos, ventas, desde, hasta, ahora = Date.now(), estado = null, temp = null, extra = {}) {
  const C = params.capacidad_kg, conTemp = usaTemperatura(params, temp);
  const tabla = extra.tablaProduccion || null;
  const cortaHora = conTemp || (!!tabla && typeof temp === 'function');
  const { avisos, hist } = avisosDeposito(params, eventos, ahora, estado, extra);
  const fin = Math.min(hasta, ahora);
  const vacio = { params, sinAncla: true, serie: [], correcciones: [], actual: null, ancla: null, balance: null };
  if (!avisos.length) return vacio;
  const previas = avisos.filter(a => a.ms <= desde);
  const ini = previas.length ? previas[previas.length - 1] : avisos[0];
  const prod = produccion(eventos, ini.ms, ahora + 1, ahora + 1, { estados: extra.estados, cortes: extra.cortes });
  // puntos donde cambia algo, en orden: cambio de marcha/parada, venta, aviso, falta hielo
  const pts = [];
  for (const t of prod.tramos) pts.push({ ms: t.desde, tipo: 'tramo', estado: t.estado });
  for (const v of ventas) if (esKgMaquina(v) && v.fecha_ms > ini.ms && v.fecha_ms <= ahora) pts.push({ ms: v.fecha_ms, tipo: 'venta', kg: v.kg });
  for (const a of avisos) if (a.ms > ini.ms) pts.push({ ...a, tipo: 'ancla', ancla: a.tipo });
  for (const e of hist) if (e.ms > ini.ms) pts.push({ ms: e.ms, tipo: 'falta', on: e.falta });
  if (cortaHora) for (let x = Math.floor(ini.ms / H) * H + H; x < ahora; x += H) pts.push({ ms: x, tipo: 'hora' });   // temperatura y producción cambian cada hora
  pts.push({ ms: ahora, tipo: 'fin' });
  const orden = { tramo: 0, falta: 1 };
  pts.sort((a, b) => a.ms - b.ms || (orden[a.tipo] ?? 2) - (orden[b.tipo] ?? 2));
  // s = stock mostrado (entre 0 y la capacidad) · libre = el mismo balance sin topes: con él se mide el error en cada aviso
  // (si no, al tocar el tope el modelo parecería acertar siempre)
  let t = ini.ms, s = ini.kg, libre = ini.kg, est = 'sin_dato', ancla = ini;
  let falta = (() => { let f = false; for (const e of hist) { if (e.ms > ini.ms) break; f = e.falta; } return f; })();
  let bal = { producido: 0, derretido: 0, vendido: 0, horasMarcha: 0, ventas: 0 };
  const serie = [{ ms: t, kg: s }], correcciones = [];
  const avanzar = hasta2 => {
    if (hasta2 <= t) return;
    // mientras la máquina dice «Falta hielo» el depósito está en 0: no suma lo fabricado ni resta derretimiento.
    // «Depósito lleno» es el 100 % en el momento del aviso (ancla); después, parada, corre el derretimiento por temperatura.
    if (falta) { s = libre = 0; t = hasta2; serie.push({ ms: t, kg: s }); return; }
    const M = derretimientoEn(params, temp, t);                    // constante en el tramo: los tramos no cruzan el cambio de hora
    const P = produccionEn(tabla, temp, t, params);
    const r = (est === 'marcha' ? P : 0) - M, dt = (hasta2 - t) / H;
    const prodKg = est === 'marcha' ? P * dt : 0;
    bal.producido += prodKg; bal.derretido += M * dt; if (est === 'marcha') bal.horasMarcha += dt;
    // sin hielo no hay nada que derretir: el derretimiento no lo lleva por debajo de 0 (las ventas sí, y eso es un error del modelo)
    libre = r >= 0 ? libre + r * dt : Math.max(Math.min(libre, 0), libre + r * dt);
    let nuevo = s + r * dt;
    if (nuevo > C && r > 0) { serie.push({ ms: t + (C - s) / r * H, kg: C }); nuevo = C; }       // el modelo llega a lleno antes que la máquina
    else if (nuevo < 0 && r < 0) { serie.push({ ms: t + (s / -r) * H, kg: 0 }); nuevo = 0; }
    s = Math.min(C, Math.max(0, nuevo)); t = hasta2; serie.push({ ms: t, kg: s });
  };
  for (const p of pts) {
    avanzar(p.ms);
    if (p.tipo === 'tramo') est = p.estado;
    else if (p.tipo === 'falta') { falta = p.on; if (falta) { s = libre = 0; serie.push({ ms: p.ms, kg: 0 }); } }
    else if (p.tipo === 'venta') { s = Math.max(0, s - p.kg); libre -= p.kg; bal.vendido += p.kg; bal.ventas++; serie.push({ ms: p.ms, kg: s }); }
    else if (p.tipo === 'ancla') {
      if (!(p.origen === 'estado' && Math.abs(libre - p.kg) < 1e-9)) correcciones.push({ ms: p.ms, tipo: p.ancla, origen: p.origen, modelado: libre, mostrado: s, real: p.kg, error: libre - p.kg, horas: (p.ms - ancla.ms) / H });
      s = p.kg; libre = p.kg; ancla = { ms: p.ms, kg: p.kg, tipo: p.ancla, origen: p.origen }; bal = { producido: 0, derretido: 0, vendido: 0, horasMarcha: 0, ventas: 0 }; serie.push({ ms: p.ms, kg: s });
    }
  }
  // margen aproximado: crece con lo fabricado y lo derretido desde el último aviso (las ventas se pesan, son exactas)
  const margen = Math.min(C / 2, 0.15 * bal.producido + 0.3 * bal.derretido);
  const enPeriodo = serie.filter(p => p.ms >= desde && p.ms <= fin);
  const inicio = stockEn(serie, desde);
  if (inicio != null && desde >= serie[0].ms) enPeriodo.unshift({ ms: desde, kg: inicio });
  if (fin < ahora && enPeriodo.length) enPeriodo.push({ ms: fin, kg: stockEn(serie, fin) });
  return { params, sinAncla: false, serie: enPeriodo, serieCompleta: serie, tramos: prod.tramos,
    correcciones: correcciones.filter(c => c.ms >= desde && c.ms <= fin),
    actual: { kg: s, pct: C ? s / C : null, margen: falta ? 0 : margen, ms: ahora, estado: est, falta, derretimiento_kg_h: derretimientoEn(params, temp, ahora) },
    ancla, balance: bal, conTemp, conTabla: !!(tabla && typeof temp === 'function') };
}
/** Stock en un momento, interpolando la serie (null si es antes del primer punto). */
export function stockEn(serie, ms) {
  if (!serie.length || ms < serie[0].ms) return null;
  let k = 0;
  while (k + 1 < serie.length && serie[k + 1].ms <= ms) k++;
  const a = serie[k], b = serie[k + 1];
  if (!b || b.ms === a.ms) return a.kg;
  return a.kg + (b.kg - a.kg) * (ms - a.ms) / (b.ms - a.ms);
}
/** Producción por hora según los llenados desde vacío: (capacidad + vendido + derretido durante el llenado) ÷ horas fabricando. */
export function produccionSegunDatos(params, eventos, ventas, ahora = Date.now(), temp = null, extra = {}) {
  // horas fabricando de cada llenado: sin las pausas por falla ni el tiempo sin conexión (desenchufada)
  const ll = llenados(eventos, -Infinity, ahora + 1).completos
    .map(c => ({ ...c, marcha: Math.min(c.marcha, produccion(eventos, c.desde, c.hasta, c.hasta, extra).tot.marcha) }))
    .filter(c => c.marcha > 30 * 60000);
  if (!ll.length) return null;
  const xs = ll.map(c => {
    const vend = ventas.filter(v => esKgMaquina(v) && v.fecha_ms >= c.desde && v.fecha_ms <= c.hasta).reduce((s, v) => s + v.kg, 0);
    return (params.capacidad_kg + vend + derretidoEntre(params, temp, c.desde, c.hasta)) / (c.marcha / H);
  });
  const kgH = xs.reduce((a, b) => a + b, 0) / xs.length;
  return { kgH, kgDia: kgH * 24, llenados: ll.length, ultimo: ll[ll.length - 1] };
}
/** Ritmo de venta (kg y bolsas por hora y por día) de los últimos `dias` días. */
export function ritmoHielo(ventas, ahora = Date.now(), dias = 7) {
  const vs = ventas.filter(v => esKgMaquina(v) && v.fecha_ms > ahora - dias * DIA && v.fecha_ms <= ahora);
  const kg = vs.reduce((s, v) => s + v.kg, 0), bolsas = vs.reduce((s, v) => s + (v.bolsas || 0), 0);
  return { dias, ventas: vs.length, kg, kgH: kg / (dias * 24), kgDia: kg / dias, bolsasDia: bolsas / dias };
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
  const vs = ventas.filter(v => !v.prueba && esKgMaquina(v) && Number(v.bolsas) > 0 && v.fecha_ms > ahora - dias * DIA && v.fecha_ms <= ahora);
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

// ---------- reconexiones de la placa (aviso "online" a la nube de Pukui, guardado en vending_estados) ----------
export const esReconexion = e => !!e && e.origen === 'reconexion';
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
export function datosConexionMaquina(m) { return m?.hielo?.conexion || (esHieloPropia(m) ? m.tec : null) || null; }
export function estadoConexionMaquina(m, ahora) {
  const t = datosConexionMaquina(m);
  const c = estadoConexionDe(t, ahora);
  // el servidor la está buscando pero la placa nunca contestó (apagada, sin internet o MCN mal cargado)
  if (c.clave === 'sin_datos' && t && t.ultimo_contacto_ms == null && t.servidor_visto_ms && ahora - t.servidor_visto_ms <= Math.max(SERVIDOR_VIEJO_MS, (t.servidor_cada_s || 0) * 2000 + 60000))
    return { clave: 'fuera', txt: 'Todavía no respondió' };
  return c;
}
export const sistemaCobro = m => /point/i.test(m?.modelo || '') ? 'Point Smart' : /esp32|qr/i.test(m?.modelo || '') ? 'QR del ESP32' : m?.tec?.terminal_id ? 'Point Smart' : 'QR del ESP32';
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
export const ACTIVIDAD_QUE = { pidio_qr: 'pidieron un QR en la pantalla', tomo_pulsos: 'la máquina tomó los pulsos', confirmo_pulsos: 'la máquina confirmó los pulsos', estado: 'la máquina cambió de estado' };
export function ultimaActividad(maq, ahora) { return ultimaActividadDe(maq && maq.tec, ahora); }
// Máquina de hielo que además cobra con una pantalla QR de la flota (fire-NNN): el estado de ese QR lo escribe
// el sincronizador en "cobro" ({ sistema, equipo, ultima_actividad_ms, ultima_actividad_que }), porque "tec" es de la placa.
export const cobroQrHielo = m => esHieloPropia(m) && m.cobro && m.cobro.equipo ? m.cobro : null;
export function ultimaActividadDe(t, ahora) {
  if (!t || t.ultimo_contacto_ms != null || !t.ultima_actividad_ms) return null;
  const hace = Math.max(0, ahora - t.ultima_actividad_ms);
  return { ms: t.ultima_actividad_ms, hace, txt: 'Última actividad hace ' + duracionTxt(hace), que: ACTIVIDAD_QUE[t.ultima_actividad_que] || '' };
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
  { k: 'pago_sin_entrega', txt: 'Pago cobrado sin pulsos confirmados', para: 'cobro' },
  { k: 'maquina_conexion', txt: 'La máquina se queda sin conexión', ayuda: 'más de 15 min, y cuando vuelve', para: 'hielo' },
  { k: 'maquina_falla', txt: 'La máquina avisa una falla o una protección', para: 'hielo' },
  { k: 'stock_bajo', txt: 'Poco hielo en el depósito', ayuda: 'según la solapa Stock', para: 'hielo' },
  { k: 'bolsas_bajas', txt: 'Pocas bolsas en la máquina', ayuda: 'según el aviso de bolsas de la máquina (solapa Stock)', para: 'hielo' },
];
export function eventosNotif(m) {
  return EVENTOS_NOTIF.filter(e => e.para === 'todas' || (e.para === 'cobro' && tieneCobroAparte(m)) || (e.para === 'hielo' && esHielo(m)));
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