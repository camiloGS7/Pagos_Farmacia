/**
 * Lo que se averigua de los pagos sin volver a preguntarle al servidor: juntar
 * listas, saber que llego de nuevo y contestar "¿ya llego el pago?".
 */

import { banco } from "./bancos.js";

/**
 * A un pago se le reconoce por su `numero` (el de la transaccion) y no por su
 * `id`: el que acaba de llegar se ve antes de quedar guardado, y el id se lo
 * pone la base al guardarlo. Por id, el mismo pago pareceria otro.
 *
 * Varias listas en una, sin repetir, lo mas reciente primero (como las manda la
 * API). Si un pago viene en dos, vale el de la ultima.
 */
export function juntarPagos(...listas) {
  const porNumero = new Map();
  for (const lista of listas) for (const p of lista || []) porNumero.set(p.numero, p);
  const id = (p) => p.id ?? Number.MAX_SAFE_INTEGER;
  return [...porNumero.values()].sort((a, b) => b.fechaHora.localeCompare(a.fechaHora) || id(b) - id(a));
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
 * Que entro entre dos respuestas del Resumen; null si nada. `vistos` son los
 * numeros de los que ya se mostraron.
 *
 * `ultimos` trae solo los cinco mas recientes. Si entraron mas (el telefono
 * estuvo guardado) o entro uno con la hora vieja (el correo se demoro), no
 * alcanzan a salir ahi. Por eso los de hoy se cuentan restando los totales del
 * dia, y `pagos` trae los que se conocen, que pueden ser ninguno. Al reves
 * tambien pasa: uno que ya se conto y no cupo puede asomarse despues, y no es
 * nuevo. Los de otro dia no estan en esos totales: a esos si se les cree.
 */
export function loNuevo(vistos, antes, datos) {
  const sinVer = datos.ultimos.filter((p) => !vistos.has(p.numero));
  const base = datos.fecha === antes.fecha ? antes : { pagos: 0, total: 0 };
  const deHoy = Math.max(0, datos.pagos - base.pagos);
  const deAntes = sinVer.filter((p) => !p.fechaHora.startsWith(datos.fecha));
  if (!deHoy && !deAntes.length) return null;
  return {
    pagos: [...sinVer.filter((p) => p.fechaHora.startsWith(datos.fecha)).slice(0, deHoy), ...deAntes],
    cuantos: deHoy + deAntes.length,
    total: (deHoy ? datos.total - base.total : 0) + deAntes.reduce((s, p) => s + p.monto, 0),
  };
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
