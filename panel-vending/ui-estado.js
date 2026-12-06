// El panel vuelve a dibujar el HTML en cada dato nuevo. Estos helpers recuerdan
// qué desplegable estaba abierto y cuánto se había scrolleado cada tabla,
// para reponerlo después del redibujado. Se olvida solo cuando el usuario lo cierra.

export function claveDetalle({ persist, resumen, tarjeta } = {}) {
  if (persist) return 'p:' + persist;
  const texto = String(resumen || '').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  return 'd:' + String(tarjeta || '').replace(/\s+/g, ' ').trim() + '|' + texto;
}

export function claveScroll({ persist, tarjeta, encabezado, indice } = {}) {
  if (persist) return 'p:' + persist;
  const enc = String(encabezado || '').replace(/\s+/g, ' ').trim();
  return 's:' + String(tarjeta || '').replace(/\s+/g, ' ').trim() + '|' + enc + '|' + (indice ?? 0);
}

// Los que están en pantalla se actualizan. Los de otra solapa, que no están en el DOM, se conservan.
export function fusionarAbiertos(previos, presentes) {
  const next = new Set(previos || []);
  for (const d of presentes || []) {
    if (!d || !d.clave) continue;
    if (d.abierto) next.add(d.clave);
    else next.delete(d.clave);
  }
  return next;
}

export function fusionarScrolls(previos, presentes) {
  const next = new Map(previos || []);
  for (const s of presentes || []) {
    if (s && s.clave) next.set(s.clave, s.scrollLeft || 0);
  }
  return next;
}

export function debeEstarAbierto(abiertos, clave) {
  return !!(abiertos && abiertos.has(clave));
}

export function scrollDe(scrolls, clave) {
  if (!scrolls || !scrolls.has(clave)) return 0;
  return scrolls.get(clave) || 0;
}
