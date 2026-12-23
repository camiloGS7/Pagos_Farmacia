/**
 * Formato en español de Colombia. Una sola regla para toda la app:
 *   $ 177.900 · 30 % · 14:39 (tablas) · 9:42 p. m. (textos)
 *   mié 21 oct · Miércoles 21 de octubre
 *
 * Las fechas llegan de la API como texto ("2026-10-21", "2026-10-21 14:39:00")
 * y se parten a mano: new Date("2026-10-21") las lee como UTC y en Colombia
 * mostraria el dia anterior.
 */

import { sumarDias } from "./fechas.js";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** 177900 -> "177.900" */
export function cifras(n) {
  return String(Math.abs(Math.round(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * 177900 -> "$ 177.900". Negativos con el menos tipografico. El espacio es de
 * no separacion (U+00A0): el "$" nunca queda solo al final de una linea.
 */
export function pesos(n) {
  return (Number(n) < 0 ? "− $ " : "$ ") + cifras(n);
}

/** Para las etiquetas encima de las barras: "507 mil", "62,3 mil", "1,2 M". */
export function pesosCortos(n) {
  const v = Math.round(Number(n) || 0);
  if (v >= 1000000) return (v / 1000000).toFixed(1).replace(".", ",") + " M";
  if (v >= 1000) {
    const miles = v / 1000;
    return (Number.isInteger(miles) || miles >= 100 ? String(Math.round(miles)) : miles.toFixed(1).replace(".", ",")) + " mil";
  }
  return String(v);
}

/** Con que se pago: "en efectivo", "por transferencia" o, si fue con los dos, cuanto de cada uno. */
export function porMedio(efectivo, transferencia) {
  if (!transferencia) return "en efectivo";
  if (!efectivo) return "por transferencia";
  return `${pesos(efectivo)} en efectivo y ${pesos(transferencia)} por transferencia`;
}

/** 0.304 -> "30 %" */
export function porcentaje(fraccion) {
  return `${Math.round((fraccion || 0) * 100)} %`;
}

/**
 * Como va frente a otro periodo: { cambio: "↑ 12,4 %", frase: "frente a ayer" }.
 * Sin cambio no hay flecha que celebrar: { cambio: null, frase: "Igual que ayer" }.
 * null si no hay con que comparar.
 */
export function comparar(fraccion, contra) {
  if (fraccion === null || fraccion === undefined || !Number.isFinite(fraccion)) return null;
  const cifra = Math.abs(fraccion * 100).toFixed(1);
  if (cifra === "0.0") return { cambio: null, baja: false, frase: `Igual que ${contra}` };
  const baja = fraccion < 0;
  return { cambio: `${baja ? "↓" : "↑"} ${cifra.replace(".", ",")} %`, baja, frase: `frente a ${contra}` };
}

function partes(iso) {
  const [anio, mes, dia] = iso.slice(0, 10).split("-").map(Number);
  const semana = new Date(Date.UTC(anio, mes - 1, dia, 12)).getUTCDay();
  return { anio, mes, dia, semana };
}

/** "2026-10-21" -> "Miércoles 21 de octubre" */
export function fechaLarga(iso) {
  const p = partes(iso);
  return `${mayuscula(DIAS[p.semana])} ${p.dia} de ${MESES[p.mes - 1]}`;
}

/** El dia como se diria: "Hoy, miércoles 21 de octubre", "Ayer, martes 20 de octubre", "Lunes 19 de octubre". */
export function nombreDia(iso, hoy) {
  const dia = iso.slice(0, 10);
  const cerca = dia === hoy ? "Hoy, " : dia === sumarDias(hoy, -1) ? "Ayer, " : "";
  return mayuscula(cerca + fechaLarga(dia).toLowerCase());
}

/** "2026-10-21" -> "mié 21 oct" */
export function fechaCorta(iso) {
  const p = partes(iso);
  return `${DIAS_CORTOS[p.semana]} ${p.dia} ${MESES_CORTOS[p.mes - 1]}`;
}

/** "2026-10-21" -> "Mié 21 oct" (primera columna de las tablas) */
export function diaCorto(iso) {
  return mayuscula(fechaCorta(iso));
}

/** "2026-10-21" -> "Mié 21 de octubre" (encabezado del cierre en el celular) */
export function diaMedio(iso) {
  const p = partes(iso);
  return `${mayuscula(DIAS_CORTOS[p.semana])} ${p.dia} de ${MESES[p.mes - 1]}`;
}

/** "2026-10-21" -> "21 oct" */
export function diaMes(iso) {
  const p = partes(iso);
  return `${p.dia} ${MESES_CORTOS[p.mes - 1]}`;
}

/**
 * Un periodo dentro de una frase: "de hoy", "del 19 de diciembre", "del 16 al 22 de
 * diciembre" o, si pasa de un mes a otro, "del 23 nov al 22 dic".
 */
export function delPeriodo(desde, hasta, hoy) {
  const [a, b] = [partes(desde), partes(hasta)];
  if (desde === hasta) return desde === hoy ? "de hoy" : `del ${b.dia} de ${MESES[b.mes - 1]}`;
  if (desde.slice(0, 7) === hasta.slice(0, 7)) return `del ${a.dia} al ${b.dia} de ${MESES[b.mes - 1]}`;
  return `del ${diaMes(desde)} al ${diaMes(hasta)}`;
}

/** "2026-10-21" -> "Miércoles" */
export function diaSemana(iso) {
  return mayuscula(DIAS[partes(iso).semana]);
}

/** "2026-10-21" -> "miércoles 21" (dentro de una frase o un boton) */
export function diaConNumero(iso) {
  const p = partes(iso);
  return `${DIAS[p.semana]} ${p.dia}`;
}

/** "2026-10-21" -> "mié" (eje de la grafica) */
export function diaSemanaCorto(iso) {
  return DIAS_CORTOS[partes(iso).semana];
}

export function mesCorto(iso) {
  return MESES_CORTOS[partes(iso).mes - 1];
}

/** "2026-10-21 14:39:00" -> "14:39" */
export function hora24(fechaHora) {
  return fechaHora ? fechaHora.slice(11, 16) : "";
}

const FORMATO_HORA = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// Con espacios de no separacion: "p. m." y "2 h" no se parten entre dos renglones.
const enDoce = (h, minutos) => `${h % 12 === 0 ? 12 : h % 12}:${minutos}\u00a0${h < 12 ? "a" : "p"}.\u00a0m.`;

/** Un instante (ISO con zona, o Date) -> "9:42 p. m." en hora de Bogota. */
export function hora12(momento) {
  if (!momento) return "";
  const v = {};
  for (const p of FORMATO_HORA.formatToParts(new Date(momento))) v[p.type] = p.value;
  return enDoce(Number(v.hour), v.minute);
}

/** "2026-10-21 15:18:00" -> "3:18 p. m." */
export const horaLarga = (fechaHora) => enDoce(Number(fechaHora.slice(11, 13)), fechaHora.slice(14, 16));

/** Cierra una frase. "p. m." ya trae su punto: no se le pone otro. */
export const conPunto = (frase) => (frase.endsWith(".") ? frase : `${frase}.`);

/** "9:42 p. m." -> "las 9:42 p. m."; la una es la unica en singular. */
export const conArticulo = (hora) => `${hora.startsWith("1:") ? "la" : "las"} ${hora}`;

/**
 * Cuando llego un pago, como se diria: "hace 3 min", "a las 3:18 p. m.", "ayer a
 * las 8:41 p. m.", "el 21 dic a las 8:41 p. m." `minutos` son los que han pasado.
 */
export function cuandoLlego(fechaHora, hoy, minutos) {
  if (minutos !== null && minutos !== undefined && minutos < 60) return haceCuanto(minutos);
  const dia = fechaHora.slice(0, 10);
  const hora = `a ${conArticulo(horaLarga(fechaHora))}`;
  if (dia === hoy) return hora;
  return `${dia === sumarDias(hoy, -1) ? "ayer" : `el ${diaMes(dia)}`} ${hora}`;
}

/** Saludo segun la hora de Bogota. Antes de las 5 a. m. todavia es de noche. */
export function saludo(hora) {
  if (hora < 5) return "Buenas noches";
  if (hora < 12) return "Buenos días";
  if (hora < 19) return "Buenas tardes";
  return "Buenas noches";
}

/** 4 -> "hace 4 min"; 150 -> "hace 2 h"; 3000 -> "hace 2 días" */
export function haceCuanto(minutos) {
  if (minutos === null || minutos === undefined) return null;
  if (minutos < 1) return "hace un momento";
  if (minutos < 60) return `hace ${minutos}\u00a0min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `hace ${horas}\u00a0h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? "hace 1 día" : `hace ${dias} días`;
}

/** plural(1, "pago", "pagos") -> "1 pago"; plural(9, ...) -> "9 pagos" */
export function plural(n, uno, varios) {
  return `${n.toLocaleString("es-CO")} ${n === 1 ? uno : varios}`;
}
