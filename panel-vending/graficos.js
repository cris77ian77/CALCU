// Gráficos del panel en SVG/HTML propio (sin librerías). Cada marca lleva data-tip (tooltip)
// y data-det (abre el detalle que la compone). El texto usa tinta de texto, no el color de la serie.

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { esc };

// Barras verticales con eje y recesivo. items: [{ et, valor, tip, det }]
export function barras(items, { fmt = x => x, alto = 220, ancho: W = 720, etiquetas = 12, vacio = 'Sin ventas en el período' } = {}) {
  if (!items.length || items.every(i => !i.valor)) return `<div class="vacio">${esc(vacio)}</div>`;
  const H = alto, ml = W < 500 ? 34 : 52, mr = 8, mt = 10, mb = 26;
  const max = Math.max(...items.map(i => i.valor)) || 1;
  const paso = escalon(max), top = Math.ceil(max / paso) * paso;
  const ancho = (W - ml - mr) / items.length, bw = Math.max(2, Math.min(36, ancho - 2));
  const y = v => mt + (H - mt - mb) * (1 - v / top);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="svg" role="img" preserveAspectRatio="none">`;
  for (let v = 0; v <= top + 1e-9; v += paso) {
    s += `<line x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? 'base' : 'grid'}"/>`;
    s += `<text x="${ml - 6}" y="${y(v) + 4}" class="eje" text-anchor="end">${esc(fmt(v, true))}</text>`;
  }
  const cada = Math.ceil(items.length / etiquetas);
  items.forEach((it, i) => {
    const x = ml + i * ancho + (ancho - bw) / 2, yy = y(it.valor), h = Math.max(0, y(0) - yy);
    if (h > 0) s += `<path d="${barraRedondeada(x, yy, bw, h)}" class="m1"/>`;
    // El área tocable llega hasta el borde de abajo: el número del eje no es un texto aparte que el celular pueda buscar.
    s += `<rect x="${ml + i * ancho}" y="${mt}" width="${ancho}" height="${H - mt}" class="hit" data-tip="${esc(it.tip)}"${it.det != null ? ` data-det="${esc(it.det)}"` : ''}/>`;
    if (i % cada === 0) s += `<text x="${ml + i * ancho + ancho / 2}" y="${H - 8}" class="eje" text-anchor="middle">${esc(it.et)}</text>`;
  });
  return s + '</svg>';
}
function barraRedondeada(x, y, w, h) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function escalon(max) {
  const bruto = max / 4, p = Math.pow(10, Math.floor(Math.log10(bruto || 1))), n = bruto / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

// Ranking horizontal en HTML. items: [{ nombre, valor, txt, det }]
export function ranking(items, { vacio = 'Sin datos en el período' } = {}) {
  if (!items.length) return `<div class="vacio">${esc(vacio)}</div>`;
  const max = Math.max(...items.map(i => i.valor)) || 1;
  return '<div class="rank">' + [...items].sort((a, b) => b.valor - a.valor).map(i => `
    <button class="rank-f" ${i.det != null ? `data-det="${esc(i.det)}"` : ''} data-tip="${esc(i.tip || i.nombre + ': ' + i.txt)}">
      <span class="rank-n">${esc(i.nombre)}</span>
      <span class="rank-b"><span style="width:${Math.max(1, i.valor / max * 100)}%"></span></span>
      <span class="rank-v">${esc(i.txt)}</span>
    </button>`).join('') + '</div>';
}

// Proporción en una barra apilada con separación de 2 px y leyenda con texto.
export function proporcion(partes) {
  const tot = partes.reduce((s, p) => s + p.valor, 0);
  if (!tot) return '<div class="vacio">Sin ventas en el período</div>';
  const barra = partes.filter(p => p.valor > 0).map(p =>
    `<span class="seg ${p.clase}" style="flex:${p.valor}" data-tip="${esc(p.nombre + ': ' + p.txt + ' (' + Math.round(p.valor / tot * 100) + ' %)')}"${p.det != null ? ` data-det="${esc(p.det)}"` : ''}></span>`).join('');
  const ley = partes.map(p => `<span class="ley"><i class="${p.clase}"></i>${esc(p.nombre)} · <b>${Math.round(p.valor / tot * 100)} %</b> <span class="muted">${esc(p.txt)}</span></span>`).join('');
  return `<div class="prop">${barra}</div><div class="leyenda">${ley}</div>`;
}

// Gráfico de torta (anillo) de una parte del todo: pocas porciones (hasta 4), separadas por una línea del color del fondo,
// con el total en el centro, porcentaje y monto en la leyenda (no solo el color) y el detalle al pasar el mouse.
export function torta(partes, { centro = '', subcentro = '', vacio = 'Sin datos en el período' } = {}) {
  const ps = partes.filter(p => p.valor > 0), tot = ps.reduce((s, p) => s + p.valor, 0);
  if (!tot) return `<div class="vacio">${esc(vacio)}</div>`;
  const R = 90, r = 56, c = 100, pct = p => Math.round(p.valor / tot * 100);
  const punto = (a, rad) => [c + rad * Math.sin(a), c - rad * Math.cos(a)].map(n => n.toFixed(2)).join(' ');
  let a0 = 0;
  const porciones = ps.map(p => {
    const tip = esc(p.nombre + ': ' + p.txt + ' (' + pct(p) + ' %)');
    if (ps.length === 1) return `<circle class="${p.clase}" cx="${c}" cy="${c}" r="${(R + r) / 2}" data-tip="${tip}"/>`;
    const a1 = a0 + p.valor / tot * 2 * Math.PI, g = a1 - a0 > Math.PI ? 1 : 0;
    const d = `M ${punto(a0, R)} A ${R} ${R} 0 ${g} 1 ${punto(a1, R)} L ${punto(a1, r)} A ${r} ${r} 0 ${g} 0 ${punto(a0, r)} Z`;
    a0 = a1;
    return `<path class="${p.clase}" d="${d}" data-tip="${tip}"/>`;
  }).join('');
  const ley = partes.map(p => `<span class="ley"><i class="${p.clase}"></i>${esc(p.nombre)} · <b>${p.valor > 0 ? pct(p) : 0} %</b> <span class="muted">${esc(p.txt)}</span></span>`).join('');
  return `<div class="torta"><svg viewBox="0 0 200 200" role="img" aria-label="${esc(partes.map(p => p.nombre + ' ' + (p.valor > 0 ? pct(p) : 0) + ' %').join(', '))}">${porciones}
    <text x="100" y="${subcentro ? 96 : 104}" class="t-centro">${esc(centro)}</text>${subcentro ? `<text x="100" y="116" class="t-sub">${esc(subcentro)}</text>` : ''}</svg>
    <div class="leyenda leyenda-col">${ley}</div></div>`;
}

// Mapa de calor día × hora (secuencial de un solo tono).
const PASOS = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'];
// porDia: una fila por día del período (etiqueta más ancha, celdas bajas y el total del día a la derecha). prefijo: el de data-det.
export function calor(grid, dias, { fmtTip, porDia = false, prefijo = 'calor', titulos = [] }) {
  const max = Math.max(1, ...grid.flat().map(c => c.ventas));
  let s = `<div class="calor-box"><div class="calor${porDia ? ' calor-dias' : ''}"><span></span>`;
  for (let h = 0; h < 24; h++) s += `<span class="hr${h % 6 ? ' hr-fino' : ''}">${h % 3 === 0 ? h : ''}</span>`;
  if (porDia) s += '<span class="hr tot">Total</span>';
  grid.forEach((fila, d) => {
    s += `<span class="et${titulos[d] ? ' marca' : ''}"${titulos[d] ? ` data-tip="${esc(titulos[d])}"` : ''}>${esc(dias[d])}</span>`;
    fila.forEach((c, h) => {
      const bg = c.ventas ? PASOS[Math.min(PASOS.length - 1, Math.floor(c.ventas / max * (PASOS.length - 1) + 0.0001))] : 'var(--vacio-celda)';
      s += `<span class="cel" style="background:${bg}" data-tip="${esc(fmtTip(d, h, c))}"${c.ventas ? ` data-det="${prefijo}:${d}:${h}"` : ''}></span>`;
    });
    if (porDia) s += `<span class="tot">${fila.reduce((t, c) => t + c.ventas, 0) || '—'}</span>`;
  });
  s += '</div><div class="escala"><span class="muted">Menos</span>' + PASOS.map(p => `<i style="background:${p}"></i>`).join('') + '<span class="muted">Más</span></div></div>';
  return s;
}

// Recta de tendencia (mínimos cuadrados) de los puntos { x, y }: { a, b, en(x) }. null si no hay cómo calcularla.
export function tendencia(puntos) {
  const n = puntos.length; if (n < 3) return null;
  const mx = puntos.reduce((s, p) => s + p.x, 0) / n, my = puntos.reduce((s, p) => s + p.y, 0) / n;
  const sxx = puntos.reduce((s, p) => s + (p.x - mx) ** 2, 0); if (!(sxx > 0)) return null;
  const b = puntos.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx, a = my - b * mx;
  return { a, b, en: x => Math.max(0, a + b * x) };
}
// Dispersión: temperatura máxima del día (x) contra ventas del día (y). fmtTend(x, y): lo que da la recta a esa temperatura.
export function dispersion(puntos, { fmtTip, fmtTend }) {
  if (puntos.length < 3) return '<div class="vacio">Faltan días con temperatura para comparar</div>';
  const W = 720, H = 240, ml = 44, mr = 12, mt = 10, mb = 34;
  const xs = puntos.map(p => p.x), ys = puntos.map(p => p.y);
  const x0 = Math.floor(Math.min(...xs) - 1), x1 = Math.ceil(Math.max(...xs) + 1);
  const ymax = Math.max(1, ...ys), paso = escalon(ymax), top = Math.ceil(ymax / paso) * paso;
  const X = v => ml + (W - ml - mr) * (v - x0) / (x1 - x0), Y = v => mt + (H - mt - mb) * (1 - v / top);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="svg" role="img">`;
  for (let v = 0; v <= top + 1e-9; v += paso) s += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" class="${v ? 'grid' : 'base'}"/><text x="${ml - 6}" y="${Y(v) + 4}" class="eje" text-anchor="end">${v}</text>`;
  for (let t = Math.ceil(x0 / 2) * 2; t <= x1; t += 2) s += `<text x="${X(t)}" y="${H - 16}" class="eje" text-anchor="middle">${t}°</text>`;
  s += `<text x="${(ml + W - mr) / 2}" y="${H - 2}" class="eje" text-anchor="middle">Temperatura máxima del día (°C)</text>`;
  const t = tendencia(puntos);
  if (t) {
    s += `<line x1="${X(x0)}" y1="${Y(t.en(x0))}" x2="${X(x1)}" y2="${Y(t.en(x1))}" class="tend"/>`;
    // en cualquier parte del gráfico: cuánto da la recta a esa temperatura
    if (fmtTend) for (let x = x0; x < x1; x++) s += `<g class="tend-zona"><rect x="${X(x)}" y="${mt}" width="${X(x + 1) - X(x)}" height="${H - mt - mb}" class="hit" data-tip="${esc(fmtTend(x + 0.5, t.en(x + 0.5)))}"/><circle cx="${X(x + 0.5)}" cy="${Y(t.en(x + 0.5))}" r="4" class="tend-pt"/></g>`;
  }
  // el punto lleva alrededor una zona invisible más grande: con 5 px costaba acertarle
  for (const p of puntos) { const at = `data-tip="${esc(fmtTip(p, t ? t.en(p.x) : null))}"${p.det ? ` data-det="${esc(p.det)}"` : ''}`; s += `<g class="pt-g" ${at}><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="13" class="pt-zona"/><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="5" class="pt"/></g>`; }
  return s + '</svg>';
}

// Nube de puntos: horario del día (0 a 24) contra temperatura. Un punto por fallo.
export function nubeFallos(puntos, { vacio = 'Sin fallos para dibujar' } = {}) {
  const ps = (puntos || []).filter(p => p && Number.isFinite(p.hora) && Number.isFinite(p.T));
  if (!ps.length) return `<div class="vacio">${esc(vacio)}</div>`;
  const W = 720, H = 260, ml = 44, mr = 14, mt = 12, mb = 36;
  let tMin = Math.min(...ps.map(p => p.T)), tMax = Math.max(...ps.map(p => p.T));
  if (tMax - tMin < 2) { tMin -= 1; tMax += 1; }
  const pad = Math.max(1, (tMax - tMin) * 0.12);
  tMin = Math.floor(tMin - pad); tMax = Math.ceil(tMax + pad);
  const paso = escalon(tMax - tMin);
  tMin = Math.floor(tMin / paso) * paso; tMax = Math.ceil(tMax / paso) * paso;
  if (tMax <= tMin) tMax = tMin + paso;
  const X = h => ml + (W - ml - mr) * Math.min(1, Math.max(0, h / 24));
  const Y = v => mt + (H - mt - mb) * (1 - (v - tMin) / (tMax - tMin));
  let s = `<svg viewBox="0 0 ${W} ${H}" class="svg svg-fallos" role="img">`;
  for (let v = tMin; v <= tMax + 1e-9; v += paso) s += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" class="${v === tMin ? 'base' : 'grid'}"/><text x="${ml - 6}" y="${Y(v) + 4}" class="eje" text-anchor="end">${Math.round(v)}°</text>`;
  for (let h = 0; h <= 24; h += 3) s += `<text x="${X(h)}" y="${H - 16}" class="eje" text-anchor="middle">${h}</text>`;
  s += `<text x="${(ml + W - mr) / 2}" y="${H - 2}" class="eje" text-anchor="middle">Hora del día</text>`;
  for (const p of ps) s += `<circle cx="${X(p.hora).toFixed(1)}" cy="${Y(p.T).toFixed(1)}" r="5.5" class="pt falla${p.tipo ? ' f-' + p.tipo : ''}" data-tip="${esc(p.tip || '')}"/>`;
  return s + '</svg>';
}

// Línea en el tiempo (stock del depósito). serie [{ ms, kg }] · bandas [{ desde, hasta, clase }] detrás (marcha, falla)
// · marcas [{ ms, kg, clase, tip }] (avisos de la máquina) · muestras [{ desde, hasta, tip }] (zonas para el tooltip) · ticks [{ ms, et }]
// · temp [{ ms, T }] opcional: temperatura en °C con eje propio a la derecha (no cambia la escala de kilos)
export function linea({ serie, desde, hasta, max, bandas = [], marcas = [], muestras = [], ticks = [], fmtY = v => v, alto = 240, ancho: W = 720, vacio = 'Sin datos', tope = true, temp = null }) {
  // un punto con kg null corta la línea (tramo sin dato): cada pedazo se dibuja aparte
  const tramos = [];
  for (const p of serie) {
    if (p.kg == null) { if (tramos.length && tramos[tramos.length - 1].length) tramos.push([]); }
    else {
      const last = tramos[tramos.length - 1];
      if (!tramos.length || !last.length || !!last[0].incierto !== !!p.incierto) tramos.push([]);
      tramos[tramos.length - 1].push(p);
    }
  }
  const pedazos = tramos.filter(t => t.length);
  if (!pedazos.length || hasta <= desde) return `<div class="vacio">${esc(vacio)}</div>`;
  const serieT = (temp || []).filter(p => p && p.T != null && Number.isFinite(p.T) && p.ms >= desde && p.ms <= hasta);
  const conTemp = serieT.length > 0;
  const H = alto, ml = 44, mr = conTemp ? 40 : 10, mt = 12, mb = 26;
  const paso = escalon(max || 1), top = Math.ceil((max || 1) / paso) * paso;
  const X = ms => ml + (W - ml - mr) * Math.min(1, Math.max(0, (ms - desde) / (hasta - desde)));
  const Y = v => mt + (H - mt - mb) * (1 - v / top);
  let tMin = 0, tMax = 1, Yt = () => 0, pasoT = 1;
  if (conTemp) {
    tMin = Math.min(...serieT.map(p => p.T)); tMax = Math.max(...serieT.map(p => p.T));
    if (tMax - tMin < 2) { tMin -= 1; tMax += 1; }
    const pad = Math.max(1, (tMax - tMin) * 0.12);
    tMin = Math.floor(tMin - pad); tMax = Math.ceil(tMax + pad);
    pasoT = escalon(tMax - tMin);
    tMin = Math.floor(tMin / pasoT) * pasoT; tMax = Math.ceil(tMax / pasoT) * pasoT;
    if (tMax <= tMin) tMax = tMin + pasoT;
    Yt = v => mt + (H - mt - mb) * (1 - (v - tMin) / (tMax - tMin));
  }
  let s = `<svg viewBox="0 0 ${W} ${H}" class="svg" role="img">`;
  for (const b of bandas) if (b.hasta > desde && b.desde < hasta) {
    const x = X(b.desde), w = Math.max(0.5, X(b.hasta) - X(b.desde));
    s += `<rect x="${x}" y="${mt}" width="${w}" height="${H - mt - mb}" class="bnd ${b.clase}"/>`;
    // franja superior: la falla de venta se lee aunque el fondo siga mostrando si fabrica o no
    if (/^falla_venta/.test(b.clase)) s += `<rect x="${x}" y="${mt}" width="${Math.max(w, 3)}" height="10" class="bnd falla_venta_franja${b.clase.slice(11)}"/>`;
  }
  for (let v = 0; v <= top + 1e-9; v += paso) s += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" class="${v ? 'grid' : 'base'}"/><text x="${ml - 6}" y="${Y(v) + 4}" class="eje" text-anchor="end">${esc(fmtY(v))}</text>`;
  if (conTemp) {
    for (let v = tMin; v <= tMax + 1e-9; v += pasoT) s += `<text x="${W - mr + 6}" y="${Yt(v) + 4}" class="eje temp" text-anchor="start">${esc(Math.round(v) + '°')}</text>`;
  }
  if (max && tope) s += `<line x1="${ml}" x2="${W - mr}" y1="${Y(max)}" y2="${Y(max)}" class="tope"/>`;
  for (const t of pedazos) {
    const d = t.map((p, i) => (i ? 'L' : 'M') + X(p.ms).toFixed(1) + ',' + Y(p.kg).toFixed(1)).join('');
    const ult = t[t.length - 1], pri = t[0];
    s += `<path d="${d}L${X(ult.ms).toFixed(1)},${Y(0)}L${X(pri.ms).toFixed(1)},${Y(0)}Z" class="area"/><path d="${d}" class="${pri.incierto ? 'lin-incierta' : 'lin'}"/>`;
  }
  if (conTemp) {
    const cortes = [];
    for (const p of serieT) {
      const last = cortes[cortes.length - 1];
      if (!last || (last.length && p.ms - last[last.length - 1].ms > 1.5 * 3600000)) cortes.push([p]);
      else last.push(p);
    }
    for (const t of cortes.filter(x => x.length)) {
      if (t.length === 1) s += `<circle cx="${X(t[0].ms).toFixed(1)}" cy="${Yt(t[0].T).toFixed(1)}" r="2.5" class="pt-temp"/>`;
      else s += `<path d="${t.map((p, i) => (i ? 'L' : 'M') + X(p.ms).toFixed(1) + ',' + Yt(p.T).toFixed(1)).join('')}" class="lin-temp"/>`;
    }
  }
  for (const t of ticks) s += `<text x="${X(t.ms)}" y="${H - 8}" class="eje" text-anchor="middle">${esc(t.et)}</text>`;
  for (const m of muestras) s += `<rect x="${X(m.desde)}" y="${mt}" width="${Math.max(0.5, X(m.hasta) - X(m.desde))}" height="${H - mt - mb}" class="hit" data-tip="${esc(m.tip)}"/>`;
  for (const m of marcas) s += `<circle cx="${X(m.ms)}" cy="${Y(m.kg)}" r="5" class="mk ${m.clase}" data-tip="${esc(m.tip)}"/>`;
  return s + '</svg>';
}

// Tooltip único para todo el panel. Con el mouse sigue al cursor. Con el dedo queda fijo al tocar,
// porque en el celular no hay "hover" y Chrome, si el número del eje es texto, abre "Presiona para buscar".
const MARCA_GRAFICO = '.svg [data-tip], .calor [data-tip], .torta [data-tip], .seg[data-tip], .prod-barra [data-tip]';
export function activarTooltips(raiz) {
  const tip = document.createElement('div'); tip.className = 'tooltip'; tip.hidden = true; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip);
  let anclado = null, toque = null, fueToque = false;
  const tactil = e => e.pointerType === 'touch' || e.pointerType === 'pen';
  const colocar = (cx, cy) => {
    const w = tip.offsetWidth, h = tip.offsetHeight, m = 8;
    const left = Math.max(m, Math.min(cx - w / 2, window.innerWidth - w - m));
    let top = cy - h - 14;
    if (top < m) top = Math.min(cy + 18, window.innerHeight - h - m);
    tip.style.transform = `translate(${left}px, ${top}px)`;
  };
  const mostrar = (el, x, y) => {
    const txt = el?.dataset?.tip;
    if (!txt) { tip.hidden = true; anclado = null; return; }
    tip.textContent = txt; tip.hidden = false; colocar(x, y);
  };
  raiz.addEventListener('pointerover', e => {
    if (tactil(e) || anclado) return;
    const el = e.target.closest('[data-tip]'); if (!el) return;
    mostrar(el, e.clientX, e.clientY);
  });
  raiz.addEventListener('pointermove', e => {
    if (anclado || tip.hidden || tactil(e)) return;
    colocar(e.clientX, e.clientY);
  });
  raiz.addEventListener('pointerout', e => {
    if (anclado) return;
    if (e.target.closest('[data-tip]') && !e.relatedTarget?.closest?.('[data-tip]')) tip.hidden = true;
  });
  raiz.addEventListener('pointerdown', e => {
    if (!tactil(e)) { fueToque = false; return; }
    toque = { x: e.clientX, y: e.clientY };
    fueToque = true;
  });
  raiz.addEventListener('pointerup', e => {
    if (!tactil(e)) return;
    const movido = toque && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > 12;
    toque = null;
    if (movido) return;
    const el = e.target.closest('[data-tip]');
    if (!el) { tip.hidden = true; anclado = null; return; }
    anclado = el;
    mostrar(el, e.clientX, e.clientY);
  });
  // El tap en una barra o un cuadro muestra el dato y no abre el listado (eso queda para el mouse).
  raiz.addEventListener('click', e => {
    if (!fueToque) return;
    fueToque = false;
    if (e.target.closest(MARCA_GRAFICO)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  raiz.addEventListener('contextmenu', e => { if (e.target.closest('.svg, .calor, .torta, .prod-barra, .rank, .prop')) e.preventDefault(); });
  raiz.addEventListener('selectstart', e => { if (e.target.closest('.svg, .calor, .torta, .prod-barra, .rank, .prop')) e.preventDefault(); });
  window.addEventListener('scroll', () => { if (anclado) { tip.hidden = true; anclado = null; } }, true);
}
