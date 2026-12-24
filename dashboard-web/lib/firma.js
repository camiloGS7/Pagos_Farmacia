/**
 * La firma de los avisos del lector (ver avisos.py, que hace la otra mitad).
 *
 * Cualquiera en internet puede escribirle a /api/aviso, y un pago inventado en
 * la pantalla de la farmacia seria mercancia entregada sin cobrar. Por eso cada
 * aviso viene firmado: se calcula un codigo con el contenido y una clave que
 * solo tienen el lector y este servidor. Sin la clave no se puede armar uno
 * nuevo ni cambiarle una cifra a uno que ya exista.
 *
 * La clave sale de la contraseña de la base, que los dos ya tienen: no hay que
 * configurar nada mas. La contraseña nunca viaja.
 */

const { createHmac, timingSafeEqual } = require("node:crypto");

/** Un aviso viejo no vale: alguien podria repetirlo. Da margen por si los relojes no coinciden. */
const VIGENCIA_S = 300;

/** La clave, o null si la conexion no trae contraseña (entonces no se aceptan avisos). */
function claveDe(conexion) {
  try {
    const contrasena = decodeURIComponent(new URL(conexion).password);
    return contrasena ? createHmac("sha256", contrasena).update("avisos-directos").digest() : null;
  } catch {
    return null;
  }
}

/** La cabecera X-Firma de un aviso: "t=<segundos>,v1=<codigo>". */
function firmar(clave, cuerpo, momento) {
  return `t=${momento},v1=${createHmac("sha256", clave).update(`${momento}.${cuerpo}`).digest("hex")}`;
}

function firmaValida(clave, cabecera, cuerpo, ahora = Date.now()) {
  const momento = /^t=(\d{1,12}),v1=[0-9a-f]{64}$/.exec(cabecera || "")?.[1];
  if (!clave || !momento || typeof cuerpo !== "string") return false;
  if (Math.abs(ahora / 1000 - Number(momento)) > VIGENCIA_S) return false;
  // timingSafeEqual tarda lo mismo acierte o no: con === se podria adivinar el
  // codigo letra por letra midiendo cuanto se demora la respuesta.
  return timingSafeEqual(Buffer.from(cabecera), Buffer.from(firmar(clave, cuerpo, momento)));
}

module.exports = { claveDe, firmar, firmaValida };
