// Clientes habituales (30/12/2026): cuentas prepagas y corrientes para comprar en la máquina con DNI y clave.
// El panel no toca saldos: le pide todo al servicio polair_habituales, que verifica que seas administrador en cada pedido.
// Las ventas de esta sección viven aparte de vending_ventas: no entran en totales, stock, bolsas, avisos ni facturas.
import { esc } from './graficos.js';

export const URL_SERVICIO = 'https://habituales.polair.com.ar';
export const TIPO_CUENTA = { prepago: 'Prepago', postpago: 'Cuenta corriente' };
export const FORMA = { efectivo: 'Efectivo', transferencia: 'Transferencia', bonificacion: 'Bonificación', correccion: 'Corrección' };
export const ESTADO = {
  esperando_pago: ['Esperando el pago', 'pg-espera'], pagada: ['Pago recibido', 'pg-pagado'],
  reservada: ['Reservada', 'pg-espera'], entregando: ['Entregando', 'pg-espera'], entregada: ['Entregada', 'pg-pagado'], cobrada: ['Cobrada por Polair', 'pg-pagado'],
  cancelada: ['No se entregó', 'pg-no'], devuelta: ['Devuelta por Polair', 'pg-no'], revision: ['En revisión', 'hab-rev'],
};
const ACCION = { cuenta_creada: 'Creó la cuenta', cuenta_editada: 'Cambió los datos', cuenta_suspendida: 'Suspendió la cuenta', cuenta_reactivada: 'Reactivó la cuenta', clave_vista: 'Miró la clave',
  clave_restablecida: 'Generó una clave provisoria', clave_desbloqueada: 'Desbloqueó la clave', pago_simulado: 'Simuló un pago', clave_elegida: 'El cliente eligió su clave', compra_cobrada: 'Cobró una compra en revisión', compra_devuelta: 'Devolvió una compra en revisión' };
const fmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
export const plata = n => n == null ? '—' : (n < 0 ? '−$ ' : '$ ') + fmt.format(Math.abs(n));
export const normal = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const coincide = (c, q) => !normal(q) || normal([c.nombre, c.empresa, c.telefono, c.dni_visible, TIPO_CUENTA[c.tipo]].join(' ')).includes(normal(q));
export const esCobrada = v => ['entregada', 'cobrada'].includes(v.estado);
// Un renglón para el panel: solo ventas de la máquina elegida. Con «Todas juntas» entran todas, marcadas.
export const esHabitual = v => v.medio === 'cliente_habitual';
export const MEDIO = { cliente_habitual: 'Cliente habitual', qr_simulado: 'QR simulado' };
const abierta = v => ['esperando_pago', 'pagada', 'reservada', 'entregando'].includes(v.estado);
// Qué pasó con la plata, sin confundir reservado con cobrado.
export const pagoTxt = v => v.medio === 'qr_simulado' ? v.estado === 'esperando_pago' ? 'Esperando' : v.pagada_ms ? 'Simulado, aprobado' : 'Sin pago'
  : abierta(v) || v.estado === 'revision' ? 'Reservado' : esCobrada(v) ? v.tipo_cuenta === 'postpago' ? 'A cuenta corriente' : 'Descontado del saldo' : 'No se cobró';
