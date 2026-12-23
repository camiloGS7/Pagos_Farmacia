/** Pruebas del cierre mientras se llena: las transiciones, el borrador en el equipo y lo que se manda. */

import { test } from "node:test";
import assert from "node:assert/strict";

import { borrarBorrador, guardarBorrador, leerBorrador } from "../frontend/src/lib/borrador.js";
import { aBorrador, cuerpo, desdeServidor, enReposo, hayCambios, reductor, tarjetaDe, versionDe } from "../frontend/src/lib/estadoCierre.js";

const LUZ = { concepto: "Recibo de la luz", monto: 45000, medio: "efectivo" };
const HELADOS = { concepto: "Helados", monto: 70000, medio: "transferencia" };

/** Un dia sin cerrar, como lo manda GET /api/cierres/:fecha. */
const SIN_CERRAR = {
  fecha: "2026-12-22", guardado: false, version: null, tarjetaEditada: false, tarjetaTotal: 394800, tarjetaAuto: 394800,
  baseInicial: 200000, efectivoContado: 0, egresos: [],
};
const CERRADO = { ...SIN_CERRAR, guardado: true, version: 3, efectivoContado: 610000, egresos: [HELADOS] };

/** Un localStorage de mentira. */
function almacen() {
  const datos = new Map();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v), removeItem: (k) => datos.delete(k), datos };
}
const hacer = (estado, ...acciones) => acciones.reduce(reductor, estado);

test("un dia recien abierto no tiene cambios y manda la base sugerida", () => {
  const e = desdeServidor(SIN_CERRAR);
  assert.equal(e.modo, "borrador");
  assert.equal(hayCambios(e), false);
  assert.deepEqual(cuerpo(e), { tarjetaTotal: null, baseInicial: 200000, efectivoContado: 0, egresos: [] });
});

test("escribir el efectivo cuenta como cambio; borrarlo lo deja como estaba", () => {
  const e = hacer(desdeServidor(SIN_CERRAR), { tipo: "campo", campo: "contado", valor: 610000 });
  assert.equal(hayCambios(e), true);
  assert.equal(hayCambios(hacer(e, { tipo: "campo", campo: "contado", valor: null })), false);
});

test("un egreso a medio escribir tambien es un cambio", () => {
  const abierto = hacer(desdeServidor(SIN_CERRAR), { tipo: "abrir-egreso" });
  assert.equal(hayCambios(abierto), false);
  assert.equal(hayCambios(hacer(abierto, { tipo: "escribir-egreso", cambio: { concepto: "  " } })), false);
  assert.equal(hayCambios(hacer(abierto, { tipo: "escribir-egreso", cambio: { concepto: "Lu" } })), true);
});

test("solo sigue al servidor mientras nadie lo este llenando", () => {
  const e = desdeServidor(SIN_CERRAR);
  assert.equal(enReposo(e), true);
  // Con el formulario de egreso abierto, aunque este vacio: no se le puede cerrar en la cara.
  assert.equal(enReposo(hacer(e, { tipo: "abrir-egreso" })), false);
  assert.equal(enReposo(hacer(e, { tipo: "campo", campo: "contado", valor: 1000 })), false);
  const guardado = desdeServidor(CERRADO);
  assert.equal(enReposo(guardado), true);
  // Recien tocado "Editar", sin cambios todavia: no puede devolverse a solo lectura.
  assert.equal(enReposo(hacer(guardado, { tipo: "editar" })), false);
});

test("agregar un egreso puede dejar el formulario abierto para el siguiente", () => {
  const e = hacer(desdeServidor(SIN_CERRAR), { tipo: "abrir-egreso" }, { tipo: "agregar-egreso", egreso: LUZ, seguir: true });
  assert.deepEqual(cuerpo(e).egresos, [LUZ]);
  assert.deepEqual(e.egreso, { concepto: "", monto: null, medio: "efectivo" });
  assert.equal(hacer(e, { tipo: "agregar-egreso", egreso: HELADOS }).egreso, null);
});

test("deshacer devuelve el egreso a su mismo puesto", () => {
  const e = hacer(desdeServidor(SIN_CERRAR), { tipo: "agregar-egreso", egreso: LUZ }, { tipo: "agregar-egreso", egreso: HELADOS });
  const quitado = e.egresos[0];
  const sin = hacer(e, { tipo: "quitar-egreso", id: quitado.id });
  assert.deepEqual(cuerpo(sin).egresos, [HELADOS]);
  assert.deepEqual(cuerpo(hacer(sin, { tipo: "devolver-egreso", egreso: quitado, indice: 0 })), cuerpo(e));
});

