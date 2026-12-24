import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const express = require("express");
const { claveDe, firmaValida, firmar } = require("../lib/firma");
const { crearLector } = require("../lib/lector");
const rutasAviso = require("../rutas/aviso");

const pago = (numero, extra = {}) => ({
  numero, monto: 48500, estado: "Aprobada", fechaHora: "2026-12-24 12:30:05", pagador: "Cliente De Prueba", banco: "Nequi", referencia: null, ...extra,
});

function montar() {
  const reloj = { ms: 1000 };
  const lector = crearLector({ ahora: () => reloj.ms });
  const eventos = [];
  for (const e of ["guardo", "cambio"]) lector.on(e, () => eventos.push(e));
  let turno = 0;
  const decir = (guardados, porGuardar = [], extra = {}) => {
    eventos.length = 0;
    const entendio = lector.recibir({ arranque: 10, turno: (turno += 1), guardados, porGuardar, ...extra });
    return entendio && [...eventos];
  };
  const numeros = () => lector.porGuardar().map((p) => p.numero_transaccion);
  return { reloj, lector, decir, numeros };
}

test("lector: un pago que llega, se guarda, y los latidos de en medio", () => {
  const { lector, decir, numeros } = montar();
  assert.equal(lector.vivo(), false, "hasta que hable no se le cree");
  assert.deepEqual(decir(0), ["guardo", "cambio"], "al empezar a hablar pudo haber guardado algo antes");
  assert.equal(lector.vivo(), true);

  const antes = lector.marca();
  assert.deepEqual(decir(0), [], "un latido no mueve nada");
  assert.equal(lector.marca(), antes);

  assert.deepEqual(decir(0, [pago("M1")]), ["cambio"], "llego: las pantallas piden, lo recordado de la base sigue sirviendo");
  assert.notEqual(lector.marca(), antes);
  assert.deepEqual(numeros(), ["M1"]);
  assert.deepEqual(decir(0, [pago("M1")]), [], "el mismo otra vez no es noticia");

  assert.deepEqual(decir(1), ["guardo", "cambio"], "ya quedo en la base");
  assert.deepEqual(numeros(), []);
});

test("lector: si un aviso se pierde, el siguiente lo corrige", () => {
  const { decir, numeros } = montar();
  decir(5);
  // Se perdieron "llego M1" y "guarde M1"; llego M2 de una vez.
  assert.deepEqual(decir(6, [pago("M2")]), ["guardo", "cambio"]);
  assert.deepEqual(numeros(), ["M2"]);
});

test("lector: callado 75 segundos se deja de confiar, y al volver se olvida lo de antes", () => {
  const { reloj, lector, decir } = montar();
  decir(3);
  reloj.ms += 74999;
  assert.equal(lector.vivo(), true);
  reloj.ms += 1;
  assert.equal(lector.vivo(), false);
  assert.deepEqual(decir(3), ["guardo", "cambio"]);
});

test("lector: ignora lo que llega tarde o de un lector ya reemplazado", () => {
  const { reloj, lector, decir, numeros } = montar();
  decir(1, [], { turno: 7 });
  assert.deepEqual(decir(1, [pago("M1")], { turno: 7 }), []);
  assert.deepEqual(decir(0, [pago("M1")], { turno: 6 }), []);
  assert.deepEqual(numeros(), []);

  // Uno nuevo toma el relevo; el que se esta apagando ya no cuenta.
  assert.deepEqual(decir(0, [], { arranque: 20, turno: 1 }), ["guardo", "cambio"]);
  assert.deepEqual(decir(9, [pago("M1")], { arranque: 10, turno: 99 }), []);
  assert.deepEqual(numeros(), []);

  // A menos que el nuevo se haya callado: entonces el viejo es el que queda.
  reloj.ms += 80000;
  assert.deepEqual(decir(9, [], { arranque: 10, turno: 100 }), ["guardo", "cambio"]);
  assert.equal(lector.vivo(), true);
});

