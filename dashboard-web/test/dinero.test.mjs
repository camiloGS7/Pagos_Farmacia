/** Pruebas del campo de dinero: el cursor se queda donde esta y los centavos no inflan el monto. */

import { test } from "node:test";
import assert from "node:assert/strict";

import { alEscribir, alPegar, leerMonto } from "../frontend/src/lib/dinero.js";

/** Escribe `teclas` de a una, como un teclado, desde `texto` con el cursor en `cursor`. "<" borra. */
function teclear(teclas, texto = "", cursor = texto.length) {
  let r = { texto, cursor, valor: null };
  for (const t of teclas) {
    const borra = t === "<";
    const crudo = borra ? r.texto.slice(0, Math.max(0, r.cursor - 1)) + r.texto.slice(r.cursor) : r.texto.slice(0, r.cursor) + t + r.texto.slice(r.cursor);
    r = alEscribir({ antes: r.texto, crudo, cursor: borra ? Math.max(0, r.cursor - 1) : r.cursor + 1, tipo: borra ? "deleteContentBackward" : "insertText" });
  }
  return r;
}

test("escribir de corrido pone los puntos y deja el cursor al final", () => {
  const r = teclear("610000");
  assert.deepEqual(r, { valor: 610000, texto: "610.000", cursor: 7 });
});

test("corregir por la mitad no manda el cursor al final (caso de la auditoria)", () => {
  // 123.456 con el cursor despues del 3: escribir 9 y 8 da 12.398.456.
  const r = teclear("98", "123.456", 3);
  assert.equal(r.valor, 12398456);
  assert.equal(r.texto, "12.398.456");
  assert.equal(r.texto.slice(0, r.cursor), "12.398");
});

test("borrar junto a un punto borra la cifra, no el punto", () => {
  const r = teclear("<", "1.234.567", 6); // el cursor esta justo despues del segundo punto
  assert.equal(r.valor, 123567);
  assert.equal(r.texto.slice(r.cursor).replace(/\D/g, ""), "567");
  const adelante = alEscribir({ antes: "1.234.567", crudo: "1.234567", cursor: 5, tipo: "deleteContentForward" });
  assert.equal(adelante.valor, 123467);
});

test("borrar todo deja el campo vacio, y un cero escrito es un cero", () => {
  assert.deepEqual(teclear("<", "5"), { valor: null, texto: "", cursor: 0 });
  assert.equal(teclear("0").valor, 0);
  assert.equal(teclear("007").texto, "7");
});

test("con el campo lleno la tecla no entra y ninguna cifra cambia", () => {
  const r = teclear("5", "123.456.789", 3);
  assert.equal(r.valor, 123456789);
});

test("letras y signos no hacen nada", () => {
  const r = teclear("a", "123.456", 3);
  assert.deepEqual(r, { valor: 123456, texto: "123.456", cursor: 3 });
});

test("leerMonto: entiende centavos y miles con punto o con coma", () => {
  for (const [texto, monto] of [
    ["37.500,00", 37500], ["$ 37.500", 37500], ["37,500.00", 37500], ["37500", 37500], ["37500.5", 37500],
    ["1.234.567", 1234567], ["COP 610.000", 610000], ["  85.000 ", 85000], ["500", 500],
  ]) assert.equal(leerMonto(texto), monto, texto);
  assert.equal(leerMonto("hola"), null);
  assert.equal(leerMonto(""), null);
});

test("pegar reemplaza lo seleccionado y rechaza lo que no es un monto", () => {
  assert.equal(alPegar({ antes: "", pegado: "37.500,00", desde: 0, hasta: 0 }).valor, 37500);
  assert.equal(alPegar({ antes: "123.456", pegado: "9.000", desde: 0, hasta: 7 }).valor, 9000);
  assert.equal(alPegar({ antes: "123.456", pegado: "nada", desde: 0, hasta: 0 }), null);
  assert.equal(alPegar({ antes: "123.456.789", pegado: "50.000", desde: 3, hasta: 3 }), null);
});
