/**
 * Lo que el lector de correos (escuchar_pagos.py) le va contando al servidor.
 *
 * Manda un mensaje apenas lee un pago, otro apenas lo guarda y, si no pasa
 * nada, uno cada 25 segundos para decir que sigue ahi. Cada mensaje trae su
 * estado completo y no "lo que paso": cuantas cosas ha guardado desde que
 * arranco y que pagos leyo y todavia no estan en la base. Asi, si un mensaje se
 * pierde, el siguiente lo corrige solo.
 *
 * Mientras el lector hable, el servidor no necesita vigilar la base. Si se
 * calla mas de 75 segundos (tres mensajes) deja de confiar y vuelve a
 * preguntarle a la base cada segundo (rutas/envivo.js).
 *
 * Avisa con dos eventos:
 *   "guardo"   en la base hay algo nuevo: lo que se recuerde de ella ya no sirve
 *   "cambio"   las pantallas tienen que volver a pedir
 */

const { EventEmitter } = require("node:events");

const SIN_SENAL_MS = 75000;
const MAX_POR_GUARDAR = 50;

const FECHA_HORA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const esEntero = (n) => Number.isSafeInteger(n) && n >= 0;
const esTexto = (t) => typeof t === "string" && t.length > 0 && t.length <= 200;
const esTextoONada = (t) => t === null || t === undefined || (typeof t === "string" && t.length <= 200);

/** Un pago del mensaje como fila de v_pagos: igual a como quedara al guardarse, pero sin id. */
function filaPorGuardar(p) {
  const sirve = p && esTexto(p.numero) && esEntero(p.monto) && esTexto(p.estado) && FECHA_HORA.test(p.fechaHora)
    && [p.pagador, p.banco, p.referencia].every(esTextoONada);
  return sirve
    ? {
        id: null,
        origen: "breb",
        numero_transaccion: p.numero,
        monto: p.monto,
        estado: p.estado,
        fecha_hora: p.fechaHora,
        pagador: p.pagador ?? null,
        banco: p.banco ?? null,
        referencia: p.referencia ?? null,
        tarjeta: null,
      }
    : null;
}

function leerMensaje(m) {
  if (!m || ![m.arranque, m.turno, m.guardados].every(esEntero)) return null;
  if (!Array.isArray(m.porGuardar) || m.porGuardar.length > MAX_POR_GUARDAR) return null;
  const porGuardar = m.porGuardar.map(filaPorGuardar);
  return porGuardar.every(Boolean) ? { arranque: m.arranque, turno: m.turno, guardados: m.guardados, porGuardar } : null;
}

function crearLector({ ahora = Date.now } = {}) {
  const lector = new EventEmitter();
  // Distingue este arranque del servidor: si se reinicia, la cuenta empieza de
  // cero y una pantalla podria creer que no ha cambiado nada.
  const servidor = ahora().toString(36);
  let senal = -Infinity;
  let ultimo = { arranque: 0, turno: 0, guardados: 0, porGuardar: [] };
  let cambios = 0;

  /** ¿Ha hablado hace poco? */
  lector.vivo = () => ahora() - senal < SIN_SENAL_MS;

  /** Los pagos que leyo y todavia no estan en la base. */
  lector.porGuardar = () => ultimo.porGuardar;

  /** Cambia cada vez que las pantallas deben volver a pedir (ver rutas/envivo.js). */
  lector.marca = () => `d${servidor}-${cambios}`;

  /** Recibe un mensaje ya verificado. false si no se entiende. */
  lector.recibir = (mensaje) => {
    const nuevo = leerMensaje(mensaje);
    if (!nuevo) return false;

    const volvio = !lector.vivo();
    const esOtro = nuevo.arranque !== ultimo.arranque;
    // Llego tarde y ya hay uno mas nuevo, o es de un lector que Railway esta
    // apagando porque ya arranco el que lo reemplaza (`arranque` es su hora).
    if (!volvio && (nuevo.arranque < ultimo.arranque || (!esOtro && nuevo.turno <= ultimo.turno))) return true;

    // Si estuvo callado o es otro, pudo guardar cosas que no alcanzo a contar.
    const guardo = volvio || esOtro || nuevo.guardados !== ultimo.guardados;
    const conocidos = new Set(ultimo.porGuardar.map((p) => p.numero_transaccion));
    const llego = nuevo.porGuardar.some((p) => !conocidos.has(p.numero_transaccion));
    senal = ahora();
    ultimo = nuevo;

    if (guardo) lector.emit("guardo");
    if (guardo || llego) {
      cambios += 1;
      lector.emit("cambio");
    }
    return true;
  };

  return lector;
}

module.exports = { crearLector };
