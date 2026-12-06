// node --test panel-vending/pruebas/ui-estado.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../ui-estado.js';

test('un desplegable abierto sigue abierto aunque el redibujado lo cree cerrado y cambie el número', () => {
  const antes = U.claveDetalle({ resumen: 'Ver los 14 llenados del depósito', tarjeta: 'Producción de hielo' });
  const despues = U.claveDetalle({ resumen: 'Ver los 15 llenados del depósito', tarjeta: 'Producción de hielo' });
  assert.equal(antes, despues);
  const abiertos = U.fusionarAbiertos(new Set(), [{ clave: antes, abierto: true }, { clave: 'otro', abierto: false }]);
  assert.equal(U.debeEstarAbierto(abiertos, despues), true);
  assert.equal(U.debeEstarAbierto(abiertos, 'otro'), false);
  // al cerrarlo, el próximo refresco lo ve cerrado y lo olvida
  const cerrados = U.fusionarAbiertos(abiertos, [{ clave: antes, abierto: false }]);
  assert.equal(U.debeEstarAbierto(cerrados, antes), false);
});

test('cambiar de solapa no cierra el desplegable de la solapa anterior', () => {
  const llenados = U.claveDetalle({ persist: 'llenados-HIELO-1' });
  const modelo = U.claveDetalle({ persist: 'modelo-HIELO-1' });
  let abiertos = U.fusionarAbiertos(new Set(), [{ clave: llenados, abierto: true }]);
  // en Stock no está el desplegable de Eventos: no se borra
  abiertos = U.fusionarAbiertos(abiertos, [{ clave: modelo, abierto: true }]);
  assert.equal(U.debeEstarAbierto(abiertos, llenados), true);
  assert.equal(U.debeEstarAbierto(abiertos, modelo), true);
  abiertos = U.fusionarAbiertos(abiertos, [{ clave: modelo, abierto: false }]);
  assert.equal(U.debeEstarAbierto(abiertos, llenados), true);
  assert.equal(U.debeEstarAbierto(abiertos, modelo), false);
});

test('el scroll horizontal de una tabla se repone y el de otra solapa se conserva', () => {
  const a = U.claveScroll({ tarjeta: 'Producción de hielo', encabezado: 'Empezó Se llenó', indice: 0 });
  const b = U.claveScroll({ tarjeta: 'Producción de hielo', encabezado: 'Desde Hasta', indice: 1 });
  let pos = U.fusionarScrolls(new Map(), [{ clave: a, scrollLeft: 180 }, { clave: b, scrollLeft: 0 }]);
  assert.equal(U.scrollDe(pos, a), 180);
  assert.equal(U.scrollDe(pos, b), 0);
  // otra solapa actualiza su tabla sin pisar la anterior
  const c = U.claveScroll({ persist: 'stock-errores' });
  pos = U.fusionarScrolls(pos, [{ clave: c, scrollLeft: 40 }]);
  assert.equal(U.scrollDe(pos, a), 180);
  assert.equal(U.scrollDe(pos, c), 40);
  assert.equal(U.scrollDe(pos, 'no-esta'), 0);
});
