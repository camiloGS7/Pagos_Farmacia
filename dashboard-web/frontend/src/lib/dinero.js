/**
 * Lo que pasa dentro de un campo de dinero, sin React ni navegador: asi se
 * puede probar (test/dinero.test.mjs).
 *
 * El campo muestra "123.456" mientras se escribe. Cada tecla vuelve a poner los
 * puntos, y con eso el navegador manda el cursor al final. Aqui se calcula donde
 * debe quedar: con las mismas cifras a su derecha que tenia antes.
 */

import { cifras } from "./format.js";

/** 999.999.999: de sobra para una farmacia, y un cero pegado no crece sin fin. */
export const MAX_CIFRAS = 9;

const soloCifras = (texto) => String(texto ?? "").replace(/\D/g, "");

/** Pone los puntos y ubica el cursor justo despues de la cifra numero `n`. */
function armar(digitos, n) {
  const limpio = digitos.replace(/^0+(?=\d)/, "");
  const izquierda = Math.max(0, n - (digitos.length - limpio.length));
  const texto = limpio ? cifras(limpio) : "";
  let cursor = 0;
  for (let vistas = 0; cursor < texto.length && vistas < izquierda; cursor += 1) {
    if (/\d/.test(texto[cursor])) vistas += 1;
  }
  return { valor: limpio ? Number(limpio) : null, texto, cursor };
}

/**
 * @param antes  lo que mostraba el campo ("123.456")
 * @param crudo  lo que quedo despues de la tecla, sin acomodar ("1239.456")
 * @param cursor donde quedo el cursor en `crudo`
 * @param tipo   inputType del evento, para saber hacia donde se borro
 */
export function alEscribir({ antes = "", crudo, cursor, tipo = "" }) {
  let digitos = soloCifras(crudo);
  let izquierda = soloCifras(crudo.slice(0, cursor)).length;

  // Se borro solo un punto: lo que la persona quiso borrar es la cifra de al lado.
  if (digitos === soloCifras(antes) && crudo.length < antes.length) {
    if (tipo === "deleteContentBackward" && izquierda > 0) {
      digitos = digitos.slice(0, izquierda - 1) + digitos.slice(izquierda);
      izquierda -= 1;
    } else if (tipo === "deleteContentForward") {
      digitos = digitos.slice(0, izquierda) + digitos.slice(izquierda + 1);
    }
  }

  // Si ya no cabe, la tecla no entra. Recortar por la derecha cambiaria la cifra.
  if (digitos.length > MAX_CIFRAS) return armar(soloCifras(antes), Math.max(0, izquierda - 1));
  return armar(digitos, izquierda);
}

/**
 * "37.500,00", "$ 37,500.00" o "37500" -> 37500. Al pegar si puede venir con
 * centavos: se quitan cuando el ultimo signo separa una o dos cifras.
 */
export function leerMonto(texto) {
  const limpio = String(texto ?? "").trim().replace(/[^\d.,]/g, "");
  const digitos = soloCifras(limpio.replace(/[.,]\d{1,2}$/, ""));
  return digitos ? Number(digitos) : null;
}

/** Pega `pegado` en vez de lo que hay entre `desde` y `hasta`. null si no trae un monto. */
export function alPegar({ antes = "", pegado, desde, hasta }) {
  const monto = leerMonto(pegado);
  if (monto === null) return null;
  const izquierda = soloCifras(antes.slice(0, desde));
  const digitos = izquierda + monto + soloCifras(antes.slice(hasta));
  if (digitos.length > MAX_CIFRAS) return null;
  return armar(digitos, izquierda.length + String(monto).length);
}