test("lector: lo que no se entiende no cuenta como señal", () => {
  const malos = [
    null, "hola", {}, { arranque: 1, turno: 1, guardados: 0 }, { arranque: 1, turno: 1, guardados: -1, porGuardar: [] },
    { arranque: 1, turno: 1, guardados: 0, porGuardar: Array(51).fill(pago("M1")) },
    ...[{ numero: "" }, { numero: 5 }, { monto: "48500" }, { monto: -1 }, { monto: 1.5 }, { fechaHora: "24/12/2026 12:30" }, { estado: null }, { pagador: { a: 1 } }, { banco: "x".repeat(201) }]
      .map((extra) => ({ arranque: 1, turno: 1, guardados: 0, porGuardar: [pago("M1", extra)] })),
  ];
  for (const m of malos) {
    const { lector } = montar();
    assert.equal(lector.recibir(m), false, JSON.stringify(m)?.slice(0, 90));
    assert.equal(lector.vivo(), false);
  }
});

/* ------------------------------------------------------------------ *
 * La firma
 * ------------------------------------------------------------------ */

const CONEXION = "postgresql://farmacia:clave-de-prueba@localhost/base?sslmode=require";
const clave = claveDe(CONEXION);

test("firma: da lo mismo que la mitad de Python (test_avisos.py tiene el mismo ejemplo)", () => {
  assert.equal(
    firmar(clave, '{"hola":"se\\u00f1ora"}', 1700000000),
    "t=1700000000,v1=3b8e70a36e24395a2ae725ca9abf740a9e64101943cb00b6f0656931c6f8ce11"
  );
  // Solo cuenta la contraseña: la direccion directa y la del pooler dan la misma clave.
  assert.deepEqual(claveDe("postgres://otro:clave-de-prueba@otra-pooler.example/x"), clave);
  assert.deepEqual(claveDe("postgres://u:con%40arroba@h/x"), claveDe("postgres://u:con%40arroba@h2/y"));
  for (const sin of ["postgres://u@h/x", "no es una conexion", undefined]) assert.equal(claveDe(sin), null);
});

test("firma: no pasa nada alterado, viejo ni hecho con otra clave", () => {
  const ahora = 1700000000 * 1000;
  const cuerpo = '{"monto":5000}';
  const buena = firmar(clave, cuerpo, 1700000000);
  assert.equal(firmaValida(clave, buena, cuerpo, ahora), true);
  assert.equal(firmaValida(clave, buena, cuerpo, ahora + 299000), true);
  assert.equal(firmaValida(clave, buena, '{"monto":9000}', ahora), false, "otro monto");
  assert.equal(firmaValida(clave, buena.replace("t=1700000000", "t=1700000100"), cuerpo, ahora), false, "otra hora");
  assert.equal(firmaValida(clave, buena, cuerpo, ahora + 301000), false, "repetido mas tarde");
  assert.equal(firmaValida(claveDe("postgres://u:otra@h/x"), buena, cuerpo, ahora), false, "otra clave");
  assert.equal(firmaValida(null, buena, cuerpo, ahora), false, "sin clave no se acepta nada");
  for (const rara of [undefined, "", "t=1700000000", `${buena}0`, buena.toUpperCase()]) assert.equal(firmaValida(clave, rara, cuerpo, ahora), false);
});

test("POST /api/aviso: solo entra lo firmado", async () => {
  const lector = crearLector();
  const app = express();
  app.use(rutasAviso(lector, { clave }));
  const servidor = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const mandar = async (cuerpo, firma = firmar(clave, cuerpo, Math.floor(Date.now() / 1000))) => (await fetch(
    `http://localhost:${servidor.address().port}/api/aviso`,
    { method: "POST", headers: { "Content-Type": "application/json", "X-Firma": firma }, body: cuerpo }
  )).status;
  try {
    const mensaje = JSON.stringify({ arranque: 1, turno: 1, guardados: 0, porGuardar: [pago("M1", { pagador: "Señora Ñáñez" })] });
    assert.equal(await mandar(mensaje, "t=1,v1=no"), 401);
    assert.equal(await mandar(mensaje.replace("48500", "98500"), firmar(clave, mensaje, Math.floor(Date.now() / 1000))), 401, "le cambiaron el monto");
    assert.equal(lector.vivo(), false);
    for (const raro of ["", "esto no es json", "{}"]) assert.equal(await mandar(raro), 400, "firmado, pero no dice nada");
    assert.equal(lector.vivo(), false);
    assert.equal(await mandar(mensaje), 204);
    assert.equal(lector.porGuardar()[0].pagador, "Señora Ñáñez");
  } finally {
    servidor.closeAllConnections();
    servidor.close();
  }
});
