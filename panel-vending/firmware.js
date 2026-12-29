// Catálogo de programas y órdenes de OTA de las pantallas ESP32 (17/12/2026).
// Lógica pura: la usan el panel (para mostrar y armar la orden) y el servicio polair_firmware de Hetzner
// (para volver a validar todo antes de aceptar una orden). Nada de esto habla con Firestore.
//
// Separación de datos (pedido de Codex, docs/ota-flota-panel.md):
//   aplicación (programa) → versión publicada (nombre visible, funciones) → compilación (placa, revisión, firma,
//   pantallas compatibles) → orden por pantalla. Cada documento del catálogo es UNA compilación de una versión.

export const COL = {
  catalogo: 'vending_firmware_catalogo',   // lo escribe solo el servidor, después de verificar firma, hash y tamaño
  altas: 'vending_firmware_altas',         // pedidos del admin: dar de alta o retirar una compilación
  equipos: 'vending_firmware_equipos',     // ficha de cada pantalla: lo que la placa confirmó (lo escribe el servidor)
  ordenes: 'vending_firmware_ordenes',     // una orden por pantalla; el admin la crea o la cancela, el resto lo mueve el servidor
  anteriores: 'vending_firmware_anteriores', // versiones viejas guardadas en el servidor (recuperación por USB o historial): no se instalan por OTA
};

// Estados de la orden. 'cancelada' y 'rechazada' no son de la placa: las pone el admin o el servidor.
export const ESTADOS_ORDEN = {
  pendiente: { txt: 'Pendiente', cls: 'h-aviso', fin: false },
  esperando_conexion: { txt: 'Esperando conexión', cls: 'h-aviso', fin: false },
  esperando_fin_venta: { txt: 'Esperando fin de venta', cls: 'h-aviso', fin: false },
  descargando: { txt: 'Descargando', cls: 'h-info', fin: false },
  verificando_arranque: { txt: 'Verificando arranque', cls: 'h-info', fin: false },
  instalada: { txt: 'Instalada', cls: 'h-ok', fin: true },
  fallo: { txt: 'Falló', cls: 'h-falla', fin: true },
  volvio_anterior: { txt: 'Volvió a la anterior', cls: 'h-falla', fin: true },
  cancelada: { txt: 'Cancelada', cls: 'h-sin', fin: true },
  rechazada: { txt: 'Rechazada por el servidor', cls: 'h-falla', fin: true },
};
// Se puede cancelar mientras la placa no empezó a instalar.
export const CANCELABLES = ['pendiente', 'esperando_conexion', 'esperando_fin_venta'];
export const puedeCancelar = o => !!o && CANCELABLES.includes(o.estado);
export const ordenAbierta = o => !!o && ESTADOS_ORDEN[o.estado] && !ESTADOS_ORDEN[o.estado].fin;

// Cómo se instala una compilación.
//   legacy-manual: el piloto busca la actualización desde «Buscar actualización» en el menú de la pantalla.
//   remota: la pantalla consulta su orden al servidor (necesita la versión puente del firmware).
export const ASIGNACION = {
  'legacy-manual': { txt: 'Manual desde la pantalla', remota: false,
    ayuda: 'Se instala desde «Buscar actualización» en el menú de la pantalla. El envío desde el panel se habilita con la versión puente.' },
  remota: { txt: 'Desde el panel', remota: true, ayuda: 'La pantalla toma la orden sola cuando se conecta.' },
};

// Versiones anteriores guardadas (índice de Codex en /opt/polair-firmware/respaldos/programas-anteriores).
export const CLASE_ANTERIOR = {
  'recuperacion-usb': 'Recuperación por USB (programa completo con arranque)',
  'imagen-aplicacion': 'Imagen de la aplicación (historial)',
  'base-ota-piloto': 'Base firmada del piloto OTA (banco y recuperación)',
};
// Ordena de la más nueva a la más vieja por número de versión (1.3.0-beta.6 > 1.3.0-beta.1 > 1.2.0 > 1.1 > 1.0 estable).
export function ordenarAnteriores(xs) {
  const clave = v => String(v || '').match(/\d+/g)?.map(Number) || [];
  return [...(xs || [])].sort((a, b) => {
    if (a.programa !== b.programa) return String(a.programa).localeCompare(String(b.programa));
    const x = clave(a.version), y = clave(b.version);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? -1) !== (y[i] ?? -1)) return (y[i] ?? -1) - (x[i] ?? -1);
    return 0;
  });
}

