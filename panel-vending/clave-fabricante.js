// Clave de fabricante (17/12/2026): «Bloquear» y «Desbloquear» una máquina de hielo piden la clave del fabricante.
// El mismo archivo lo usan el panel (navegador) y el servidor polair-hielo (Node 24): los dos tienen crypto.subtle.
//  - La clave nunca viaja ni se guarda en texto. El servidor guarda solo su huella (PBKDF2-SHA256 con sal) en secretos/.
//  - El panel calcula la huella en el navegador y firma ESA orden (máquina, acción, dato, usuario, hora) con HMAC.
//    Quien lea la orden en Firestore no puede sacar la clave ni usar la firma para otra orden u otro usuario.
//  - El cambio de clave viaja cifrado con la huella de la clave anterior (solo el servidor la tiene).
//  - 5 intentos equivocados seguidos de un mismo usuario frenan sus órdenes con clave 15 minutos.
export const ITER = 210000;
export const MAX_FALLOS = 5;
export const FRENO_MS = 15 * 60000;
export const LARGO_MIN = 6;
export const COL = { publica: 'vending_fabricante', cambios: 'vending_clave_cambios' };
export const DOC_PUBLICO = 'clave';
export const DATOS_CON_CLAVE = ['4', '5'];   // 4 = Bloquear la máquina, 5 = Desbloquear la máquina

export const pideClave = c => c?.accion === 'control' && DATOS_CON_CLAVE.includes(String(c.dato));

const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const deHex = h => new Uint8Array(String(h).match(/../g).map(x => parseInt(x, 16)));
export const esHex = (h, n) => typeof h === 'string' && h.length === n && /^[0-9a-f]+$/.test(h);

export const nuevaSal = () => hex(crypto.getRandomValues(new Uint8Array(16)));

// Huella de la clave: 32 bytes en hex. Es lo único que guarda el servidor.
export async function huella(clave, salHex, iter = ITER) {
  const k = await crypto.subtle.importKey('raw', enc.encode(String(clave).normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: deHex(salHex), iterations: iter }, k, 256));
}
async function hmac(hHex, txt) {
  const k = await crypto.subtle.importKey('raw', deHex(hHex), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(txt)));
}
// Comparación que tarda lo mismo aunque difieran al principio.
export function igual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const xorHex = (a, b) => hex(deHex(a).map((x, i) => x ^ deHex(b)[i]));

// ---- órdenes a la máquina ----
export const textoOrden = c => ['orden', c.maquina_id, c.accion, c.dato, c.uid, c.ms].join('|');
export const firmarOrden = (h, c) => hmac(h, textoOrden(c));
export async function ordenValida(h, c) { return esHex(c?.firma, 64) && igual(await firmarOrden(h, c), c.firma); }

// ---- cambio de clave ----
const textoCambio = (c, tipo) => [tipo, c.uid, c.ms, c.nueva_sal].join('|');
// c = { uid, ms, nueva_sal }. Devuelve { firma, nueva } para guardar junto con c.
export async function armarCambio(hVieja, hNueva, c) {
  return { firma: await hmac(hVieja, textoCambio(c, 'cambio')), nueva: xorHex(hNueva, await hmac(hVieja, textoCambio(c, 'cifra'))) };
}
// Devuelve la huella nueva si la firma es de la clave actual; si no, null.
export async function abrirCambio(hVieja, c) {
  if (!esHex(c?.firma, 64) || !esHex(c?.nueva, 64) || !esHex(c?.nueva_sal, 32)) return null;
  if (!igual(await hmac(hVieja, textoCambio(c, 'cambio')), c.firma)) return null;
  return xorHex(c.nueva, await hmac(hVieja, textoCambio(c, 'cifra')));
}

// ---- freno por intentos equivocados (por usuario) ----
// reg = { n, hasta } del usuario (o undefined). Devuelve los ms que faltan si está frenado, o 0.
export const frenadoMs = (reg, ahora) => reg?.hasta && reg.hasta > ahora ? reg.hasta - ahora : 0;
export function anotarFallo(reg, ahora) {
  const base = reg?.hasta && reg.hasta <= ahora ? { n: 0 } : (reg || { n: 0 });   // pasado el freno se empieza de cero
  const n = (base.n || 0) + 1;
  return n >= MAX_FALLOS ? { n, hasta: ahora + FRENO_MS } : { n };
}
export function validarNueva(nueva, repetida) {
  const s = String(nueva || '');
  if (s.length < LARGO_MIN) return `La clave nueva tiene que tener al menos ${LARGO_MIN} caracteres.`;
  if (s !== String(repetida || '')) return 'La clave nueva y la repetida no coinciden.';
  return '';
}
