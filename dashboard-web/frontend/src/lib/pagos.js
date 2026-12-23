/**
 * Lo que se averigua de los pagos sin volver a preguntarle al servidor: juntar
 * listas, saber que llego de nuevo y contestar "¿ya llego el pago?".
 */

import { banco } from "./bancos.js";

/** Varias listas en una, sin repetir, lo mas reciente primero (como las manda la API). */
export function juntarPagos(...listas) {
  const porId = new Map();
  for (const lista of listas) for (const p of lista || []) porId.set(p.id, p);
  return [...porId.values()].sort((a, b) => b.fechaHora.localeCompare(a.fechaHora) || b.id - a.id);
}

export const esDatafono = (pago) => pago.origen === "datafono";

/** Con la que se busca un pago: en el datafono, la autorizacion del comprobante. */
export const referenciaDe = (pago) => pago.referencia || pago.numero;

/** [pagos] -> [{ dia: "2026-12-22", pagos: [...] }], en el orden en que vienen. */
export function porDia(pagos) {
  const dias = [];
  for (const p of pagos) {
    const dia = p.fechaHora.slice(0, 10);
    if (dias.at(-1)?.dia !== dia) dias.push({ dia, pagos: [] });
    dias.at(-1).pagos.push(p);
  }
  return dias;
}

/**
 * Que entro entre dos respuestas del Resumen; null si nada. `vistos` son los ids
 * que ya se mostraron.
 *
 * `ultimos` trae solo los cinco mas recientes. Si entraron mas (el telefono
 * estuvo guardado) o entro uno con la hora vieja (el correo se demoro), no
 * alcanzan a salir ahi: la cuenta sale de restar los totales del dia, y `pagos`
 * trae los que se conocen, que pueden ser ninguno.
 */
export function loNuevo(vistos, antes, datos) {
  const pagos = datos.ultimos.filter((p) => !vistos.has(p.id));
  const base = datos.fecha === antes.fecha ? antes : { pagos: 0, total: 0 };
  const delDia = datos.pagos - base.pagos;
  if (delDia > pagos.length) return { pagos, cuantos: delDia, total: datos.total - base.total };
  return pagos.length ? { pagos, cuantos: pagos.length, total: pagos.reduce((s, p) => s + p.monto, 0) } : null;
}

/* ------------------------------------------------------------------ *
 * ¿Ya llego el pago?
 * ------------------------------------------------------------------ */

const normalizar = (t) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * "$ 48.500 Andréa" -> ["48500", "andrea"]. Los puntos (o espacios) de los miles
 * se pegan y los centavos sobran.
 */
export function palabrasDe(texto) {
  return normalizar(texto)
    .replace(/,\d{2}(?!\d)/g, "")
    .replace(/(\d)[.,\s](?=\d{3}(?!\d))/g, "$1")
    .split(/[^a-z0-9ñ]+/)
    .filter(Boolean);
}

/** Las ventas con tarjeta se buscan como las nombra Gloria. */
const ALIAS_DATAFONO = "datafono bold tarjeta";

const SEGURO = 1;
const REFERENCIA = 2;
const PARECIDO = 3;

/** Que tanto coincide una palabra con un pago; 0 si no coincide. */
function coincide(pago, palabra) {
  const referencias = normalizar(`${pago.referencia} ${pago.numero}`);
  if (/^\d+$/.test(palabra)) {
    const monto = String(pago.monto);
    if (monto === palabra) return SEGURO;
    if (palabra.length >= 4 && (referencias.includes(palabra) || (pago.pagador || "").includes(palabra))) return REFERENCIA;
    return monto.startsWith(palabra) ? PARECIDO : 0;
  }
  const b = banco(pago.banco);
  const nombres = palabrasDe(`${pago.pagador} ${b.label} ${b.clave} ${pago.banco} ${pago.origen === "datafono" ? ALIAS_DATAFONO : ""}`);
  if (nombres.some((n) => n.startsWith(palabra))) return SEGURO;
  return palabra.length >= 3 && referencias.includes(palabra) ? REFERENCIA : 0;
}

/** Un pago vale lo que su palabra menos segura; si una no coincide, no sale. */
function clasificar(pagos, palabras) {
  const grupos = { [SEGURO]: [], [REFERENCIA]: [], [PARECIDO]: [] };
  for (const p of pagos || []) {
    const notas = palabras.map((w) => coincide(p, w));
    if (notas.every(Boolean)) grupos[Math.max(...notas)].push(p);
  }
  return grupos;
}

/**
 * Busca por monto, nombre, banco o referencia (se pueden mezclar: "andrea
 * 5000") y dice que tan seguro es lo que encontro:
 *
 *   seguro      el monto es ese mismo, o el nombre o el banco coinciden
 *   referencia  esas cifras estan en la referencia o en la tarjeta
 *   parecido    el monto apenas empieza igual: sirve mientras termina de
 *               escribir, no para contestarle a un cliente
 *
 * Primero los de hoy y, si no esta, los de ayer: a las 12:30 a. m. lo que
 * pagaron por la tarde ya es "ayer". Devuelve null si no hay nada.
 */
export function buscarPago(texto, { hoy, ayer }) {
  const palabras = palabrasDe(texto);
  if (!palabras.length) return null;
  const [a, b] = [clasificar(hoy, palabras), clasificar(ayer, palabras)];
  for (const [nota, tipo] of [[SEGURO, "seguro"], [REFERENCIA, "referencia"]]) {
    if (a[nota].length) return { tipo, dia: "hoy", pagos: a[nota] };
    if (b[nota].length) return { tipo, dia: "ayer", pagos: b[nota] };
  }
  return a[PARECIDO].length ? { tipo: "parecido", dia: "hoy", pagos: a[PARECIDO] } : null;
}

/** El monto que se esta buscando, si lo que se escribio es solo eso. */
export function montoBuscado(texto) {
  const palabras = palabrasDe(texto);
  return palabras.length === 1 && /^\d{1,9}$/.test(palabras[0]) ? Number(palabras[0]) : null;
}