// Estado de alta de una compilación en el catálogo.
export function estadoAlta(c) {
  if (!c) return { txt: 'No está', cls: 'h-falla' };
  if (c.verificacion && c.verificacion.ok === false) return { txt: 'No pasó la verificación', cls: 'h-falla' };
  if (c.retirada) return { txt: 'Retirada', cls: 'h-sin' };
  if (c.disponible) return { txt: 'Disponible', cls: 'h-ok' };
  return { txt: 'Sin dar de alta', cls: 'h-aviso' };
}

// Id del documento: una compilación concreta de una versión de un programa. Firestore no admite '/'.
export function idPaquete(carpeta, version, build) {
  return [carpeta, version, build].map(x => String(x || '').trim().replace(/[\/\s]+/g, '-')).join('__');
}

// Catálogo agrupado: programa → versión → compilaciones. Distingue la versión de la aplicación
// (la misma para toda la flota) de la compilación y las pantallas con las que es compatible.
export function agruparCatalogo(docs) {
  const progs = new Map();
  for (const c of docs || []) {
    const p = progs.get(c.aplicacion) || { aplicacion: c.aplicacion, versiones: new Map() };
    const v = p.versiones.get(c.version) || { version: c.version, nombre: c.nombre, funciones: c.funciones || [], publicada_ms: c.publicada_ms || null, compilaciones: [] };
    v.compilaciones.push(c);
    if (c.publicada_ms && (!v.publicada_ms || c.publicada_ms < v.publicada_ms)) v.publicada_ms = c.publicada_ms;
    p.versiones.set(c.version, v);
    progs.set(c.aplicacion, p);
  }
  return [...progs.values()].map(p => ({
    aplicacion: p.aplicacion,
    versiones: [...p.versiones.values()].sort((a, b) => (b.publicada_ms || 0) - (a.publicada_ms || 0))
      .map(v => ({ ...v, compilaciones: v.compilaciones.sort((a, b) => (b.compilacion?.release || 0) - (a.compilacion?.release || 0)) })),
  }));
}

// Por qué una compilación NO se puede mandar a una pantalla (null = se puede).
// La usa el panel para habilitar el botón y el servidor para aceptar o rechazar la orden.
export function motivoNoCompatible(paquete, equipo, ficha) {
  if (!paquete) return 'El programa no está en el catálogo.';
  if (paquete.verificacion && paquete.verificacion.ok === false) return 'El programa no pasó la verificación de firma, tamaño y hash.';
  if (paquete.retirada) return 'El programa fue retirado del catálogo.';
  if (!paquete.disponible) return 'El programa todavía no se dio de alta.';
  const b = paquete.compilacion || {};
  if (!(b.equipos || []).includes(equipo)) return `Esta compilación no está firmada para la pantalla ${equipo}.`;
  if (ficha?.placa && b.placa && ficha.placa !== b.placa) return `Es para otra placa (${b.placa}).`;
  const asig = ASIGNACION[b.asignacion] || ASIGNACION['legacy-manual'];
  if (!asig.remota) return asig.ayuda;
  const actual = Number(ficha?.confirmado?.release);
  if (actual && Number(b.release) <= actual) return `La pantalla ya tiene la revisión ${actual}; solo acepta revisiones mayores.`;
  return null;
}

// Compilaciones que se ofrecen para una pantalla (incluye las que solo se instalan a mano, con su motivo).
export function compilacionesPara(docs, equipo, ficha) {
  return (docs || [])
    .filter(c => c.disponible && !c.retirada && (c.compilacion?.equipos || []).includes(equipo))
    .map(c => ({ paquete: c, motivo: motivoNoCompatible(c, equipo, ficha) }))
    .sort((a, b) => (b.paquete.compilacion?.release || 0) - (a.paquete.compilacion?.release || 0));
}