export const ventasDe = (ventas, maquina, desde, hasta) => ventas.filter(v => (!maquina || v.maquina_id === maquina) && v.creada_ms >= desde && v.creada_ms < hasta);
export function resumenVentas(vs) {
  const c = vs.filter(esCobrada);
  return { n: c.length, monto: c.reduce((s, v) => s + v.debito, 0), kg: c.reduce((s, v) => s + (v.kg || 0), 0), revision: vs.filter(v => v.estado === 'revision').length, prepago: c.filter(v => v.tipo_cuenta === 'prepago').length, postpago: c.filter(v => v.tipo_cuenta === 'postpago').length };
}
export const pulsosTxt = v => v.pulsos_emitidos == null ? (abierta(v) ? 'Esperando' : v.resultado === 'ambigua' || v.estado === 'revision' ? 'No se sabe' : v.estado === 'cancelada' ? 'Ninguno' : 'Sin dato') : `${v.pulsos_emitidos} de ${v.pulsos}`;
export function filasExport(vs, { fecha, hora }) {
  return [['Fecha', 'Hora', 'Máquina', 'Prueba', 'Compra', 'Medio', 'Cliente', 'DNI', 'Tipo de cuenta', 'Producto', 'Kg', 'Precio', 'Débito aplicado', 'Saldo anterior', 'Saldo posterior', 'Pulsos pedidos', 'Pulsos emitidos', 'Entrega'],
    ...[...vs].sort((a, b) => a.creada_ms - b.creada_ms).map(v => [fecha(v.creada_ms), hora(v.creada_ms), v.maquina, v.prueba ? 'Sí' : 'No', v.id, 'Cliente habitual', v.cliente, v.dni_visible, TIPO_CUENTA[v.tipo_cuenta], v.producto, v.kg, v.precio, v.debito,
      v.saldo_anterior ?? '', v.saldo_posterior ?? '', v.pulsos, v.pulsos_emitidos ?? 'Sin dato', ESTADO[v.estado]?.[0] || v.estado])];
}
// Un nombre que empieza con = + - @ se abriría como fórmula en Excel.
export const celdaCsv = x => { let s = x == null ? '' : typeof x === 'number' ? String(x).replace('.', ',') : String(x); if (typeof x === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

export function crearApi({ base = URL_SERVICIO, token }) {
  return async (ruta, cuerpo) => {
    let r;
    try { r = await fetch(base + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + await token(), ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(15000) }); }
    catch { throw new Error('No se pudo conectar con el servicio de cuentas. Probá de nuevo en un momento.'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error([d.title, d.detail].filter(Boolean).join('. ') || 'El servicio respondió ' + r.status);
    return d;
  };
}
export const idSolicitud = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');

// ctx: { visible, filtrado, tarjeta, abrirModal, cerrarModal, avisar, render, api, puede, periodo, maquina, fechaHora, fecha, hora, descargar }
export function montarHabituales(ctx) {
  const E = { datos: null, error: '', pidiendo: false, clave: '', ms: 0, q: '', ficha: null };
  const { tarjeta } = ctx;
  const cuando = ms => ms ? ctx.fechaHora(ms) : '—';
  async function cargar(forzar = false) {
    if (!ctx.puede()) return;
    const p = ctx.periodo(), clave = p.desde + '|' + p.hasta;
    if (E.pidiendo || (!forzar && clave === E.clave && Date.now() - E.ms < 25000)) return;
    E.pidiendo = true;
    try { E.datos = await ctx.api(`/panel/resumen?desde=${Math.round(p.desde)}&hasta=${Math.round(p.hasta)}`); E.error = ''; }
    catch (e) { E.error = e.message; }
    E.clave = clave; E.ms = Date.now(); E.pidiendo = false;
    const firma = JSON.stringify([E.datos && { ...E.datos, ms: 0 }, E.error]); if (firma !== E.firma || forzar) { E.firma = firma; ctx.render(); }
    // Mientras se prueba (compra abierta o reciente) se actualiza cada 5 segundos; si no, con el ritmo normal del panel.
    clearTimeout(E.reloj);
    if (ctx.visible() && E.datos?.ventas.some(v => abierta(v) || Date.now() - v.creada_ms < 5 * 60000)) E.reloj = setTimeout(() => { if (ctx.visible()) { E.ms = 0; cargar(); } }, 5000);
  }
  const chip = v => { const [t, c] = ESTADO[v.estado] || [v.estado, '']; return `<span class="chip ${c}">${esc(t)}</span>`; };
  const chipPrueba = v => v.prueba ? ' <span class="chip prueba">Prueba</span>' : '';
  function tablaVentas(vs, max = 200) {
    if (!vs.length) return '<div class="vacio">Sin compras en el período</div>';
    return `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Hora</th><th>Cliente</th><th>Cuenta</th><th>Producto</th><th class="num">Precio</th><th class="num">Débito</th><th class="num">Saldo antes</th><th class="num">Saldo después</th><th>Máquina</th><th>Pulsos</th><th>Entrega</th></tr></thead><tbody>${vs.slice(0, max).map(v =>
      `<tr class="fila" data-hab="compra" data-id="${esc(v.id)}" tabindex="0"><td>${cuando(v.creada_ms)}</td><td>${esc(v.cliente)}<br><span class="muted">DNI ${esc(v.dni_visible)}</span></td><td>${TIPO_CUENTA[v.tipo_cuenta]}</td><td>${esc(v.producto)}</td><td class="num">${plata(v.precio)}</td><td class="num">${plata(v.debito)}</td>
      <td class="num">${plata(v.saldo_anterior)}</td><td class="num">${plata(v.saldo_posterior)}</td><td>${esc(v.maquina)}${chipPrueba(v)}</td><td>${pulsosTxt(v)}</td><td>${chip(v)}</td></tr>`).join('')}</tbody></table></div>${vs.length > max ? `<div class="muted pie">Mostrando ${max} de ${vs.length}. La exportación incluye todas.</div>` : ''}`;
  }
  const botonesExport = '<button class="btn" data-hab="exportar" data-tipo="csv">CSV</button> <button class="btn" data-hab="exportar" data-tipo="xlsx">Excel</button>';
  function resumenTxt(vs) {
    const r = resumenVentas(vs);
    return `<p class="sub">${r.n} ${r.n === 1 ? 'compra entregada' : 'compras entregadas'} · ${plata(r.monto)} · ${fmt.format(r.kg)} kg · ${r.prepago} prepago y ${r.postpago} en cuenta corriente${r.revision ? ` · <b>${r.revision} en revisión</b>` : ''}</p>`;
  }
  const delPeriodo = (maquina = '') => { const p = ctx.periodo(); return ventasDe((E.datos?.ventas || []).filter(esHabitual), maquina, p.desde, p.hasta); };
  // Tarjeta para la solapa Ventas: aparte de QR y Point, con su propio total.
  function tarjetaVentas() {
    if (!ctx.puede() || ctx.filtrado()) return '';
    cargar();
    const vs = delPeriodo(ctx.maquina());
    if (ctx.maquina() && !vs.length) return '';   // las del banco no se muestran dentro de una máquina real
    return tarjeta('Cliente habitual', E.datos ? resumenTxt(vs) + tablaVentas(vs) : `<div class="vacio">${esc(E.error || 'Cargando…')}</div>`, { ancha: true, extra: E.datos ? botonesExport : '',
      ayuda: 'Compras con DNI y clave. Van aparte del QR y de la Point, y no suman en los totales de arriba. Por ahora son todas de prueba, del banco ESP-04.' });
  }
  function vista() {
    cargar();
    if (!E.datos) return `<div class="grid">${tarjeta('Clientes habituales', `<div class="vacio">${esc(E.error || 'Cargando las cuentas…')}</div>${E.error ? '<div class="acc"><button class="btn" data-hab="actualizar">Probar de nuevo</button></div>' : ''}`, { ancha: true })}</div>`;
    const { cuentas, equipos, revision } = E.datos, debe = cuentas.filter(c => c.saldo < 0).reduce((s, c) => s - c.saldo, 0), favor = cuentas.filter(c => c.saldo > 0).reduce((s, c) => s + c.saldo, 0);
    let h = '<div class="grid">';
    if (E.error) h += `<div class="nota" style="grid-column:1/-1">No se pudo actualizar: ${esc(E.error)} Se muestra lo último recibido.</div>`;
    if (revision.length) h += tarjeta('Para revisar', `<div class="tabla-scroll"><table class="tabla" data-completa><thead><tr><th>Hora</th><th>Cliente</th><th>Producto</th><th class="num">Reservado</th><th>Pulsos</th><th></th></tr></thead><tbody>${revision.map(v =>
      `<tr><td>${cuando(v.creada_ms)}</td><td>${esc(v.cliente)}</td><td>${esc(v.producto)}</td><td class="num">${plata(v.precio)}</td><td>${pulsosTxt(v)}</td><td><button class="btn" data-hab="resolver" data-id="${esc(v.id)}">Resolver</button></td></tr>`).join('')}</tbody></table></div>`,
      { ancha: true, ayuda: 'No se sabe si la bolsa salió. El importe queda reservado, sin cobrar, hasta que elijas cobrar o devolver. La máquina no repite la entrega.' });
    for (const e of equipos) h += e.virtual ? maquinaVirtual(e) + productosDe(e) : productosDe(e);
    h += tarjeta('Cuentas', `<p class="sub">${cuentas.length} ${cuentas.length === 1 ? 'cuenta' : 'cuentas'} · ${plata(favor)} a favor de clientes · ${plata(debe)} que te deben</p>
      <form class="form" data-hab-form="buscar"><label>Buscar<input id="hab-buscar" name="q" value="${esc(E.q)}" autocomplete="off" placeholder="Nombre, empresa, teléfono o DNI completo"></label><div class="acc" style="grid-column:auto;align-self:end"><button class="btn">Buscar por DNI</button></div></form>
      ${cuentas.length ? `<div class="tabla-scroll" style="margin-top:10px"><table class="tabla" data-completa id="hab-cuentas"><thead><tr><th>Cliente</th><th>DNI</th><th>Cuenta</th><th class="num">Saldo</th><th class="num">Puede gastar</th><th>Última compra</th><th>Estado</th></tr></thead><tbody>${cuentas.map(c =>
        `<tr class="fila" data-hab="ficha" data-id="${esc(c.id)}" tabindex="0"${coincide(c, E.q) ? '' : ' hidden'}><td>${esc(c.nombre)}${c.empresa ? `<br><span class="muted">${esc(c.empresa)}</span>` : ''}</td><td>${esc(c.dni_visible)}</td><td>${TIPO_CUENTA[c.tipo]}</td><td class="num">${plata(c.saldo)}</td><td class="num">${c.estado === 'suspendida' ? '—' : c.disponible == null ? 'Sin tope' : plata(c.disponible)}</td><td>${cuando(c.ultima_compra_ms)}</td><td>${estadoCuenta(c)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vacio">Todavía no hay cuentas</div>'}`,
      { ancha: true, extra: '<button class="btn primario" data-hab="nueva">Nueva cuenta</button>' });
    const vs = delPeriodo();
    h += tarjeta('Compras del período', resumenTxt(vs) + tablaVentas(vs), { ancha: true, extra: botonesExport });
    return h + '</div>';
  }
  function maquinaVirtual(e) {
    const { kg, capacidad, pago_auto } = e.virtual, min = Math.min(...e.productos.map(p => p.kg)), p = ctx.periodo(), vs = ventasDe(E.datos.ventas, e.maquina_id, p.desde, p.hasta), espera = E.datos.ventas.filter(v => v.maquina_id === e.maquina_id && v.estado === 'esperando_pago');
    const b = (kgs, t) => `<button class="btn" data-hab="equipo" data-id="${esc(e.id)}" data-hielo="${kgs}">${t}</button>`;
    return tarjeta(e.nombre, `<p class="sub">${esc(e.id)}${chipPrueba(e)} · ${!e.acepta_ventas ? '<span class="chip pg-espera">Venta en pausa</span>' : kg < min ? '<span class="chip hab-rev">Falta hielo</span>' : '<span class="chip pg-pagado">Vendiendo</span>'}</p>
      <dl class="dl"><dt>Hielo simulado</dt><dd><b>${fmt.format(kg)} kg</b> de ${fmt.format(capacidad)} <progress max="${capacidad}" value="${kg}" aria-label="Hielo simulado"></progress></dd><dt>Pagos por QR</dt><dd>${pago_auto ? 'Se aprueban solos a los 5 segundos' : 'Los aprobás vos desde acá'}</dd></dl>
      <div class="acc">${b(capacidad, 'Llenar de hielo')} ${b(0, 'Dejar sin hielo')} <button class="btn" data-hab="equipo" data-id="${esc(e.id)}" data-auto="${pago_auto ? '' : '1'}">${pago_auto ? 'Aprobar los pagos a mano' : 'Aprobar los pagos solos'}</button> ${pausar(e)}</div>
      ${espera.map(v => `<div class="nota">El ESP-04 espera el pago de <b>${esc(v.producto)}</b>, ${plata(v.precio)}. <button class="btn primario" data-hab="pago" data-id="${esc(v.id)}" data-accion="aprobar">Simular pago</button> <button class="btn" data-hab="pago" data-id="${esc(v.id)}" data-accion="rechazar">Rechazar</button></div>`).join('')}
      <h3>Pagos y entregas</h3>${vs.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Hora</th><th>Medio</th><th>Producto</th><th class="num">Precio</th><th>Pago</th><th>Pulsos</th><th>Entrega</th><th class="num">Hielo después</th></tr></thead><tbody>${vs.map(v =>
        `<tr class="fila" data-hab="compra" data-id="${esc(v.id)}" tabindex="0"><td>${cuando(v.creada_ms)}</td><td>${MEDIO[v.medio]}${esHabitual(v) ? `<br><span class="muted">${esc(v.cliente)}</span>` : ''}</td><td>${esc(v.producto)}</td><td class="num">${plata(v.precio)}</td><td>${pagoTxt(v)}</td><td>${pulsosTxt(v)}</td><td>${chip(v)}</td><td class="num">${v.hielo_kg == null ? '—' : fmt.format(v.hielo_kg) + ' kg'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vacio">El ESP-04 todavía no hizo compras en el período</div>'}`,
      { ancha: true, ayuda: 'Simula la máquina de hielo del ESP-04. No hay hielo ni pagos reales. El hielo baja con cada entrega que informa la placa.' });
  }
  const pausar = e => `<button class="btn" data-hab="equipo" data-id="${esc(e.id)}" data-acepta="${e.acepta_ventas ? '' : '1'}">${e.acepta_ventas ? 'Pausar ventas' : 'Reanudar ventas'}</button>`;
  function productosDe(e) {
    return tarjeta(e.virtual ? 'Productos de la máquina virtual' : e.nombre, `${e.virtual ? '' : `<p class="sub">${esc(e.id)}${chipPrueba(e)} · ${e.acepta_ventas ? '<span class="chip pg-pagado">Vendiendo</span>' : '<span class="chip pg-espera">Venta en pausa</span>'}</p><div class="acc">${pausar(e)}</div>`}
      <div class="tabla-scroll"><table class="tabla" data-completa><thead><tr><th>Producto</th><th class="num">Precio</th><th class="num">Pulsos</th><th>Estado</th><th></th></tr></thead><tbody>${e.productos.map(p => `<tr><td>${esc(p.nombre)}</td><td class="num">${plata(p.precio)}</td><td class="num">${p.pulsos}</td>
        <td>${p.disponible && e.virtual && e.virtual.kg < p.kg ? '<span class="chip hab-rev">Falta hielo</span>' : p.disponible ? '<span class="chip pg-pagado">Disponible</span>' : '<span class="chip pg-espera">Sin stock</span>'}</td><td><button class="btn" data-hab="equipo" data-id="${esc(e.id)}" data-producto="${esc(p.id)}" data-disponible="${p.disponible ? '' : '1'}">${p.disponible ? 'Marcar sin stock' : 'Habilitar'}</button></td></tr>`).join('')}</tbody></table></div>`,
      { ayuda: 'La pausa y el «sin stock» se ponen desde acá y llegan a la pantalla.' });
  }
  const estadoCuenta = c => (c.estado === 'suspendida' ? '<span class="chip pg-no">Suspendida</span>' : c.bloqueada ? '<span class="chip hab-rev">Clave bloqueada</span>' : '<span class="chip pg-pagado">Activa</span>') + (c.debe_cambiar_clave ? ' <span class="chip pg-espera">Clave provisoria</span>' : '');

  // ---------- ventanas ----------
  const campoTipo = c => `<label>Tipo de cuenta<select name="tipo">${Object.entries(TIPO_CUENTA).map(([k, t]) => `<option value="${k}"${c?.tipo === k ? ' selected' : ''}>${t}${k === 'prepago' ? ': compra con saldo cargado' : ': compra y paga después'}</option>`).join('')}</select></label>
      <label>Hasta cuánto puede deber ($)<input name="tope" type="number" min="0" step="1" inputmode="numeric" value="${c?.tope_deuda ?? ''}" placeholder="Vacío = sin tope"></label>
      <p class="ayuda dato" style="grid-column:1/-1">El tope vale solo para la cuenta corriente. Un prepago nunca queda en negativo.</p>`;
  const campoMaquinas = c => `<fieldset><legend>Puede comprar en</legend>${E.datos.equipos.map(e => `<label class="check"><input type="checkbox" name="maquinas" value="${esc(e.maquina_id)}"${!c || c.maquinas.includes(e.maquina_id) ? ' checked' : ''}> ${esc(e.nombre)}</label>`).join('')}</fieldset>`;
  const campos = c => `<label>Nombre y apellido<input name="nombre" required minlength="2" maxlength="60" autocomplete="off" value="${esc(c?.nombre || '')}"></label>
      <label>Empresa (opcional)<input name="empresa" maxlength="60" autocomplete="off" value="${esc(c?.empresa || '')}"></label><label>Teléfono (opcional)<input name="telefono" maxlength="30" autocomplete="off" value="${esc(c?.telefono || '')}"></label>${campoTipo(c)}${campoMaquinas(c)}`;
  const pie = t => `<div class="acc"><button class="btn primario">${t}</button> <button type="button" class="btn" data-hab="volver">Cancelar</button></div><p class="form-msg"></p>`;
  const formNueva = () => ctx.abrirModal(`<h2>Nueva cuenta</h2><form class="form" data-hab-form="nueva"><label>DNI<input name="dni" required inputmode="numeric" pattern="[0-9.]{7,10}" maxlength="10" autocomplete="off"></label>${campos()}${pie('Crear cuenta')}</form>`);
  const formEditar = c => ctx.abrirModal(`<h2>Editar a ${esc(c.nombre)}</h2><form class="form" data-hab-form="editar" data-id="${esc(c.id)}">${campos(c)}${pie('Guardar')}</form>`);
  function formSaldo(c) {
    ctx.abrirModal(`<h2>${c.tipo === 'postpago' ? 'Registrar un pago' : 'Cargar saldo'}</h2><p>${esc(c.nombre)} · saldo actual ${plata(c.saldo)}</p>
      <form class="form" data-hab-form="saldo" data-id="${esc(c.id)}" data-solicitud="${idSolicitud()}"><label>Importe ($)<input name="importe" type="number" step="1" required inputmode="numeric" min="-10000000" max="10000000"></label>
      <label>Forma<select name="forma">${Object.entries(FORMA).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label style="grid-column:1/-1">Motivo<input name="motivo" required minlength="3" maxlength="200" autocomplete="off" placeholder="Ej. Carga de enero"></label>
      <p class="ayuda dato" style="grid-column:1/-1">Queda registrado con tu usuario y la fecha, y no se puede borrar. Para restar, elegí «Corrección» y poné el importe con signo menos.</p>${pie('Registrar')}</form>`);
  }
  const formEstado = c => ctx.abrirModal(`<h2>${c.estado === 'activa' ? 'Suspender' : 'Reactivar'} a ${esc(c.nombre)}</h2><form class="form" data-hab-form="estado" data-id="${esc(c.id)}" data-estado="${c.estado === 'activa' ? 'suspendida' : 'activa'}">
      <label style="grid-column:1/-1">Motivo<input name="motivo" required minlength="3" maxlength="200" autocomplete="off"></label>${pie(c.estado === 'activa' ? 'Suspender' : 'Reactivar')}</form>`);
  const formResolver = v => ctx.abrirModal(`<h2>Resolver la compra</h2><p>${esc(v.cliente)} · ${esc(v.producto)} · ${plata(v.precio)} · ${cuando(v.creada_ms)}</p>${pasos(v)}<form class="form" data-hab-form="resolver" data-id="${esc(v.id)}">
      <label>Qué hacés<select name="decision" required><option value="">Elegí…</option><option value="cobrar">Cobrar: la bolsa salió</option><option value="devolver">Devolver: no salió</option></select></label>
      <label>Motivo<input name="motivo" required minlength="3" maxlength="200" autocomplete="off"></label>${pie('Confirmar')}</form>`);
  const pasos = v => `<ul class="lista">${(v.pasos || []).map(p => `<li>${cuando(p.ms)} · ${esc(p.que)}</li>`).join('')}</ul>`;
  function claveNueva(c, clave) {
    ctx.abrirModal(`<h2>Clave provisoria de ${esc(c.nombre)}</h2><p class="hab-clave">${esc(clave)}</p><p>Pasásela al cliente. La primera vez que ingrese en la pantalla va a tener que elegir la suya.</p><div class="acc"><button class="btn primario" data-hab="ficha" data-id="${esc(c.id)}">Ver la ficha</button></div>`);
  }
  async function abrirFicha(id) {
    const f = E.ficha = await ctx.api('/panel/cuentas/' + id), c = f.cuenta;
    const b = (q, t, clase = '') => `<button class="btn ${clase}" data-hab="${q}" data-id="${esc(id)}">${t}</button>`;
    ctx.abrirModal(`<h2>${esc(c.nombre)}</h2><p>${estadoCuenta(c)}</p>
      <dl class="dl"><dt>Saldo</dt><dd><b>${plata(c.saldo)}</b>${c.saldo < 0 ? ' (debe)' : ''}</dd>${c.reservado ? `<dt>Reservado</dt><dd>${plata(c.reservado)}</dd>` : ''}<dt>Puede gastar</dt><dd>${c.estado === 'suspendida' ? 'Nada, está suspendida' : c.disponible == null ? 'Sin tope' : plata(c.disponible)}</dd>
      <dt>Cuenta</dt><dd>${TIPO_CUENTA[c.tipo]}${c.tipo === 'postpago' ? c.tope_deuda == null ? ', sin tope de deuda' : ', hasta ' + plata(c.tope_deuda) + ' de deuda' : ''}</dd><dt>DNI</dt><dd>${esc(c.dni_visible)}</dd>${c.empresa ? `<dt>Empresa</dt><dd>${esc(c.empresa)}</dd>` : ''}${c.telefono ? `<dt>Teléfono</dt><dd>${esc(c.telefono)}</dd>` : ''}
      <dt>Compra en</dt><dd>${c.maquinas.map(m => esc(E.datos?.equipos.find(e => e.maquina_id === m)?.nombre || m)).join(', ')}</dd><dt>Clave</dt><dd id="hab-clave-ver"><button class="btn" data-hab="ver-clave" data-id="${esc(id)}">Ver clave</button></dd></dl>
      <div class="acc">${b('saldo', c.tipo === 'postpago' ? 'Registrar un pago' : 'Cargar saldo', 'primario')} ${b('editar', 'Editar')} ${b('estado', c.estado === 'activa' ? 'Suspender' : 'Reactivar')} ${b('restablecer', 'Clave provisoria nueva')}${c.bloqueada ? ' ' + b('desbloquear', 'Desbloquear') : ''}</div>
      <h3>Movimientos</h3>${f.movimientos.length ? `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Fecha</th><th>Detalle</th><th class="num">Importe</th><th class="num">Saldo</th><th>Quién</th></tr></thead><tbody>${f.movimientos.map(m =>
        `<tr><td>${cuando(m.ms)}</td><td>${m.tipo === 'compra' ? 'Compra: ' : m.forma ? FORMA[m.forma] + ': ' : ''}${esc(m.motivo)}</td><td class="num">${plata(m.importe)}</td><td class="num">${plata(m.saldo_posterior)}</td><td>${m.usuario ? esc(m.usuario.email) : 'El cliente'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vacio">Sin movimientos</div>'}
      <h3>Compras</h3>${tablaVentas(f.ventas)}
      <details class="info"><summary>Ver quién cambió la cuenta</summary><ul class="lista">${f.auditoria.map(a => `<li>${cuando(a.ms)} · ${esc(ACCION[a.accion] || a.accion)}${a.usuario?.email ? ' · ' + esc(a.usuario.email) : ''}${a.motivo ? ' · ' + esc(a.motivo) : ''}</li>`).join('')}</ul></details>`);
  }

  // ---------- acciones ----------
  const deLaFicha = id => E.ficha?.cuenta.id === id ? E.ficha.cuenta : E.datos.cuentas.find(c => c.id === id);
  async function accion(b) {
    const { hab, id } = b.dataset;
    if (!ctx.puede()) return;
    if (hab === 'actualizar') return cargar(true);
    if (hab === 'nueva') return formNueva();
    if (hab === 'volver') return ctx.cerrarModal();
    if (hab === 'ficha') return abrirFicha(id);
    if (hab === 'saldo') return formSaldo(deLaFicha(id));
    if (hab === 'editar') return formEditar(deLaFicha(id));
    if (hab === 'estado') return formEstado(deLaFicha(id));
    if (hab === 'exportar') return exportar(b.dataset.tipo);
    if (hab === 'resolver' || hab === 'compra') {
      const v = [...E.datos?.revision || [], ...E.datos?.ventas || [], ...E.ficha?.ventas || []].find(x => x.id === id); if (!v) return;
      if (v.estado === 'revision') return formResolver(v);
      return ctx.abrirModal(`<h2>${esc(v.producto)}</h2><p>${chip(v)}${chipPrueba(v)}</p><dl class="dl"><dt>Medio</dt><dd>${MEDIO[v.medio]}</dd>${esHabitual(v) ? `<dt>Cliente</dt><dd>${esc(v.cliente)} · DNI ${esc(v.dni_visible)}</dd>` : ''}<dt>Precio</dt><dd>${plata(v.precio)}</dd><dt>Pago</dt><dd>${pagoTxt(v)}</dd>${esHabitual(v) ? `<dt>Débito</dt><dd>${plata(v.debito)}</dd><dt>Saldo</dt><dd>${v.saldo_posterior == null ? 'No cambió' : `${plata(v.saldo_anterior)} → ${plata(v.saldo_posterior)}`}</dd>` : ''}<dt>Pulsos</dt><dd>${pulsosTxt(v)}</dd>${v.resuelta_por ? `<dt>Resuelta por</dt><dd>${esc(v.resuelta_por.email)}: ${esc(v.resuelta_motivo)}</dd>` : ''}${v.alerta ? `<dt>Atención</dt><dd>${esc(v.alerta)}</dd>` : ''}</dl><h3>Paso a paso</h3>${pasos(v)}`);
    }
    if (hab === 'ver-clave') {
      const { clave } = await ctx.api(`/panel/cuentas/${id}/clave/ver`, {}), caja = document.getElementById('hab-clave-ver');
      if (caja) { caja.innerHTML = `<b class="hab-clave chica">${esc(clave)}</b> <span class="muted">Se tapa en 20 segundos. Quedó registrado que la viste.</span>`; setTimeout(() => { if (caja.isConnected) caja.innerHTML = `<button class="btn" data-hab="ver-clave" data-id="${esc(id)}">Ver clave</button>`; }, 20000); }
      return;
    }
    if (hab === 'restablecer') {
      if (!confirm('La clave actual deja de servir y el cliente va a tener que elegir otra. ¿Generar una provisoria?')) return;
      const r = await ctx.api(`/panel/cuentas/${id}/clave/restablecer`, {}); claveNueva(r.cuenta, r.clave_provisoria); return cargar(true);
    }
    if (hab === 'desbloquear') { await ctx.api(`/panel/cuentas/${id}/desbloquear`, {}); ctx.avisar('Clave desbloqueada'); await abrirFicha(id); return cargar(true); }
    if (hab === 'pago') { await ctx.api(`/panel/ordenes/${id}/pago`, { accion: b.dataset.accion }); ctx.avisar(b.dataset.accion === 'aprobar' ? 'Pago simulado. El ESP-04 lo ve en unos segundos.' : 'Pago rechazado'); return cargar(true); }
    if (hab === 'equipo') {
      const d = b.dataset, cambio = d.producto ? { producto_id: d.producto, disponible: d.disponible === '1' } : d.hielo !== undefined ? { hielo_kg: +d.hielo } : d.auto !== undefined ? { pago_auto: d.auto === '1' } : { acepta_ventas: d.acepta === '1' };
      await ctx.api('/panel/equipos/' + id, cambio); return cargar(true);
    }
  }
  async function enviar(f) {
    const fd = new FormData(f), t = k => String(fd.get(k) || '').trim(), id = f.dataset.id, que = f.dataset.habForm;
    if (que === 'buscar') {
      const dni = t('q').replace(/\D/g, '');
      if (!/^\d{7,8}$/.test(dni)) return ctx.avisar('Para buscar por DNI escribilo completo. Por nombre, la lista se filtra sola.');
      const r = await ctx.api('/panel/buscar', { dni }); E.q = ''; if (!r.cuenta_id) return ctx.avisar('No hay ninguna cuenta con ese DNI.');
      ctx.render(); return abrirFicha(r.cuenta_id);
    }
    if (que === 'nueva' || que === 'editar') {
      const maquinas = fd.getAll('maquinas'), tope = t('tope'); if (!maquinas.length) throw new Error('Elegí al menos una máquina');
      const d = { nombre: t('nombre'), empresa: t('empresa'), telefono: t('telefono'), tipo: t('tipo'), tope_deuda: t('tipo') === 'postpago' && tope !== '' ? Number(tope) : null, maquinas };
      if (que === 'nueva') { const r = await ctx.api('/panel/cuentas', { dni: t('dni').replace(/\D/g, ''), ...d }); claveNueva(r.cuenta, r.clave_provisoria); return cargar(true); }
      await ctx.api(`/panel/cuentas/${id}/editar`, d);
    } else if (que === 'saldo') await ctx.api(`/panel/cuentas/${id}/movimientos`, { solicitud_id: f.dataset.solicitud, importe: Number(t('importe')), forma: t('forma'), motivo: t('motivo') });
    else if (que === 'estado') await ctx.api(`/panel/cuentas/${id}/estado`, { estado: f.dataset.estado, motivo: t('motivo') });
    else if (que === 'resolver') { await ctx.api(`/panel/ordenes/${id}/resolver`, { decision: t('decision'), motivo: t('motivo') }); ctx.cerrarModal(); ctx.avisar('Listo. Quedó registrado con tu usuario.'); return cargar(true); }
    ctx.avisar('Listo. Quedó registrado con tu usuario.'); await abrirFicha(id); return cargar(true);
  }
  async function exportar(tipo) {
    const p = ctx.periodo(), filas = filasExport(delPeriodo(ctx.enVentas() ? ctx.maquina() : ''), ctx), base = 'cliente-habitual-' + ctx.fecha(p.desde).split('/').reverse().join('-');
    if (tipo === 'csv') return ctx.descargar(base + '.csv', new Blob(['\ufeff' + filas.map(f => f.map(celdaCsv).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' }));
    const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs').catch(() => { throw new Error('No se pudo generar el Excel. Probá con CSV.'); }), wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), 'Cliente habitual');
    ctx.descargar(base + '.xlsx', new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }
  function escuchar(doc) {
    doc.addEventListener('click', e => { const b = e.target.closest('[data-hab]'); if (!b) return; e.stopPropagation(); accion(b).catch(er => ctx.avisar(er.message)); }, true);
    doc.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('tr[data-hab]')) accion(e.target).catch(er => ctx.avisar(er.message)); });
    doc.addEventListener('submit', async e => {
      const f = e.target.closest('[data-hab-form]'); if (!f) return;
      e.preventDefault(); e.stopPropagation();
      const btn = f.querySelector('button.btn:not([type=button])'), msg = f.querySelector('.form-msg');
      btn.disabled = true; if (msg) msg.textContent = '';
      try { await enviar(f); } catch (er) { if (msg) msg.textContent = er.message; else ctx.avisar(er.message); } finally { btn.disabled = false; }
    }, true);
    doc.addEventListener('input', e => {
      if (e.target.id !== 'hab-buscar') return;
      E.q = e.target.value;
      const q = /^[\d.\s]{5,}$/.test(E.q) ? '' : E.q;   // un DNI no filtra la lista: se busca con el botón
      doc.querySelectorAll('#hab-cuentas tbody tr').forEach(tr => { const c = E.datos.cuentas.find(x => x.id === tr.dataset.id); tr.hidden = !!c && !coincide(c, q); });
    });
  }
  return { vista, tarjetaVentas, escuchar, cargar, estado: E };
}

// ---------- demo: el mismo servicio, en memoria y con gente inventada ----------
export function apiDemo(ahora = Date.now()) {
  const H = 3600000, quien = { uid: 'demo', email: 'admin@ejemplo.com' }, maquinas = ['BANCO-ESP04'];
  const productos = [['p200', 2, 3000], ['p400', 4, 5000], ['p500', 5, 5000], ['p700', 7, 6000]].map(([id, kg, precio]) => ({ id, nombre: `Hielo ${kg} kg`, kg, precio, pulsos: precio / 1000, disponible: true }));
  const equipos = [{ id: 'fire-003', maquina_id: 'BANCO-ESP04', nombre: 'Máquina virtual ESP-04', prueba: true, acepta_ventas: true, productos, virtual: { kg: 100, capacidad: 100, pago_auto: false } }];
  const cuentas = [], movs = [], ordenes = [], aud = [], claves = new Map(), dnis = new Map(); let n = 0;
  const disp = c => c.tipo === 'postpago' ? c.tope_deuda == null ? null : c.saldo + c.tope_deuda - c.reservado : c.saldo - c.reservado;
  const pub = c => ({ ...c, disponible: disp(c) }), mal = t => { throw new Error(t); }, de = id => cuentas.find(c => c.id === id) || mal('Cuenta no encontrada');
  const anotar = (accion, cuenta_id, mas = {}) => aud.unshift({ ms: Date.now(), accion, cuenta_id, usuario: quien, ...mas });
  const mover = (c, importe, d) => { const m = { id: 'm' + ++n, cuenta_id: c.id, importe, saldo_anterior: c.saldo, saldo_posterior: c.saldo + importe, ...d }; c.saldo += importe; movs.unshift(m); };
  function cuenta(dni, nombre, tipo, d = {}) { const c = { id: 'cta_demo' + ++n, nombre, empresa: '', telefono: '', dni_visible: '•••' + dni.slice(-3), tipo, tope_deuda: null, maquinas, saldo: 0, reservado: 0, estado: 'activa', bloqueada: false, debe_cambiar_clave: false, creada_ms: ahora - 20 * 24 * H, ultima_compra_ms: null, ...d }; cuentas.push(c); claves.set(c.id, '4826'); dnis.set(dni, c.id); return c; }
  function compra(c, i, haceH, estado, emitidos) {
    const p = productos[i], ms = ahora - haceH * H, o = { id: 'hab_demo' + ++n, medio: c ? 'cliente_habitual' : 'qr_simulado', equipo_id: 'fire-003', maquina_id: 'BANCO-ESP04', maquina: 'Máquina virtual ESP-04', prueba: true, cuenta_id: c?.id || null, cliente: c?.nombre || 'QR simulado', dni_visible: c?.dni_visible || '', tipo_cuenta: c?.tipo || null, producto_id: p.id, producto: p.nombre, kg: p.kg, precio: p.precio, pulsos: p.pulsos,
      estado, debito: 0, saldo_anterior: null, saldo_posterior: null, resultado: estado === 'revision' ? 'ambigua' : estado, pulsos_emitidos: emitidos, creada_ms: ms, pasos: [{ ms, que: 'reservada' }, { ms: ms + 2000, que: 'pulsos autorizados' }, { ms: ms + 9000, que: estado === 'revision' ? 'el equipo informó ambigua' : `el equipo informó ${estado}` }] };
    if (estado === 'entregada') o.hielo_kg = equipos[0].virtual.kg -= p.kg;
    if (!c) { if (estado === 'esperando_pago') o.pasos = [{ ms, que: 'QR de prueba creado' }]; else o.pagada_ms = ms + 1000; ordenes.unshift(o); return; }
    if (estado === 'entregada') { Object.assign(o, { debito: p.precio, saldo_anterior: c.saldo, saldo_posterior: c.saldo - p.precio }); mover(c, -p.precio, { tipo: 'compra', motivo: p.nombre, orden_id: o.id, usuario: null, ms }); c.ultima_compra_ms = ms; }
    if (estado === 'revision') c.reservado += p.precio;
    ordenes.unshift(o);
  }
  const a = cuenta('30111222', 'Ana Muestra', 'prepago', { telefono: '341 555-0101' }), b = cuenta('27333444', 'Bruno Ejemplo', 'postpago', { empresa: 'Bar de Ejemplo', tope_deuda: 60000 }), c = cuenta('33555666', 'Carla Demo', 'prepago', { debe_cambiar_clave: true }), d = cuenta('25777888', 'Darío Prueba', 'postpago', { estado: 'suspendida' });
  mover(a, 40000, { tipo: 'ajuste', motivo: 'Carga inicial', forma: 'efectivo', usuario: quien, ms: ahora - 48 * H }); mover(c, 10000, { tipo: 'ajuste', motivo: 'Bonificación de bienvenida', forma: 'bonificacion', usuario: quien, ms: ahora - 30 * H });
  compra(a, 1, 26, 'entregada', 5); compra(b, 3, 25, 'entregada', 6); compra(d, 0, 24, 'entregada', 3); compra(b, 3, 3, 'entregada', 6); compra(a, 0, 0.5, 'entregada', 3); compra(a, 0, 0.3, 'cancelada', 0); compra(b, 2, 0.2, 'revision', null); compra(null, 1, 0.1, 'entregada', 5); compra(null, 3, 0.01, 'esperando_pago', null);
  for (const x of cuentas) aud.push({ ms: x.creada_ms, accion: 'cuenta_creada', cuenta_id: x.id, usuario: quien });
  return async (ruta, q) => {
    await null;
    const u = new URL(ruta, 'http://x'), p = u.pathname.split('/').slice(2), id = p[1];
    if (p[0] === 'resumen') return structuredClone({ equipos, cuentas: cuentas.map(pub).sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')), revision: ordenes.filter(o => o.estado === 'revision'), ventas: ordenes.filter(o => o.creada_ms >= +u.searchParams.get('desde') && o.creada_ms < +u.searchParams.get('hasta')) });
    if (p[0] === 'buscar') return { cuenta_id: dnis.get(q.dni) || null };
    if (p[0] === 'equipos') { const e = equipos[0]; if (q.producto_id) e.productos.find(x => x.id === q.producto_id).disponible = q.disponible; else if (q.hielo_kg !== undefined) e.virtual.kg = q.hielo_kg; else if (q.pago_auto !== undefined) e.virtual.pago_auto = q.pago_auto; else e.acepta_ventas = q.acepta_ventas; return { equipo: e }; }
    if (p[0] === 'ordenes') {
      const o = ordenes.find(x => x.id === id);
      if (p[2] === 'pago') { o.estado = q.accion === 'aprobar' ? 'pagada' : 'cancelada'; if (q.accion === 'aprobar') o.pagada_ms = Date.now(); o.pasos.push({ ms: Date.now(), que: 'pago simulado ' + (q.accion === 'aprobar' ? 'aprobado' : 'rechazado') }); return { estado: o.estado }; }
      const k = de(o.cuenta_id); k.reservado -= o.precio; o.estado = q.decision === 'cobrar' ? 'cobrada' : 'devuelta'; o.resuelta_por = quien; o.resuelta_motivo = q.motivo; o.pasos.push({ ms: Date.now(), que: o.estado + ' por un administrador' });
      if (q.decision === 'cobrar') { Object.assign(o, { debito: o.precio, saldo_anterior: k.saldo, saldo_posterior: k.saldo - o.precio }); mover(k, -o.precio, { tipo: 'compra', motivo: o.producto, orden_id: o.id, usuario: quien, ms: Date.now() }); }
      anotar('compra_' + o.estado, k.id, { motivo: q.motivo }); return { estado: o.estado };
    }
    if (!id) { if (dnis.has(q.dni)) mal('Ese DNI ya tiene cuenta. Buscala por DNI.'); const { dni, ...r } = q, k = cuenta(dni, r.nombre, r.tipo, { ...r, debe_cambiar_clave: true, creada_ms: Date.now() }); claves.set(k.id, '7391'); anotar('cuenta_creada', k.id); return { cuenta: pub(k), clave_provisoria: '7391' }; }
    const k = de(id), que = p.slice(2).join('/');
    if (!que) return structuredClone({ cuenta: pub(k), movimientos: movs.filter(m => m.cuenta_id === id).sort((x, y) => y.ms - x.ms), ventas: ordenes.filter(o => o.cuenta_id === id), auditoria: aud.filter(x => x.cuenta_id === id) });
    if (que === 'editar') { if (q.tipo === 'prepago' && k.saldo - k.reservado < 0) mal('La cuenta debe plata. Registrá el pago antes de pasarla a prepago.'); Object.assign(k, q); anotar('cuenta_editada', id); }
    if (que === 'estado') { k.estado = q.estado; anotar(q.estado === 'activa' ? 'cuenta_reactivada' : 'cuenta_suspendida', id, { motivo: q.motivo }); }
    if (que === 'desbloquear') { k.bloqueada = false; anotar('clave_desbloqueada', id); }
    if (que === 'clave/ver') { anotar('clave_vista', id); return { clave: claves.get(id) }; }
    if (que === 'clave/restablecer') { claves.set(id, '7391'); k.debe_cambiar_clave = true; anotar('clave_restablecida', id); return { cuenta: pub(k), clave_provisoria: '7391' }; }
    if (que === 'movimientos') { if (q.importe < 0 && q.forma !== 'correccion') mal('Importe inválido. Para restar saldo elegí «Corrección».'); if (k.tipo === 'prepago' && disp(k) + q.importe < 0) mal('No alcanza el saldo. Una cuenta prepaga no puede quedar negativa.'); mover(k, q.importe, { tipo: 'ajuste', motivo: q.motivo, forma: q.forma, usuario: quien, ms: Date.now() }); }
    return { cuenta: pub(k) };
  };
}
