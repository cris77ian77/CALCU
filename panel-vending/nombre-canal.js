// Nombre de producto de un canal de la máquina de hielo.
// canales[]: { canal, seleccion, cantidad (kg), precio, peso_ad }
// seleccion 1 = bolsa, 2 = granel. Con 0 la placa vende a granel si el canal tiene un producto cargado: los 3 y 4 de las
// ICE-450 (5 y 7 kg) vienen así y la máquina los vende (28/12/2026). Los que nadie cargó traen 0,10 kg y $1: esos están sin uso.
// No inventa kilos ni el tipo: si falta uno de los dos, no arma el nombre.

function numeroCanal(canal) {
  if (canal == null || String(canal).trim() === '') return null;
  const n = Number(canal);
  if (!Number.isInteger(n) || n < 1) return null;
  return n;
}

// Kilos guardados, con coma decimal y sin ceros de más. null si no hay un número.
function textoKg(cantidad) {
  if (cantidad == null) return null;
  const s = String(cantidad).trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const [ent, dec] = (Math.round(n * 100) / 100).toFixed(2).split('.');
  const miles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (dec === '00') return miles;
  if (dec[1] === '0') return miles + ',' + dec[0];
  return miles + ',' + dec;
}

function sufijoTipo(tipo) {
  const t = typeof tipo === 'string' ? tipo.trim().toLowerCase() : tipo;
  if (t === 1 || t === '1' || t === 'bolsa') return 'embolsado';
  if (t === 2 || t === '2' || t === 'granel') return 'a granel';
  return null;
}

// Hace falta el peso Y el tipo. Con uno solo no se arma el nombre.
function nombreDe(kg, tipo) {
  const kilos = textoKg(kg);
  const sufijo = sufijoTipo(tipo);
  if (kilos == null || !sufijo) return null;
  return kilos + ' kg ' + sufijo;
}

// Tipo de venta de un canal: 1 = bolsa, 2 = granel, 0 = sin uso.
export function tipoCanal(c) {
  const sel = Number(c?.seleccion), n = x => Number(String(x ?? '').trim().replace(',', '.'));
  if (sel > 0) return sel;
  return c && c.seleccion != null && n(c.cantidad) >= 0.5 && n(c.precio) > 1 ? 2 : 0;
}

function canalesDe(maquina) {
  const cf = maquina?.hielo?.config;
  if (!cf || !Array.isArray(cf.canales)) return [];
  const ph1 = Array.isArray(cf.ph1) ? cf.ph1 : [];
  return cf.canales.map((c, i) => ({ ...c, seleccion: c.seleccion ?? ph1[i] }));
}

function canalDe(maquina, n) {
  return canalesDe(maquina).find(c => Number(c.canal) === n) || null;
}

// Kg y tipo guardados en la venta, o si no están, en el registro de la máquina.
// No mezcla un campo de la venta con otro de la configuración.
function nombreHistorico(origen) {
  if (!origen || typeof origen !== 'object') return null;
  const propio = nombreDe(origen.kg, origen.tipo_venta);
  if (propio) return propio;
  const reg = origen.registro_maquina;
  return reg ? nombreDe(reg.kg, reg.tipo_venta) : null;
}

// nombreCanal(maquina, canal) usa la configuración actual.
// Con una venta o un registro, prefiere los kg y el tipo guardados ahí.
// Con origen 'tecnico' deja el botón físico: "4 kg embolsado (canal 2)" o "Canal N · sin uso".
// Si no hay datos, "Canal N".
export function nombreCanal(maquina, canal, origen) {
  const tecnico = origen === 'tecnico';
  const n = numeroCanal(canal);
  if (!tecnico) {
    const hist = nombreHistorico(origen);
    if (hist) return hist;
  }
  const c = n == null ? null : canalDe(maquina, n);
  if (tecnico && c && c.seleccion != null && tipoCanal(c) === 0) return 'Canal ' + n + ' · sin uso';
  if (c && tipoCanal(c) > 0) {
    const nom = nombreDe(c.cantidad, tipoCanal(c));
    if (nom) return tecnico ? nom + ' (canal ' + n + ')' : nom;
  }
  return n == null ? '' : 'Canal ' + n;
}

// Kilos del producto vendido: la balanza puede anotar 2,96 y el producto es el de 3 kg.
function kilosProducto(maquina, v) {
  const kg = Number(v?.kg);
  if (v?.kg == null || !Number.isFinite(kg)) return null;
  if (v.kg_origen === 'maquina' && v.canal != null) {
    const c = canalDe(maquina, numeroCanal(v.canal)), nom = Number(String(c?.cantidad ?? '').replace(',', '.'));
    if (c && tipoCanal(c) > 0 && nom > 0 && Math.abs(kg - nom) <= nom * 0.12) return nom;
  }
  return kg >= 1 && Math.abs(kg - Math.round(kg)) <= 0.35 ? Math.round(kg) : kg;
}

// Un solo nombre por producto, cobre como cobre: el QR lo anota «4 kg · En bolsa» y la máquina «Hielo en bolsa · Canal 2».
// Si la venta no dice bolsa o granel, se toma del canal de esa máquina con los mismos kilos. Sin datos, queda el nombre que trajo.
export function nombreProducto(maquina, v) {
  if (!v) return '';
  const kg = kilosProducto(maquina, v);
  let tipo = v.tipo_venta;
  if (!sufijoTipo(tipo)) tipo = /granel/i.test(v.producto_detalle || '') ? 'granel' : /bolsa/i.test(v.producto_detalle || '') ? 'bolsa' : null;
  if (!tipo && kg != null) tipo = tipoCanal(canalesDe(maquina).find(c => tipoCanal(c) > 0 && Number(String(c.cantidad).replace(',', '.')) === kg)) || null;
  return nombreDe(kg == null ? null : String(Math.round(kg * 100) / 100), tipo) || [v.producto, v.producto_detalle].filter(Boolean).join(' · ') || 'Sin dato';
}