// Ficha viva de vending_firmware_equipos: Map (el panel) o lista.
function listaEquipos(equipos) {
  if (!equipos) return [];
  if (typeof equipos.values === 'function') return [...equipos.values()];
  return [];
}
// Pantalla ESP32 vinculada a una máquina. Primero el equipo que la máquina dice que cobra
// (m.cobro.equipo: la 07 / fire-002 y cualquier otra), si no la lista fija por maquina_id
// (la 03 / VENDING-1 / fire-001 y la 07), si no una ficha viva con ese maquina_id.
// Se completa con lo que la placa informó (conexión y programa confirmado).
export function pantallaDeMaquina(m, pantallas, equipos) {
  if (!m || !m.id) return null;
  const lista = Array.isArray(pantallas) ? pantallas : [];
  const vivas = listaEquipos(equipos);
  const porMaquina = lista.find(p => p && p.maquina_id === m.id) || null;
  const vivaPorMaquina = vivas.find(e => e && e.maquina_id === m.id) || null;
  const equipoCobro = m.cobro && m.cobro.equipo ? String(m.cobro.equipo).trim() : '';
  const equipo = equipoCobro || porMaquina?.equipo || vivaPorMaquina?.equipo || vivaPorMaquina?.id || '';
  if (!equipo) return null;
  const estatica = lista.find(p => p && p.equipo === equipo) || porMaquina || {};
  const viva = vivas.find(e => e && (e.id === equipo || e.equipo === equipo)) || (!equipoCobro ? vivaPorMaquina : null) || {};
  return {
    ...estatica,
    ...viva,
    equipo,
    id: viva.id || equipo,
    maquina_id: viva.maquina_id || estatica.maquina_id || m.id,
  };
}
// Lo que se muestra como programa: lo que confirmó la placa, o los campos cargados a mano si no hay confirmado.
export function programaDeMaquina(m, ficha) {
  const c = ficha && ficha.confirmado;
  if (c && (c.programa || c.version)) {
    return { origen: 'confirmado', programa: c.programa || '', version: c.version || '', release: c.release ?? null, ms: c.ms ?? null, fecha: '' };
  }
  return { origen: 'manual', programa: (m && m.programa) || '', version: (m && m.version) || '', release: null, ms: null, fecha: (m && m.version_fecha) || '' };
}
// Texto ya armado. fechaDeMs convierte confirmado.ms (número o Timestamp) a la fecha del panel; si no se pasa, no hay fecha.
export function textoProgramaVisible(m, ficha, fechaDeMs) {
  const p = programaDeMaquina(m, ficha);
  const ver = !p.version ? '' : (/^\d/.test(String(p.version)) ? 'v' : '') + p.version;
  let nota = '';
  if (p.origen === 'confirmado') {
    const ms = p.ms;
    const fecha = ms != null && typeof fechaDeMs === 'function' ? (fechaDeMs(ms) || '') : '';
    nota = [p.release != null ? 'revisión ' + p.release : '', fecha].filter(Boolean).join(' · ');
  } else nota = p.fecha || '';
  return { ...p, ver, nota, visible: !!(p.programa || p.version || nota) };
}
// El fabricante es el rol admin. La demo del panel también lo muestra, salvo la vista del dueño y la vista simple.
export function veProgramaMaquina({ rol, simple, demo, demoDueno } = {}) {
  if (simple) return false;
  if (rol === 'admin') return true;
  return rol === 'demo' && !!demo && !demoDueno;
}

