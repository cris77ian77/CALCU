// node --test panel-vending/pruebas/ingreso-clave.test.mjs
// Ingreso con email y clave (panel 3.13.0, 11/12/2026): visible para clientes, la clave la crea la persona por mail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

test('la pantalla de ingreso muestra email y clave a la vista, con «Crear mi clave»', () => {
  const login = html.slice(html.indexOf('<section id="login"'), html.indexOf('</section>', html.indexOf('<section id="login"')));
  assert.match(login, /<form id="form-pass"/);
  assert.match(login, /id="btn-crear-clave"/);
  assert.doesNotMatch(login, /Equipo Polair/);
  // el formulario de clave no queda escondido dentro de un <details>
  const antesDelForm = login.slice(0, login.indexOf('id="form-pass"'));
  assert.equal((antesDelForm.match(/<details/g) || []).length, (antesDelForm.match(/<\/details>/g) || []).length);
});

test('crear la clave: cuenta aparte con clave al azar y mail para que la persona elija la suya', () => {
  const i = app.indexOf("$('#btn-crear-clave')");
  assert.ok(i > 0);
  const bloque = app.slice(i, app.indexOf('\n});', i));
  assert.match(bloque, /initializeApp\(fb\.config, 'alta-clave'\)/);
  assert.match(bloque, /crypto\.getRandomValues/);
  assert.match(bloque, /auth\/email-already-in-use/);
  assert.match(bloque, /signOut\(auth2\)/);
  assert.match(bloque, /sendPasswordResetEmail\(fb\.auth, email/);
  assert.match(app, /fb\.auth\.languageCode = 'es'/);
});

test('con clave: pide confirmar el email y respeta permitir_link del acceso', () => {
  const i = app.indexOf('async function entrar(');
  const f = app.slice(i, app.indexOf('\nfunction sinAcceso', i));
  assert.match(f, /signInProvider/);
  assert.match(f, /sendEmailVerification/);
  assert.match(f, /prov !== 'google\.com' && !ac\.data\(\)\.permitir_link/);
  // el chequeo del email va después del de admin (el equipo Polair entra igual que antes)
  assert.ok(f.indexOf("rol === 'admin'") < f.indexOf('sendEmailVerification'));
});

test('los accesos nuevos vienen con email y clave permitidos; los existentes conservan lo que tenían', () => {
  assert.match(app, /name="permitir_link" \$\{\(email \? a\.permitir_link : true\) \? 'checked' : ''\}/);
});
