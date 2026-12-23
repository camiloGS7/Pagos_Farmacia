/**
 * Lo que se lee en las listas (frontend/src/lib): una frase por renglon, que
 * diga lo que importa sin tener que adivinar de que es cada numero.
 *
 *     npm test
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { comoVa, comoVaProducto } from "../frontend/src/lib/fiados.js";
import { horaLarga, nombreDia } from "../frontend/src/lib/format.js";
import { porDia, referenciaDe } from "../frontend/src/lib/pagos.js";

const HOY = "2026-12-22";
/** Con espacios normales, para que las frases esperadas se puedan leer aqui. */
const normal = (t) => t.replace(/\u00a0/g, " ");

test("nombreDia: hoy y ayer se dicen; los demas, con su fecha", () => {
  assert.equal(nombreDia("2026-12-22", HOY), "Hoy, martes 22 de diciembre");
  assert.equal(nombreDia("2026-12-21 08:15:00", HOY), "Ayer, lunes 21 de diciembre");
  assert.equal(nombreDia("2026-12-20", HOY), "Domingo 20 de diciembre");
  assert.equal(nombreDia("2025-12-31", "2026-01-01"), "Ayer, miércoles 31 de diciembre");
});

test("horaLarga: el mediodia y la medianoche son las 12", () => {
  const horas = { "00:05": "12:05 a. m.", "09:30": "9:30 a. m.", "12:00": "12:00 p. m.", "15:18": "3:18 p. m." };
  for (const [hora, dicha] of Object.entries(horas)) assert.equal(normal(horaLarga(`2026-12-22 ${hora}:00`)), dicha);
});

test("porDia: junta por dia sin cambiar el orden", () => {
  const p = (id, fechaHora) => ({ id, fechaHora });
  const grupos = porDia([p(5, "2026-12-22 09:00:00"), p(4, "2026-12-21 18:00:00"), p(3, "2026-12-21 08:00:00"), p(2, "2026-12-19 10:00:00")]);
  assert.deepEqual(grupos.map((g) => [g.dia, g.pagos.map((x) => x.id)]), [["2026-12-22", [5]], ["2026-12-21", [4, 3]], ["2026-12-19", [2]]]);
  assert.deepEqual(porDia([]), []);
});

test("referenciaDe: sin referencia sirve el numero", () => {
  assert.equal(referenciaDe({ referencia: "MV1", numero: "M9" }), "MV1");
  assert.equal(referenciaDe({ referencia: "", numero: "M9" }), "M9");
});

test("comoVa: una sola fecha, y los dias dicen de que son", () => {
  const d = (extra) => ({ saldo: 50000, desde: "2026-10-21", ultimoAbono: null, atrasado: false, diasSinAbonar: 10, ...extra });
  assert.equal(comoVa(d({ atrasado: true, diasSinAbonar: 58 }), HOY), "58 días sin abonar");
  assert.equal(comoVa(d({ ultimoAbono: "2026-11-25" }), HOY), "Abonó el 25 nov");
  assert.equal(comoVa(d({}), HOY), "Debe desde el 21 oct");
  // Pago todo en octubre y volvio a llevar en diciembre: ese abono no es de esta deuda.
  assert.equal(comoVa(d({ desde: "2026-12-14", ultimoAbono: "2026-10-22" }), HOY), "Debe desde el 14 dic");
  assert.equal(comoVa(d({ saldo: 0, desde: null, ultimoAbono: "2025-12-03" }), HOY), "Pagó todo el 3 dic 2025");
  assert.equal(comoVa(d({ saldo: 0, desde: null }), HOY), "No debe nada");
});

test("comoVaProducto: en que va, cuantas veces y para quien", () => {
  const f = (extra) => ({ estado: "pendiente", creadoEn: "2026-12-21T15:00:00Z", veces: 1, motivo: "agotado", nota: null, ...extra });
  assert.deepEqual(comoVaProducto(f({}), HOY), { paso: "Anotado ayer", veces: null, quien: null });
  assert.deepEqual(comoVaProducto(f({ veces: 3, motivo: "cliente", nota: "doña Marta" }), HOY), { paso: "Anotado ayer", veces: "3 veces", quien: "Lo pidió un cliente: doña Marta" });
  assert.deepEqual(comoVaProducto(f({ estado: "pedido", pedidoEn: "2026-12-19T15:00:00Z", nota: "Traer genérico" }), HOY), { paso: "Pedido hace 3 días", veces: null, quien: "Traer genérico" });
  // Ya llego: cuantas veces se anoto deja de importar.
  assert.deepEqual(comoVaProducto(f({ estado: "recibido", recibidoEn: "2026-12-22T14:00:00Z", veces: 4, motivo: "cliente" }), HOY), { paso: "Llegó hoy", veces: null, quien: "Lo pidió un cliente" });
});