// Ficha de una pantalla: versión confirmada por la placa, la pedida y su orden en curso.
export function fichaPantalla(ficha, ordenes, catalogo) {
  const mias = (ordenes || []).filter(o => o.equipo === ficha.equipo).sort((a, b) => (b.creado_ms || 0) - (a.creado_ms || 0));
  const abierta = mias.find(ordenAbierta) || null;
  const pedida = abierta ? (catalogo || []).find(c => c.id === abierta.paquete) || null : null;
  const c = ficha.confirmado;
  return {
    ...ficha,
    confirmadoTxt: c && c.version ? `${c.programa || ''} ${c.version} · revisión ${c.release ?? '?'}`.trim() : 'Versión sin confirmar',
    sinConfirmar: !(c && c.version),
    orden: abierta,
    pedida,
    ordenes: mias,
  };
}

// Valida lo que el admin quiere crear: misma regla que aplican Firestore y el servidor.
export function validarNuevaOrden({ equipo, paquete, ficha, ordenes }) {
  if (!equipo) return 'Falta la pantalla.';
  if ((ordenes || []).some(o => o.equipo === equipo && ordenAbierta(o))) return 'Esa pantalla ya tiene una orden en curso. Cancelala primero.';
  return motivoNoCompatible(paquete, equipo, ficha);
}

// Pantallas conocidas (17/12/2026). La máquina del panel y la placa vienen de acá; lo instalado lo confirma la placa.
export const PANTALLAS = [
  { equipo: 'fire-001', firmware_id: 'VENDINGSOL01', maquina_id: 'VENDING-1', modelo: 'ICE-450-03', placa: 'waveshare-esp32-s3-touch-lcd-4-3b', placa_txt: 'Waveshare ESP32-S3 Touch LCD 4.3B' },
  { equipo: 'fire-002', firmware_id: 'fire-002', maquina_id: 'HIELO-ABF7F4CAC80596A2', modelo: 'ICE-450-07', placa: 'waveshare-esp32-s3-touch-lcd-4-3b', placa_txt: 'Waveshare ESP32-S3 Touch LCD 4.3B' },
  { equipo: 'esp-03', firmware_id: 'esp-03', maquina_id: 'VENDING-2', modelo: 'ICE-450-06', placa: 'waveshare-esp32-s3-touch-lcd-4-3b', placa_txt: 'Waveshare ESP32-S3 Touch LCD 4.3B' },
];

