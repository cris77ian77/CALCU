// Historial de actualizaciones del sistema vending (solapa «Actualizaciones», solo administradores de Polair).
// Cada vez que se publica algo (panel, servicios en el servidor, reglas, facturación) se agrega una entrada ARRIBA de todo,
// con la fecha de publicación y qué cambió dicho en simple. Antes de publicar se corre el respaldo (65- RESPALDO VENDING).
//   fecha: 'DD/MM/AAAA', hora?: 'HH:MM', version?: del panel, partes: dónde se cambió, cambios: lista corta, respaldo?: carpeta del respaldo previo
// Partes: 'Panel', 'Servidor de hielo', 'Avisos', 'Sincronización', 'Facturación', 'Reglas de acceso', 'Cobro QR'

export const ACTUALIZACIONES = [
  { fecha: '13/12/2026', version: '3.15.0', partes: ['Panel', 'Servidor de hielo', 'Avisos', 'Reglas de acceso'], respaldo: '20261213-0933-estado-en-produccion-antes-de-mejoras-315',
    titulo: 'Bolsas, seguimiento de todas las máquinas y notas internas',
    cambios: [
      'Arreglado: cambiar la cantidad de bolsas ya no se rechaza si se vendió una bolsa entre que se abrió el formulario y se envió.',
      'El formulario de ajustes muestra las bolsas que informa la máquina en el momento, no las de la última lectura de ajustes.',
      'Para cuánto alcanzan las bolsas: con el ritmo de la semana y con el mejor día de las últimas 4 semanas, según las horas en que se vende.',
      'Aviso «Pocas bolsas en la máquina» por email o celular, con el umbral propio de cada máquina (solapa Stock).',
      '«Sumar bolsas» para cargar un rollo parcial: suma lo cargado a lo que tiene la máquina.',
      'Tabla de seguimiento de todas las máquinas en la solapa Máquinas.',
      'Notas y contactos internos por máquina, solo para Polair.',
      'Mantenimiento del agua por kg vendidos (cambio de filtro), configurable por máquina.',
      'Solapa Actualizaciones con este historial.',
    ] },
  { fecha: '13/12/2026', hora: '09:09', partes: ['Facturación'], titulo: 'Facturas de las ventas por QR en producción',
    cambios: ['La Factura C de cada venta por QR de la ICE-450-07 (Shell El Paso) se emite en ARCA, punto de venta 2.', 'Página de la factura en vending.polair.com.ar/factura/.'] },
  { fecha: '12/12/2026', version: '3.14.0', partes: ['Panel', 'Facturación'], titulo: 'Solapa Facturas',
    cambios: ['Solapa Facturas con todas las facturas emitidas.', 'La primera factura sale al documento del pagador (CUIT, CUIL o DNI) y se puede rehacer a otro CUIT desde la página de la factura.', 'Servicio de facturas instalado en el servidor (en prueba con ARCA homologación).'] },
  { fecha: '11/12/2026', version: '3.13.0', partes: ['Panel'], titulo: 'Ingreso con email y clave',
    cambios: ['Ingreso con email y clave a la vista y botón «Crear mi clave».'] },
  { fecha: '06/12/2026', version: '3.12.1', partes: ['Panel', 'Reglas de acceso'], titulo: 'Retorno de la inversión y vista simple',
    cambios: ['Retorno desde la instalación, con IVA, neto de electricidad y bolsas (3.11 y 3.12).', 'Nombres de producto en lugar de canales (3.10).', 'Tooltips al tocar un gráfico, mapa de calor en el celular y corte por fecha de instalación (3.9).', 'Vista simple por acceso, protegida por las reglas (3.8 y 3.12.1).', 'Producción de hielo según la temperatura (3.7).'] },
  { fecha: '04/12/2026', version: '3.6', partes: ['Panel', 'Servidor de hielo'], titulo: 'Estado real de la máquina',
    cambios: ['Stock y producción según el estado real de la máquina (3.5).', 'Reconexiones de la placa en la solapa Estado (3.6).', 'Línea de cobro para las máquinas de hielo con pantalla QR (3.4).'] },
  { fecha: '03/12/2026', version: '3.3', partes: ['Panel', 'Sincronización'], titulo: 'Precios del QR desde el panel',
    cambios: ['Los precios del QR de la Vending 1 se cambian desde el panel y el servidor los aplica.', 'Torta de costos.'] },
  { fecha: '02/12/2026', version: '3.2', partes: ['Panel', 'Avisos', 'Servidor de hielo'], titulo: 'Notificaciones y máquinas de hielo',
    cambios: ['Solapa Notificaciones por máquina y persona: email, celular y WhatsApp (3.0).', 'App instalable en el celular y avisos push (3.1).', 'Tipo de venta por canal, tipo de bolsa, unidad de peso y sets de ajustes (3.2).', 'Cambiar ajustes de la máquina de hielo, solapas Stock, Eventos y Costos; la beta pasa a ser el panel oficial (2.4 a 2.9).'] },
  { fecha: '01/12/2026', version: '2.3', partes: ['Panel', 'Servidor de hielo'], titulo: 'Máquinas de hielo PukuiCloud',
    cambios: ['El panel pasa a vending.polair.com.ar.', 'Primeras máquinas de hielo conectadas por la placa PukuiCloud.'] },
  { fecha: '30/11/2026', version: '2.2', partes: ['Panel'], titulo: 'Vending 1 y 2, cierres de efectivo',
    cambios: ['Vending 1 y 2 en el mismo panel, cierres de efectivo.', 'Nombre Vending Ice Cube Polair; cambiar nombre, ubicación y cliente de cada máquina.'] },
  { fecha: '29/11/2026', version: '1.0', partes: ['Panel'], titulo: 'Primera versión del panel', cambios: ['Panel de ventas de la Vending 1.'] },
];
