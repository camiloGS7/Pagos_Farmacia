/** Pruebas de lo que se pregunta antes de guardar el cierre: los casos de la auditoria y los que no deben molestar. */

import { test } from "node:test";
import assert from "node:assert/strict";

import { calcularCierre } from "../frontend/src/lib/cierre.js";
import { cuerpo } from "../frontend/src/lib/estadoCierre.js";
import { loUsual, revisarCierre } from "../frontend/src/lib/revisionCierre.js";

const dia = (efectivo, baseInicial = 200000) => ({ cerrado: true, efectivo, baseInicial });
const RECIENTES = [dia(410000), { cerrado: false, efectivo: null, baseInicial: null }, dia(300000), dia(180000), dia(640000), dia(355000)];

/** Revisa un cierre escrito asi; los egresos son [monto, medio]. */
function revisar({ base = 200000, contado = 500000, egresos = [], egreso = null, recientes = RECIENTES } = {}) {
  const estado = { tarjetaManual: false, tarjeta: null, base, contado, egreso, egresos: egresos.map(([monto, medio]) => ({ concepto: "x", monto, medio })) };
  return revisarCierre({ estado, calc: calcularCierre({ ...cuerpo(estado), brebTotal: 1000000, tarjetaTotal: 0 }), recientes });
}

test("un cierre normal se guarda sin preguntar", () => {
  assert.equal(revisar(), null);
  assert.equal(revisar({ contado: 750000, egresos: [[80000, "efectivo"], [900000, "transferencia"]] }), null);
});

test("sin efectivo contado se pregunta", () => {
  assert.equal(revisar({ contado: null }).tipo, "sin-efectivo");
  assert.equal(revisar({ contado: 0 }).tipo, "sin-efectivo");
});

test("con la base vacia se pregunta y se recuerda la ultima (caso de la auditoria)", () => {
  assert.deepEqual(revisar({ base: null }), { tipo: "sin-base", ultima: 200000 });
  assert.deepEqual(revisar({ base: null, recientes: [] }), { tipo: "sin-base", ultima: null });
});

test("quien nunca ha usado base no recibe la pregunta", () => {
  assert.equal(revisar({ base: null, contado: 350000, recientes: [300000, 280000, 410000].map((e) => dia(e, 0)) }), null);
});

test("un cero de mas en el efectivo se nota (caso de la auditoria)", () => {
  assert.deepEqual(revisar({ contado: 6100000 }), { tipo: "efectivo", usual: { desde: 180000, hasta: 640000 } });
});

test("un cero de menos tambien", () => {
  assert.equal(revisar({ contado: 230000 }).tipo, "efectivo");
});

test("un cero de mas o de menos en la base", () => {
  assert.equal(revisar({ base: 2000000 }).tipo, "base");
  assert.equal(revisar({ base: 20000 }).tipo, "base");
});

test("si el contado no alcanza para la base, dice cuanto falta aunque no haya historia", () => {
  assert.deepEqual(revisar({ contado: 150000, recientes: [] }), { tipo: "efectivo", faltante: 50000 });
  // Con un egreso en efectivo que lo explica, no falta nada.
  assert.equal(revisar({ contado: 150000, egresos: [[60000, "efectivo"]], recientes: [] }), null);
});

test("con menos de tres cierres no se opina sobre lo normal", () => {
  assert.equal(revisar({ contado: 6100000, recientes: [dia(300000), dia(200000)] }), null);
});

test("un error viejo no vuelve normal otro igual", () => {
  assert.deepEqual(loUsual([300000, 5900000, 410000, 180000, 355000]), { desde: 180000, hasta: 410000 });
  assert.equal(revisar({ contado: 6100000, recientes: [...RECIENTES, dia(5900000)] }).tipo, "efectivo");
});

test("un egreso escrito sin agregar va primero que todo", () => {
  const luz = { concepto: " Recibo de la luz ", monto: 45000, medio: "efectivo" };
  assert.deepEqual(revisar({ contado: null, egreso: luz }), {
    tipo: "egreso", egreso: { ...luz, concepto: "Recibo de la luz" }, falta: null,
  });
  assert.equal(revisar({ egreso: { ...luz, monto: null } }).falta, "monto");
  assert.equal(revisar({ egreso: { ...luz, concepto: "" } }).falta, "concepto");
  assert.equal(revisar({ egreso: { concepto: "", monto: null, medio: "efectivo" } }), null);
});
