/**
 * ¿Se le puede creer a la pantalla? Un solo estado para toda la app: el menu,
 * el Resumen, Ajustes y la franja de arriba dicen lo mismo.
 *
 *   sin-internet  el equipo no tiene red
 *   sin-servidor  hay red, pero el sistema no contesta
 *   cargando      todavia no ha llegado nada
 *   atrasado      lo que se ve es viejo y se esta pidiendo otra vez (pasa un
 *                 momento al desbloquear el telefono)
 *   sin-pagos     van 2 horas de atencion sin pagos: puede que el correo no se
 *                 este leyendo
 *   al-dia        lo que se ve es lo que hay
 *
 * El tono es como se pinta: "ok", "espera", "aviso" (hay que hacer algo) o
 * "falla" (ademas, no se le puede creer a lo que se ve).
 *
 * "Al dia" habla de la pantalla, no de la farmacia: a las 6 a. m. esta al dia
 * aunque el ultimo pago sea de anoche.
 */

import { HORARIO, ahoraBogota } from "./fechas.js";
import { conArticulo, conPunto, cuandoLlego, haceCuanto, hora12 } from "./format.js";

/** La app pregunta cada minuto: con mas de dos sin respuesta, lo que se ve es viejo. */
const VIEJO_MS = 130000;
const SIN_PAGOS_MIN = 120;

/** Los minutos vienen del servidor; se les suma lo que paso desde que contesto. */
export function minutosDesdeElUltimo(datos, actualizadoEn, reloj) {
  if (!datos?.ultimoPago) return null;
  return datos.ultimoPago.minutos + Math.max(0, Math.floor((reloj - actualizadoEn) / 60000));
}

/** "Lo que ves es de las 4:17 p. m." */
function loQueSeVe(actualizadoEn, hoy) {
  const instante = new Date(actualizadoEn);
  const hora = conArticulo(hora12(instante));
  return conPunto(`Lo que ves es de ${ahoraBogota(instante).fecha === hoy ? hora : `otro día, a ${hora}`}`);
}

/**
 * `ahora` es la hora de Bogota ({ fecha, h, m }) y `reloj` el mismo momento en
 * milisegundos. `error` es el de la ultima vez que se pidio el Resumen.
 */
export function estadoPagos({ conectada, error, datos, actualizadoEn, ahora, reloj }) {
  const minutos = minutosDesdeElUltimo(datos, actualizadoEn, reloj);
  const estado = (tipo, tono, titulo, detalle) => ({ tipo, tono, titulo, detalle, minutos });
  const deAntes = datos ? loQueSeVe(actualizadoEn, ahora.fecha) : null;

  if (!conectada) return estado("sin-internet", "falla", "Sin internet", deAntes || "Revisa tu conexión.");
  if (error) return estado("sin-servidor", "falla", "El sistema no responde", deAntes || "Intenta de nuevo en un momento.");
  if (!datos) return estado("cargando", "espera", "Buscando pagos…", "");
  if (reloj - actualizadoEn > VIEJO_MS) return estado("atrasado", "espera", "Actualizando…", deAntes);

  // Solo cuentan las horas de atencion: el silencio empieza, a lo sumo, al abrir
  // y termina al cerrar. De noche se sigue avisando: es la hora del cierre, y si
  // faltan pagos no va a cuadrar.
  const deHoy = datos.ultimoPago?.fechaHora.startsWith(ahora.fecha);
  const esteMinuto = ahora.h * 60 + ahora.m;
  const desde = Math.max(HORARIO.abre * 60, deHoy ? esteMinuto - minutos : 0);
  if (Math.min(esteMinuto, HORARIO.cierra * 60) - desde >= SIN_PAGOS_MIN) {
    return estado("sin-pagos", "aviso", deHoy ? `Sin pagos ${haceCuanto(minutos)}` : "Hoy no han llegado pagos", "Confirma en la app del banco.");
  }

  return estado(
    "al-dia", "ok", "Al día",
    datos.ultimoPago ? conPunto(`Último pago ${cuandoLlego(datos.ultimoPago.fechaHora, ahora.fecha, minutos)}`) : "Todavía no hay pagos."
  );
}
