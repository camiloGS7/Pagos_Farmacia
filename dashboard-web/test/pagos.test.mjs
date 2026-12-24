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
  const viejo = { ...andrea, id: 1, numero: "M1", fechaHora: "2026-12-22 08:00:00" };
  const nuevo = { ...andrea, id: 2, numero: "M2", fechaHora: "2026-12-22 16:00:00" };
  assert.deepEqual(juntarPagos([viejo], undefined, [nuevo, viejo]).map((p) => p.id), [2, 1]);
});

test("un pago que se ve antes de guardarse es el mismo cuando ya tiene id", () => {
  const llegando = { ...andrea, id: null };
  assert.deepEqual(juntarPagos([llegando, maria], [andrea, maria]).map((p) => p.id), [maria.id, andrea.id], "una sola vez, y vale el guardado");
  assert.equal(juntarPagos([maria, llegando])[0], llegando, "a la misma hora, el que apenas llega va primero");

  // Se avisa cuando llega; que despues quede guardado no es otro pago.
  const antes = { fecha: "2026-12-22", pagos: 1, total: 5000, ultimos: [maria] };
  const vistos = new Set([maria.numero]);
  const llega = { ...antes, pagos: 2, total: 53500, ultimos: [llegando, maria] };
  assert.deepEqual([loNuevo(vistos, antes, llega).cuantos, loNuevo(vistos, antes, llega).total], [1, 48500]);
  vistos.add(llegando.numero);
  assert.equal(loNuevo(vistos, llega, { ...llega, ultimos: [andrea, maria] }), null);
});

test("loNuevo: cuenta aunque hayan llegado mas de los cinco que manda la API", () => {
  const antes = { fecha: "2026-12-22", pagos: 22, total: 1000000, ultimos: [andrea] };
  const vistos = new Set([andrea.numero]);
  assert.equal(loNuevo(vistos, antes, antes), null);

  const uno = loNuevo(vistos, antes, { ...antes, pagos: 23, total: 1005000, ultimos: [maria, andrea] });
  assert.deepEqual([uno.cuantos, uno.total, uno.pagos[0].id], [1, 5000, maria.id]);

  const ocho = loNuevo(vistos, antes, { ...antes, pagos: 30, total: 1394800, ultimos: [maria, ivan, cincuenta, conRef, visa] });
  assert.deepEqual([ocho.cuantos, ocho.total], [8, 394800]);

  // Un correo demorado trae la hora vieja: no sale entre los ultimos, pero entro.
  const demorado = loNuevo(vistos, antes, { ...antes, pagos: 23, total: 1045000 });
  assert.deepEqual([demorado.pagos.length, demorado.cuantos, demorado.total], [0, 1, 45000]);

  // Al dia siguiente la cuenta empieza de cero.
  const temprano = { ...maria, fechaHora: "2026-12-23 07:10:00" };
  const manana = loNuevo(vistos, antes, { fecha: "2026-12-23", pagos: 1, total: 5000, ultimos: [temprano, andrea] });
  assert.deepEqual([manana.cuantos, manana.total], [1, 5000]);

  // Uno de anoche que entra pasada la medianoche no suma en el dia, pero se avisa.
  const anoche = loNuevo(vistos, antes, { fecha: "2026-12-23", pagos: 0, total: 0, ultimos: [ivan, andrea] });
  assert.deepEqual([anoche.cuantos, anoche.total, anoche.pagos[0].id], [1, 103000, ivan.id]);
});

test("loNuevo: uno que ya se conto y no cupo en los ultimos no se avisa otra vez", () => {
  // Seis en el mismo segundo: el sexto se cuenta y no se ve. Al guardarse cambia
  // el orden del empate, se asoma, y el dia sigue teniendo los mismos seis.
  const seis = Array.from({ length: 6 }, (_, i) => pago(1000 * (i + 1), `Cliente ${i}`));
  const antes = { fecha: "2026-12-22", pagos: 10, total: 80000, ultimos: [andrea] };
  const vistos = new Set([andrea.numero]);
  const llegan = { ...antes, pagos: 16, total: 101000, ultimos: seis.slice(0, 5) };
  assert.deepEqual([loNuevo(vistos, antes, llegan).cuantos, loNuevo(vistos, antes, llegan).total], [6, 21000]);
  llegan.ultimos.forEach((p) => vistos.add(p.numero));

  const guardados = { ...llegan, ultimos: seis.slice(1) };
  assert.equal(loNuevo(vistos, llegan, guardados), null);

  // Si a la vez entra otro de verdad, se avisa ese y con su monto.
  const otro = pago(7000, "Otro", "Nequi", { id: null });
  const conOtro = loNuevo(vistos, llegan, { ...llegan, pagos: 17, total: 108000, ultimos: [otro, ...seis.slice(2)] });
  assert.deepEqual([conOtro.cuantos, conOtro.total, conOtro.pagos], [1, 7000, [otro]]);
});
