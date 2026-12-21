// Vista compacta del panel del fabricante (21/12/2026, pedido de Cristian: "demasiado texto; que se abra cuando cliqueo,
// que se vea dónde, y las listas largas con 5 ítems y un desplegable").
// Se aplica una sola vez, después de dibujar cada solapa: así vale también para las tarjetas que se agreguen más adelante.
//   · Explicaciones (.ayuda) → botón «Ver explicación» que las abre: las del encabezado de la tarjeta (.cab) siempre, las sueltas
//     si son largas. Lo que es un dato y no una explicación queda a la vista: <span data-dato> dentro del texto, o p.ayuda.dato
//     entero. Tampoco se tocan las que tienen id (las cambia el código) ni los avisos.
//   · Tablas y listas con más de 5 ítems → los primeros 5 y un botón con cuántos faltan. Los ítems en falla o aviso no se esconden.
//     data-completa en la tabla o lista la deja entera (totales que suman, casillas para tildar).
export const MAX_ITEMS = 5, LARGO_AYUDA = 80, LARGO_CABECERA = 40;

export const esExplicacionLarga = (t, cabecera = false) => String(t || '').replace(/\s+/g, ' ').trim().length >= (cabecera ? LARGO_CABECERA : LARGO_AYUDA);
// alertas: por cada ítem, true si no se puede esconder. Devuelve los índices que se esconden.
export function indicesOcultos(alertas, max = MAX_ITEMS) {
  if (alertas.length <= max) return [];
  return alertas.map((a, i) => (i >= max && !a ? i : -1)).filter(i => i >= 0);
}
export const textoBotonLista = (ocultos, abierta) => abierta ? 'Mostrar menos' : `Ver ${ocultos} más`;
export const claveLista = (tarjeta, encabezado, indice) =>
  [tarjeta, encabezado].map(x => String(x || '').replace(/\s+/g, ' ').trim()).join('|') + '|' + indice;

const tituloDe = el => el.closest('.card')?.querySelector('h2')?.textContent || el.closest('form')?.querySelector('h2')?.textContent || '';

function compactarTextos(root) {
  const porTarjeta = new Map();
  for (const p of [...root.querySelectorAll('p.ayuda:not(.dato)')]) {
    if (p.id || p.querySelector('[id]') || p.closest('details')) continue;
    const doc = p.ownerDocument, datos = [...p.querySelectorAll('[data-dato]')];
    let resto = p.textContent;
    datos.forEach(d => { resto = resto.replace(d.textContent, ''); });
    if (!esExplicacionLarga(resto, p.matches('.cab'))) continue;
    if (datos.length) {
      const fijo = doc.createElement('p');
      fijo.className = 'ayuda dato'; fijo.style.cssText = p.style.cssText;
      datos.forEach(d => fijo.append(d, ' '));
      p.before(fijo);
    }
    // dos explicaciones seguidas van en el mismo desplegable
    const previo = p.previousElementSibling;
    if (previo && previo.matches('details.info')) { previo.append(p); continue; }
    const titulo = tituloDe(p), n = porTarjeta.get(titulo) || 0;
    porTarjeta.set(titulo, n + 1);
    const det = doc.createElement('details'), sum = doc.createElement('summary');
    det.className = 'info'; det.dataset.persist = 'info|' + titulo + '|' + n; det.style.cssText = p.style.cssText;
    sum.textContent = 'Ver explicación';
    p.before(det); det.append(sum, p); p.removeAttribute('style');
  }
}
function compactarListas(root, abiertas) {
  const porTarjeta = new Map();
  for (const caja of root.querySelectorAll('table.tabla, ul.act-lista, .app-filas')) {
    // ni lo que ya está en un desplegable, ni formularios, ni casillas para tildar, ni los botones del control remoto
    if (caja.closest('details, form, [data-completa]') || caja.querySelector('input')) continue;
    if (caja.matches('.app-filas') && caja.querySelector('button')) continue;
    const items = caja.matches('table') ? [...caja.querySelectorAll(':scope > tbody > tr')] : [...caja.children];
    const ocultos = indicesOcultos(items.map(x => x.matches('.banda-ahora') || !!x.querySelector('.val.alarma, .val.aviso')));
    if (!ocultos.length) continue;
    const titulo = tituloDe(caja), n = porTarjeta.get(titulo) || 0;
    porTarjeta.set(titulo, n + 1);
    const clave = claveLista(titulo, caja.querySelector('thead')?.textContent, n);
    const btn = caja.ownerDocument.createElement('button');
    btn.type = 'button'; btn.className = 'btn-mas';
    const pintar = () => {
      const abierta = abiertas.has(clave);
      ocultos.forEach(i => { items[i].hidden = !abierta; });
      btn.textContent = textoBotonLista(ocultos.length, abierta);
      btn.setAttribute('aria-expanded', String(abierta));
    };
    btn.addEventListener('click', () => {
      if (abiertas.has(clave)) abiertas.delete(clave); else abiertas.add(clave);
      pintar();
      if (!abiertas.has(clave)) btn.scrollIntoView({ block: 'nearest' });
    });
    pintar();
    (caja.closest('.tabla-scroll') || caja).after(btn);
  }
}
export function compactar(root, abiertas) {
  if (!root) return;
  compactarTextos(root);
  compactarListas(root, abiertas);
}
