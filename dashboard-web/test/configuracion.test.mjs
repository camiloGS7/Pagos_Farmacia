/**
 * Los ajustes se pintan antes de que conteste el servidor. Cada respuesta toca
 * solo el suyo: los demas se quedan como los dejaron.
 *
 *     npm test
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { conCambios, losDe } from "../frontend/src/lib/configuracion.js";

const GUARDADA = { metaDiaria: 650000, avisos: { sonido: true, sinPagos2h: true, recordarCierre: true } };
const SONIDO = { avisos: { sonido: false } };
const CIERRE = { avisos: { recordarCierre: false } };

test("conCambios: cambia lo pedido y no toca lo demas", () => {
  assert.deepEqual(conCambios(GUARDADA, { metaDiaria: 800000 }), { ...GUARDADA, metaDiaria: 800000 });
  assert.deepEqual(conCambios(GUARDADA, SONIDO).avisos, { sonido: false, sinPagos2h: true, recordarCierre: true });
});

test("losDe: el que no se guardo vuelve a como estaba", () => {
  for (const cambio of [SONIDO, { metaDiaria: 1 }, { metaDiaria: 1, ...CIERRE }]) {
    assert.deepEqual(conCambios(conCambios(GUARDADA, cambio), losDe(GUARDADA, cambio)), GUARDADA);
  }
});

test("dos ajustes seguidos que fallan: ni se arrastran ni reviven", () => {
  const conUno = conCambios(GUARDADA, SONIDO);
  const conDos = conCambios(conUno, CIERRE);
  const trasUno = conCambios(conDos, losDe(GUARDADA, SONIDO));
  assert.deepEqual(trasUno.avisos, { sonido: true, sinPagos2h: true, recordarCierre: false });
  assert.deepEqual(conCambios(trasUno, losDe(conUno, CIERRE)), GUARDADA);
});

test("dos ajustes seguidos que se guardan: la respuesta del primero no devuelve el segundo", () => {
  const pantalla = conCambios(conCambios(GUARDADA, SONIDO), CIERRE);
  // El servidor contesta el primero cuando todavia no le ha llegado el segundo.
  const respuesta = conCambios(GUARDADA, SONIDO);
  assert.deepEqual(conCambios(pantalla, losDe(respuesta, SONIDO)), pantalla);
});
