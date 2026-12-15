// Vista del panel por acceso. Si el documento no trae `vista`, es Completa:
// los accesos ya cargados no hay que migrarlos.
export const VISTA_COMPLETA = 'completa';
export const VISTA_SIMPLE = 'simple';

export function vistaDe(acceso) {
  return acceso && acceso.vista === VISTA_SIMPLE ? VISTA_SIMPLE : VISTA_COMPLETA;
}

export function etiquetaVista(acceso) {
  return vistaDe(acceso) === VISTA_SIMPLE ? 'Simple' : 'Completa';
}

// El dueño (admin) siempre ve la completa. La demo simple se pide con ?demo=simple o ?demo&vista=simple.
export function demoEsSimple(search) {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  return q.has('demo') && (q.get('demo') === 'simple' || q.get('vista') === 'simple');
}

export function esVistaSimple({ rol, acceso, demoSimple }) {
  if (rol === 'admin') return false;
  if (rol === 'demo') return !!demoSimple;
  return vistaDe(acceso) === VISTA_SIMPLE;
}

// Solapas de la simple. El resto del panel completo queda oculto.
export const TABS_SIMPLE = ['inicio', 'ventas', 'horarios', 'avisos'];
export const TABS_OCULTAS_EN_SIMPLE = ['estado', 'eventos', 'stock', 'costos', 'cierres', 'facturas', 'maquinas', 'notificaciones', 'accesos', 'actualizaciones', 'simulador'];

// Inventario para no irse de la proporción pedida (cerca de un tercio a la mitad de la completa)
// y para no colar la cocina del cálculo.
export const SECCIONES = {
  simple: [
    'Inicio: si está funcionando, conexión, última venta, hielo estimado en kg y %, bolsas en la máquina',
    'Inicio: recaudación y ventas de hoy, de esta semana y de este mes',
    'Inicio: ventas recientes del período elegido',
    'Ventas: gráfico, cobros pagados o no, medios de pago, ranking de productos, bolsa y granel, listado',
    'Horarios: mapa de calor, horas pico y promedio por día de la semana',
    'Avisos: falta de hielo, depósito lleno, sin conexión y fallas o avisos recientes de la máquina',
  ],
  fuera: [
    'Estado: sensores, control remoto, ajustes, comandos y reconexiones',
    'Eventos: barras de producción, llenados del depósito y tramos',
    'Stock: variables del modelo, derretimiento, márgenes, producción por temperatura, cuánto se equivocó el modelo y la comparación con la producción fija',
    'Costos',
    'Ventas: tiempos de pulsos, cobros de prueba y exportación interna',
    'Horarios: ventas según la temperatura y ventas estimadas perdidas por desconexión',
    'Cierres, facturas de las ventas por QR, ficha técnica de la máquina, versiones, notificaciones y accesos',
  ],
};

// Palabras de la cocina del cálculo: no pueden aparecer en los textos armados para la simple.
export const PROHIBIDO_EN_SIMPLE = [
  'derretimiento', 'margen', '±', 'modelo', 'según los datos', 'producción fija',
  'interpol', 'variable del modelo', 'pukuicloud', 'firmware', 'beta',
  'cuánto se equivocó', 'versión del programa',
];

export function textoTieneProhibido(texto) {
  const t = String(texto || '').toLowerCase();
  return PROHIBIDO_EN_SIMPLE.filter(p => t.includes(p.toLowerCase()));
}

const kgFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

// Resultado del hielo, sin decir cómo se llegó. kg y % redondeados.
export function textoHielo({ kg, pct, capacidad, desconocido } = {}) {
  if (desconocido) return 'Sin dato: estuvo apagada o sin conexión';
  if (kg == null || pct == null || !(capacidad > 0)) return 'Sin dato de hielo';
  return `${kgFmt.format(Math.round(kg))} kg · ${Math.round(pct * 100)} % · de ${kgFmt.format(Math.round(capacidad))} kg`;
}

export function anchoBarraHielo(pct) {
  if (pct == null || !Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(100, Math.round(pct * 100)));
}

// Avisos que se destacan. No incluye el diagnóstico de cómo se detectan.
export function avisosOperativos({ nombre, estadoClave, estadoTxt, conexionClave, conexionTxt, depositoLleno, faltaHielo }) {
  const avisos = [];
  const quien = nombre || 'La máquina';
  if (conexionClave === 'fuera') avisos.push({ nivel: 'critico', titulo: 'Sin conexión', detalle: quien + (conexionTxt ? ': ' + conexionTxt : '') });
  if (faltaHielo) avisos.push({ nivel: 'critico', titulo: 'Falta hielo', detalle: quien + (estadoTxt && estadoTxt !== 'Falta hielo' ? ': ' + estadoTxt : '') });
  else if (estadoClave === 'falla') avisos.push({ nivel: 'critico', titulo: 'Revisar la máquina', detalle: quien + (estadoTxt ? ': ' + estadoTxt : '') });
  else if (estadoClave === 'aviso' && !depositoLleno) avisos.push({ nivel: 'aviso', titulo: 'Aviso', detalle: quien + (estadoTxt ? ': ' + estadoTxt : '') });
  if (depositoLleno) avisos.push({ nivel: 'aviso', titulo: 'Depósito lleno', detalle: quien });
  return avisos;
}

// Escrituras que la vista simple no puede hacer, aunque alguien arme el pedido a mano en la página.
export const ESCRITURAS_BLOQUEADAS = ['maquina', 'acceso', 'stock', 'costos', 'ajustes', 'comando', 'precios', 'cierre', 'notif', 'set'];

export function puedeEscribir(accion, simple) {
  return !(simple && ESCRITURAS_BLOQUEADAS.includes(accion));
}

// La puesta en marcha (lo anterior a la fecha de instalación) la ve solo el dueño.
// No la ve ningún acceso, ni en completa ni en simple. La demo la muestra con ?demo=dueno,
// que entra con este mismo email y la vista completa; no es un acceso guardado.
export const EMAIL_DUENO = 'pollacristian@gmail.com';

export function vePuestaEnMarcha({ rol, email, simple } = {}) {
  if (simple) return false;
  if (String(email || '').toLowerCase() !== EMAIL_DUENO) return false;
  return rol === 'admin' || rol === 'demo';
}
