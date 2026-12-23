/**
 * Pruebas del estado de los pagos (frontend/src/lib/estadoPagos.js): que la app
 * nunca diga "al dia" cuando no lo esta, ni alarme cuando todo esta bien.
 *
 *     npm test
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { estadoPagos } from "../frontend/src/lib/estadoPagos.js";
import { comparar, conArticulo, cuandoLlego, saludo } from "../frontend/src/lib/format.js";

const HOY = "2026-12-22";
/** Los espacios de no separacion ("p. m.") se comparan como espacios corrientes. */
const plano = (t) => t.replace(/\u00a0/g, " ");
const leido = (e) => ({ ...e, titulo: plano(e.titulo), detalle: plano(e.detalle) });

/** Un momento del dia en Bogota, con el ultimo pago que se diga. */
function en(hora, { ultimo = null, minutos = 0, hace = 0, ...resto } = {}) {
  const reloj = Date.parse(`${HOY}T${hora}:00-05:00`);
  const [h, m] = hora.split(":").map(Number);
  return leido(estadoPagos({
    conectada: true,
    error: null,
    datos: { ultimoPago: ultimo && { fechaHora: ultimo, minutos } },
    actualizadoEn: reloj - hace * 1000,
    ahora: { fecha: HOY, h, m },
    reloj,
    ...resto,
  }));
}

test("al dia: dice cuando llego el ultimo", () => {
  const e = en("16:17", { ultimo: `${HOY} 16:15:10`, minutos: 2 });
  assert.equal(e.tipo, "al-dia");
  assert.equal(e.detalle, "Último pago hace 2 min.");
  assert.equal(e.tono, "ok");
});

test("los minutos siguen corriendo entre una consulta y la siguiente", () => {
  assert.equal(en("16:17", { ultimo: `${HOY} 16:15:10`, minutos: 2, hace: 70 }).minutos, 3);
});

test("de madrugada tambien esta al dia, y no dice que esta recibiendo pagos", () => {
  const e = en("00:30", { ultimo: "2026-12-21 20:41:00", minutos: 229 });
  assert.equal(e.tipo, "al-dia");
  assert.equal(e.titulo, "Al día");
  assert.equal(e.detalle, "Último pago ayer a las 8:41 p. m.");
});

test("recien abierto no alarma por los pagos que no llegaron de noche", () => {
  const anoche = { ultimo: "2026-12-21 20:41:00", minutos: 649 };
  assert.equal(en("07:30", anoche).tipo, "al-dia");
  assert.equal(en("08:59", anoche).tipo, "al-dia");
});

test("a las dos horas de abrir sin un solo pago, si avisa", () => {
  const e = en("09:00", { ultimo: "2026-12-21 20:41:00", minutos: 739 });
  assert.equal(e.tipo, "sin-pagos");
  assert.equal(e.titulo, "Hoy no han llegado pagos");
});

test("dos horas sin pagos en pleno dia", () => {
  assert.equal(en("17:17", { ultimo: `${HOY} 15:18:10`, minutos: 119 }).tipo, "al-dia");
  const e = en("17:18", { ultimo: `${HOY} 15:18:10`, minutos: 120 });
  assert.equal(e.tipo, "sin-pagos");
  assert.equal(e.titulo, "Sin pagos hace 2 h");
  assert.equal(e.detalle, "Confirma en la app del banco.");
});

test("cerrada la farmacia no se esperan pagos", () => {
  assert.equal(en("23:30", { ultimo: `${HOY} 19:30:00`, minutos: 240 }).tipo, "al-dia");
  assert.equal(en("22:00", { ultimo: `${HOY} 21:20:00`, minutos: 40 }).tipo, "al-dia");
});

test("a la hora del cierre sigue avisando si la tarde se quedo sin pagos", () => {
  const e = en("21:10", { ultimo: `${HOY} 15:18:10`, minutos: 351 });
  assert.equal(e.tipo, "sin-pagos");
  assert.equal(e.titulo, "Sin pagos hace 5 h");
  assert.equal(en("21:10").titulo, "Hoy no han llegado pagos");
});

test("sin internet o sin servidor nunca dice que esta al dia", () => {
  const pago = { ultimo: `${HOY} 16:15:10`, minutos: 2 };
  const red = en("16:17", { ...pago, conectada: false });
  assert.deepEqual([red.tipo, red.titulo, red.detalle], ["sin-internet", "Sin internet", "Lo que ves es de las 4:17 p. m."]);
  const servidor = en("16:17", { ...pago, error: { estado: 502 } });
  assert.deepEqual([servidor.tipo, servidor.titulo], ["sin-servidor", "El sistema no responde"]);
  assert.deepEqual([red.tono, servidor.tono], ["falla", "falla"]);
});

test("cargando no es lo mismo que no tener pagos", () => {
  assert.equal(en("16:17", { datos: undefined }).tipo, "cargando");
  assert.equal(en("16:17", { datos: undefined, conectada: false }).detalle, "Revisa tu conexión.");
  assert.equal(en("08:00").detalle, "Todavía no hay pagos.");
});

test("al desbloquear el telefono, lo viejo se reconoce como viejo", () => {
  const e = en("16:17", { ultimo: `${HOY} 15:18:10`, minutos: 3, hace: 3360 });
  assert.equal(e.tipo, "atrasado");
  assert.equal(e.detalle, "Lo que ves es de las 3:21 p. m.");
});

test("lo de otro dia lo dice", () => {
  const reloj = Date.parse(`${HOY}T07:00:00-05:00`);
  const e = leido(estadoPagos({
    conectada: false, error: null, datos: { ultimoPago: null },
    actualizadoEn: Date.parse("2026-12-21T20:41:00-05:00"), ahora: { fecha: HOY, h: 7, m: 0 }, reloj,
  }));
  assert.equal(e.detalle, "Lo que ves es de otro día, a las 8:41 p. m.");
});

test("cuandoLlego: como se diria hablando", () => {
  const dice = (...a) => plano(cuandoLlego(...a));
  assert.equal(dice(`${HOY} 15:18:10`, HOY, 0), "hace un momento");
  assert.equal(dice(`${HOY} 13:05:00`, HOY, 192), "a la 1:05 p. m.");
  assert.equal(dice("2026-12-21 23:58:00", HOY, 5), "hace 5 min");
  assert.equal(dice("2026-12-20 09:03:00", HOY, 2400), "el 20 dic a las 9:03 a. m.");
  assert.equal(conArticulo("11:20 a. m."), "las 11:20 a. m.");
});

test("comparar: sin cambio no hay flecha", () => {
  assert.deepEqual(comparar(0.1244, "ayer"), { cambio: "↑ 12,4 %", baja: false, frase: "frente a ayer" });
  assert.deepEqual(comparar(-1, "ayer"), { cambio: "↓ 100,0 %", baja: true, frase: "frente a ayer" });
  assert.deepEqual(comparar(0, "ayer"), { cambio: null, baja: false, frase: "Igual que ayer" });
  assert.equal(comparar(-0.0003, "la semana pasada").frase, "Igual que la semana pasada");
  assert.equal(comparar(null, "ayer"), null);
});

test("saludo: a las 12:30 a. m. todavia es de noche", () => {
  assert.deepEqual([0, 4, 5, 11, 12, 18, 19, 23].map(saludo), [
    "Buenas noches", "Buenas noches", "Buenos días", "Buenos días",
    "Buenas tardes", "Buenas tardes", "Buenas noches", "Buenas noches",
  ]);
});
