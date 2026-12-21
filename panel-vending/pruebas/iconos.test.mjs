// El celular cachea los PNG un año. Los íconos del cubo tienen que pedirse con nombres nuevos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const raiz = new URL('../', import.meta.url);
const leer = n => readFileSync(new URL(n, raiz), 'utf8');

test('manifest, apple-touch-icon, favicon y avisos usan los archivos nuevos del cubo', () => {
  const html = leer('index.html');
  const manifest = JSON.parse(leer('manifest.json'));
  const sw = leer('sw.js');
  const nuevos = [
    'iconos/cubo-192.png',
    'iconos/cubo-512.png',
    'iconos/cubo-maskable-512.png',
    'iconos/apple-touch-icon-cubo.png',
    'iconos/insignia-cubo-96.png',
  ];
  for (const n of nuevos) assert.equal(existsSync(new URL(n, raiz)), true, n);
  assert.deepEqual(manifest.icons.map(i => i.src), ['iconos/cubo-192.png', 'iconos/cubo-512.png', 'iconos/cubo-maskable-512.png']);
  assert.match(html, /rel="apple-touch-icon" href="iconos\/apple-touch-icon-cubo\.png"/);
  assert.match(html, /rel="icon" type="image\/png" href="iconos\/cubo-192\.png"/);
  assert.match(sw, /iconos\/cubo-192\.png/);
  assert.match(sw, /iconos\/insignia-cubo-96\.png/);
  const refs = html + JSON.stringify(manifest) + sw;
  for (const viejo of ['iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/icono-maskable-512.png', 'iconos/apple-touch-icon.png', 'iconos/insignia-96.png', 'iconos/icono.svg']) {
    assert.equal(refs.includes(viejo), false, viejo);
  }
});
