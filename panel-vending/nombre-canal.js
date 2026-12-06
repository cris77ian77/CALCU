// Nombre de producto de un canal de la máquina de hielo.
// canales[]: { canal, seleccion, cantidad (kg), precio, peso_ad }
// seleccion 0 = sin uso, 1 = bolsa, 2 = granel.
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
  if (tecnico && c && Number(c.seleccion) === 0) return 'Canal ' + n + ' · sin uso';
  if (c && Number(c.seleccion) > 0) {
    const nom = nombreDe(c.cantidad, Number(c.seleccion));
    if (nom) return tecnico ? nom + ' (canal ' + n + ')' : nom;
  }
  return n == null ? '' : 'Canal ' + n;
}