test("con el cierre ya guardado, deshacer no lo toca", () => {
  const e = desdeServidor(CERRADO);
  assert.equal(hacer(e, { tipo: "devolver-egreso", egreso: { ...LUZ, id: 99 }, indice: 0 }), e);
});

test("el datafono: de Bold va null, corregido a mano va el numero", () => {
  const e = desdeServidor(SIN_CERRAR);
  assert.equal(tarjetaDe(e, SIN_CERRAR), 394800);
  const mano = hacer(e, { tipo: "tarjeta-a-mano", valor: 400000 });
  assert.equal(cuerpo(mano).tarjetaTotal, 400000);
  assert.equal(tarjetaDe(mano, SIN_CERRAR), 400000);
  assert.equal(cuerpo(hacer(mano, { tipo: "tarjeta-de-bold" })).tarjetaTotal, null);
});

test("el borrador vuelve exactamente igual, con el egreso a medio escribir", () => {
  const e = hacer(
    desdeServidor(SIN_CERRAR),
    { tipo: "campo", campo: "contado", valor: 610000 },
    { tipo: "agregar-egreso", egreso: LUZ },
    { tipo: "abrir-egreso" },
    { tipo: "escribir-egreso", cambio: { concepto: "Hela" } }
  );
  const a = almacen();
  assert.equal(guardarBorrador(SIN_CERRAR.fecha, aBorrador(e), { almacen: a }), true);
  const vuelve = reductor(null, { tipo: "recuperar", borrador: leerBorrador(SIN_CERRAR.fecha, a), datos: SIN_CERRAR });
  assert.equal(vuelve.modo, "borrador");
  assert.deepEqual(cuerpo(vuelve), cuerpo(e));
  assert.equal(vuelve.egreso.concepto, "Hela");
});

test("un borrador sobre un cierre guardado vuelve en modo edicion", () => {
  const e = hacer(desdeServidor(CERRADO), { tipo: "editar" }, { tipo: "campo", campo: "contado", valor: 500000 });
  const vuelve = reductor(null, { tipo: "recuperar", borrador: aBorrador(e), datos: CERRADO });
  assert.equal(vuelve.modo, "editando");
  assert.equal(versionDe(vuelve.origen), 3);
  assert.equal(vuelve.contado, 500000);
});

test("cada dia tiene su borrador, y guardar lo mismo conserva la hora", () => {
  const a = almacen();
  const b = aBorrador(hacer(desdeServidor(SIN_CERRAR), { tipo: "campo", campo: "contado", valor: 1000 }));
  guardarBorrador("2026-12-22", b, { almacen: a, cuando: "2026-12-23T01:52:00.000Z" });
  guardarBorrador("2026-12-22", b, { almacen: a, cuando: "2026-12-23T05:10:00.000Z" });
  assert.equal(leerBorrador("2026-12-22", a).cuando, "2026-12-23T01:52:00.000Z");
  guardarBorrador("2026-12-22", { ...b, contado: 2000 }, { almacen: a, cuando: "2026-12-23T05:10:00.000Z" });
  assert.equal(leerBorrador("2026-12-22", a).cuando, "2026-12-23T05:10:00.000Z");
  assert.equal(leerBorrador("2026-12-21", a), null);
  borrarBorrador("2026-12-22", a);
  assert.equal(a.datos.size, 0);
});

test("sin almacenamiento o con el borrador dañado, la app sigue", () => {
  const roto = { getItem() { throw new Error("bloqueado"); }, setItem() { throw new Error("lleno"); }, removeItem() { throw new Error("bloqueado"); } };
  assert.equal(leerBorrador("2026-12-22", roto), null);
  assert.equal(guardarBorrador("2026-12-22", { egresos: [] }, { almacen: roto }), false);
  assert.doesNotThrow(() => borrarBorrador("2026-12-22", roto));
  const a = almacen();
  a.setItem("cierre-borrador:2026-12-22", "{no es json");
  assert.equal(leerBorrador("2026-12-22", a), null);
  a.setItem("cierre-borrador:2026-12-22", "{}");
  assert.equal(leerBorrador("2026-12-22", a), null);
});