// Datos de muestra para la demo del panel (?demo=1). La versión real es la beta.7; la «puente» es de ejemplo.
export function demoFirmware(ahora) {
  const H = 3600000, D = 24 * H;
  const placa = 'waveshare-esp32-s3-touch-lcd-4-3b';
  const ver = { ok: true, firma: true, hash: true, tamano: true, manifiesto: true, ms: ahora - 2 * H };
  const catalogo = [
    { id: idPaquete('ota-y-qr-de-factura', '1.3.0-beta.7', 'waveshare-43b-piloto'), aplicacion: 'firmware-mantenimiento-pulsos', nombre: 'OTA y QR de factura',
      version: '1.3.0-beta.7', funciones: ['ota', 'qr-factura'], publicada_ms: ahora - 2 * D, disponible: true, alta_ms: ahora - 2 * D, alta_por: 'admin',
      compilacion: { id: 'waveshare-43b-piloto', placa, release: 7, sha256: '4fdce142904d1856c1d730e0fe8fcf805449486f0da61f57e2f2b40ac1c56922', tamano: 1918144,
        equipos: ['fire-001'], manifiesto_maquina: 'ice-450-03', asignacion: 'legacy-manual' }, verificacion: ver },
    { id: idPaquete('puente-ota-panel', '1.4.0-muestra', 'waveshare-43b-fire-001'), aplicacion: 'firmware-mantenimiento-pulsos', nombre: 'Puente OTA desde el panel (muestra)',
      version: '1.4.0-muestra', funciones: ['ota-remota', 'qr-factura'], publicada_ms: ahora - 6 * H, disponible: true, alta_ms: ahora - 5 * H, alta_por: 'admin',
      compilacion: { id: 'waveshare-43b-fire-001', placa, release: 8, sha256: 'a'.repeat(64), tamano: 1930240, equipos: ['fire-001'], manifiesto_maquina: 'ice-450-03', asignacion: 'remota' }, verificacion: ver },
    { id: idPaquete('puente-ota-panel', '1.4.0-muestra', 'waveshare-43b-fire-002'), aplicacion: 'firmware-mantenimiento-pulsos', nombre: 'Puente OTA desde el panel (muestra)',
      version: '1.4.0-muestra', funciones: ['ota-remota', 'qr-factura'], publicada_ms: ahora - 6 * H, disponible: false,
      compilacion: { id: 'waveshare-43b-fire-002', placa, release: 8, sha256: 'b'.repeat(64), tamano: 1930240, equipos: ['fire-002'], manifiesto_maquina: 'ice-450-07', asignacion: 'remota' }, verificacion: ver },
  ];
  const equipos = PANTALLAS.map(p => ({ ...p, id: p.equipo, confirmado: null, ultima_conexion_ms: p.equipo === 'fire-001' ? ahora - 4 * 60000 : ahora - 3 * H, historial: [] }));
  equipos[0].confirmado = { programa: 'firmware-mantenimiento-pulsos', version: '1.3.0-beta.6', release: 6, build_id: 'waveshare-43b-piloto', ms: ahora - 9 * D };
  equipos[0].cambio_ms = ahora - 9 * D;
  equipos[0].historial = [{ ms: ahora - 9 * D, programa: 'firmware-mantenimiento-pulsos', version: '1.3.0-beta.6', release: 6, build_id: 'waveshare-43b-piloto', orden: null }];
  const point = equipos.find(e => e.equipo === 'esp-03');          // la Point Smart de la muestra (DEMO-02)
  Object.assign(point, { maquina_id: 'DEMO-02', ultima_conexion_ms: ahora - 3 * 60000, cambio_ms: ahora - 5 * H,
    confirmado: { programa: 'firmware-point-smart', version: '1.3.0-beta.13', release: 13, build_id: 'muestra', ms: ahora - 3 * 60000 },
    historial: [{ ms: ahora - 5 * H, programa: 'firmware-point-smart', version: '1.3.0-beta.13', release: 13, build_id: 'muestra', orden: null }] });
  const ordenes = [
    { id: 'demo-orden-1', equipo: 'fire-001', maquina_id: 'VENDING-1', paquete: catalogo[1].id, estado: 'esperando_conexion', operador: 'admin@polair', creado_ms: ahora - 20 * 60000,
      pasos: [{ estado: 'pendiente', ms: ahora - 20 * 60000 }, { estado: 'esperando_conexion', ms: ahora - 19 * 60000 }] },
  ];
  const anteriores = [
    { id: 'vending-qr__1.3.0-beta.6__base-ota-piloto', programa: 'vending-qr', version: '1.3.0-beta.6', placa: 'ESP32-S3 Waveshare Touch LCD 4.3B', clase: 'base-ota-piloto', notas: 'Base firmada del piloto fire-001.', seleccionable_ota: false, verificado: true, archivos: [{ nombre: 'app-6.bin', ok: true }, { nombre: 'manifest.json', ok: true }] },
    { id: 'vending-qr__1.2.0__imagen-aplicacion', programa: 'vending-qr', version: '1.2.0', placa: 'ESP32-S3 Waveshare Touch LCD 4.3B', clase: 'imagen-aplicacion', notas: 'Copia de la aplicación previa al QR de factura.', seleccionable_ota: false, verificado: true, archivos: [{ nombre: 'firmware-1.2.0-before-factura.bin', ok: true }] },
    { id: 'vending-qr__1.0-estable__recuperacion-usb', programa: 'vending-qr', version: '1.0 estable', placa: 'ESP32-S3 Waveshare Touch LCD 4.3B', clase: 'recuperacion-usb', notas: 'Aplicación y tres archivos de arranque.', seleccionable_ota: false, verificado: true, archivos: [{ nombre: 'firmware.bin', ok: true }, { nombre: 'bootloader.bin', ok: true }] },
  ];
  return { catalogo, equipos, ordenes, anteriores };
}
