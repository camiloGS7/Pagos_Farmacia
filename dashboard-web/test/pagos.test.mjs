/**
 * Pruebas de "¿ya llego el pago?" (frontend/src/lib/pagos.js). Decirle a un
 * cliente que no pago cuando si pago es el peor error de la app.
 *
 *     npm test
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { buscarPago, juntarPagos, loNuevo, montoBuscado, palabrasDe } from "../frontend/src/lib/pagos.js";

let id = 100;
const pago = (monto, pagador, banco = "Nequi", extra = {}) => ({
  id: id++, origen: "breb", numero: `M0000${id}`, referencia: `MV9${id}11`, monto, pagador, banco,
  fechaHora: "2026-12-22 15:18:10", ...extra,
});

const andrea = pago(48500, "Andrea Ruiz");
const ivan = pago(103000, "Iván Bohórquez", "Nubank");
const maria = pago(5000, "María Peña", "Bco Bogotá");
const cincuenta = pago(50000, "Carlos Ruiz", "Daviplata");
const conRef = pago(37500, "Fabián Castañeda", "Nequi", { referencia: "MV52350002" });
const visa = pago(62700, "Visa débito ··7350", "Datáfono", { origen: "datafono", id: -4 });
const hoy = [andrea, ivan, maria, cincuenta, conRef, visa];

const montos = (r) => r?.pagos.map((p) => p.monto);

test("palabrasDe: el monto se puede escribir como salga", () => {
  for (const t of ["48500", "48.500", "$ 48.500", "48 500", "48,500", "$48.500,00"]) assert.deepEqual(palabrasDe(t), ["48500"], t);
  assert.deepEqual(palabrasDe("1.970.300"), ["1970300"]);
  assert.deepEqual(palabrasDe("Andréa  5.000"), ["andrea", "5000"]);
});

test("el monto exacto gana: con 5000 no salen los de 50.000", () => {
  const r = buscarPago("5000", { hoy });
  assert.equal(r.tipo, "seguro");
  assert.deepEqual(montos(r), [5000]);
});

test("todos los del mismo monto, no solo tres", () => {
  const iguales = Array.from({ length: 19 }, (_, i) => pago(5000, `Cliente ${i}`));
  assert.equal(buscarPago("5.000", { hoy: iguales }).pagos.length, 19);
});

test("a medio escribir muestra los que empiezan igual, pero no los da por seguros", () => {
  const r = buscarPago("48", { hoy });
  assert.deepEqual([r.tipo, montos(r)], ["parecido", [48500]]);
  assert.equal(buscarPago("10", { hoy }).tipo, "parecido");
});

test("por nombre, sin importar tildes ni el orden", () => {
  assert.deepEqual(montos(buscarPago("andrea", { hoy })), [48500]);
  assert.deepEqual(montos(buscarPago("pena maria", { hoy })), [5000]);
  assert.equal(buscarPago("ruiz", { hoy }).pagos.length, 2);
});

test("por banco, con el nombre que ella usa", () => {
  assert.deepEqual(montos(buscarPago("nequi", { hoy })), [48500, 37500]);
  assert.deepEqual(montos(buscarPago("nu", { hoy })), [103000]);
  assert.deepEqual(montos(buscarPago("bogota", { hoy })), [5000]);
  for (const t of ["datafono", "bold", "tarjeta"]) assert.deepEqual(montos(buscarPago(t, { hoy })), [62700], t);
});

test("mezclar palabras pide las dos cosas", () => {
  assert.deepEqual(montos(buscarPago("ruiz 50.000", { hoy })), [50000]);
  assert.equal(buscarPago("ruiz 485", { hoy }).tipo, "parecido");
  assert.equal(buscarPago("andrea daviplata", { hoy }), null);
});

test("unas cifras dentro de la referencia no son un pago de ese monto", () => {
  const r = buscarPago("0002", { hoy });
  assert.deepEqual([r.tipo, montos(r)], ["referencia", [37500]]);
  // Con un monto exacto a la mano, la casualidad de la referencia no estorba.
  const otro = pago(50002, "Otra persona");
  assert.deepEqual(montos(buscarPago("50002", { hoy: [...hoy, otro] })), [50002]);
  assert.equal(buscarPago("7350", { hoy }).tipo, "referencia");
  assert.equal(buscarPago("mv5235", { hoy }).tipo, "referencia");
});

test("si hoy no esta, mira ayer", () => {
  const r = buscarPago("37500", { hoy: [], ayer: hoy });
  assert.deepEqual([r.tipo, r.dia], ["seguro", "ayer"]);
  // Uno seguro de ayer vale mas que uno parecido de hoy.
  assert.equal(buscarPago("5000", { hoy: [cincuenta], ayer: [maria] }).dia, "ayer");
  // Lo parecido de ayer no ayuda: no se muestra.
  assert.equal(buscarPago("48", { hoy: [], ayer: hoy }), null);
});

test("nada de nada", () => {
  assert.equal(buscarPago("99999", { hoy, ayer: [] }), null);
  assert.equal(buscarPago("$ ", { hoy }), null);
  assert.equal(buscarPago("andrea", { hoy: undefined, ayer: undefined }), null);
});

test("montoBuscado: solo si lo escrito es un monto", () => {
  assert.equal(montoBuscado("$ 48.500"), 48500);
  assert.equal(montoBuscado("andrea 48500"), null);
  assert.equal(montoBuscado("3105551234"), null);
});

test("juntarPagos: sin repetir y lo mas reciente primero", () => {
  const viejo = { ...andrea, id: 1, fechaHora: "2026-12-22 08:00:00" };
  const nuevo = { ...andrea, id: 2, fechaHora: "2026-12-22 16:00:00" };
  assert.deepEqual(juntarPagos([viejo], undefined, [nuevo, viejo]).map((p) => p.id), [2, 1]);
});

test("loNuevo: cuenta aunque hayan llegado mas de los cinco que manda la API", () => {
  const antes = { fecha: "2026-12-22", pagos: 22, total: 1000000, ultimos: [andrea] };
  const vistos = new Set([andrea.id]);
  assert.equal(loNuevo(vistos, antes, antes), null);

  const uno = loNuevo(vistos, antes, { ...antes, pagos: 23, total: 1005000, ultimos: [maria, andrea] });
  assert.deepEqual([uno.cuantos, uno.total, uno.pagos[0].id], [1, 5000, maria.id]);

  const ocho = loNuevo(vistos, antes, { ...antes, pagos: 30, total: 1394800, ultimos: [maria, ivan, cincuenta, conRef, visa] });
  assert.deepEqual([ocho.cuantos, ocho.total], [8, 394800]);

  // Un correo demorado trae la hora vieja: no sale entre los ultimos, pero entro.
  const demorado = loNuevo(vistos, antes, { ...antes, pagos: 23, total: 1045000 });
  assert.deepEqual([demorado.pagos.length, demorado.cuantos, demorado.total], [0, 1, 45000]);

  // Al dia siguiente la cuenta empieza de cero.
  const manana = loNuevo(vistos, antes, { fecha: "2026-12-23", pagos: 1, total: 5000, ultimos: [maria, andrea] });
  assert.deepEqual([manana.cuantos, manana.total], [1, 5000]);
});
