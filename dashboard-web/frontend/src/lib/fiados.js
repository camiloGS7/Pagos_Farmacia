/** Ayudas de fiados y faltantes que no dependen de React. */

import { ahoraBogota, diasEntre } from "./fechas.js";
import { diaMes, pesos } from "./format.js";

export const MEDIOS_ABONO = [
  { valor: "efectivo", etiqueta: "Efectivo" },
  { valor: "transferencia", etiqueta: "Transferencia" },
];
export const NOMBRE_ABONO = { efectivo: "Abono en efectivo", transferencia: "Abono por transferencia" };

/** "  María   Pérez " -> "maria perez" (igual que claveTexto en el servidor). */
export function clave(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** "3001234567" -> "300 123 4567" */
export function telefonoBonito(t) {
  if (!t) return "";
  return t.length === 10 ? `${t.slice(0, 3)} ${t.slice(3, 6)} ${t.slice(6)}` : t;
}

/** Un celular tiene 10 digitos y un fijo, 7. Vacio tambien vale: es opcional. */
export function telefonoValido(texto) {
  let digitos = texto.replace(/\D/g, "");
  if (digitos.length === 12 && digitos.startsWith("57")) digitos = digitos.slice(2);
  return [0, 7, 10].includes(digitos.length);
}

/** "2026-10-21" -> "21 oct"; si es de otro año, "21 oct 2025". */
export function fechaBreve(iso, hoy) {
  if (!iso) return "";
  return iso.slice(0, 4) === (hoy || "").slice(0, 4) ? diaMes(iso) : `${diaMes(iso)} ${iso.slice(0, 4)}`;
}

/** 0 -> "hoy"; 1 -> "ayer"; 12 -> "hace 12 días" */
export function haceDias(n) {
  if (n === null || n === undefined) return "";
  if (n <= 0) return "hoy";
  if (n === 1) return "ayer";
  return `hace ${n} días`;
}

/** Lo unico que hay que saber de cada persona en la lista, con una sola fecha. */
export function comoVa(d, hoy) {
  if (d.saldo <= 0) return d.ultimoAbono ? `Pagó todo el ${fechaBreve(d.ultimoAbono, hoy)}` : "No debe nada";
  if (d.atrasado) return `${d.diasSinAbonar} días sin abonar`;
  // Un abono de antes de esta deuda es de otra que ya pago.
  if (d.ultimoAbono >= d.desde) return `Abonó el ${fechaBreve(d.ultimoAbono, hoy)}`;
  return `Debe desde el ${fechaBreve(d.desde, hoy)}`;
}

const PASOS = { pendiente: ["Anotado", "creadoEn"], pedido: ["Pedido", "pedidoEn"], recibido: ["Llegó", "recibidoEn"] };

/**
 * En que va un producto: { paso: "Pedido ayer", veces: "3 veces", quien: "Lo pidió
 * un cliente: doña Marta" }. `veces` y `quien` son null cuando no dicen nada.
 */
export function comoVaProducto(f, hoy) {
  const [verbo, campo] = PASOS[f.estado];
  const dias = f[campo] && diasEntre(ahoraBogota(new Date(f[campo])).fecha, hoy) - 1;
  return {
    paso: `${verbo} ${haceDias(dias)}`.trim(),
    veces: f.veces > 1 && f.estado !== "recibido" ? `${f.veces} veces` : null,
    quien: [f.motivo === "cliente" && "Lo pidió un cliente", f.nota].filter(Boolean).join(": ") || null,
  };
}

/**
 * Enlace que abre WhatsApp con el mensaje ya escrito. Con un celular
 * colombiano (10 digitos que empiezan por 3) abre el chat de esa persona; sin
 * celular, WhatsApp deja escoger a quien mandarlo.
 */
export function enlaceWhatsApp(texto, telefono) {
  const destino = telefono && /^3\d{9}$/.test(telefono) ? `57${telefono}` : "";
  return `https://wa.me/${destino}?text=${encodeURIComponent(texto)}`;
}

/** El recordatorio de saldo: corto, amable y sin regaños. */
export function mensajeRecordatorio(deudor) {
  const nombre = deudor.nombre.trim().split(/\s+/)[0];
  return (
    `Hola ${nombre}, le escribimos de Farmacia Glosar. ` +
    `Le recordamos que tiene un saldo pendiente de ${pesos(deudor.saldo).replace(" ", " ")}. ` +
    "Cuando pueda pasar a abonar se lo agradecemos. ¡Feliz día!"
  );
}

/** La lista de faltantes como texto, para copiarla o mandarla por WhatsApp. */
export function textoFaltantes(pendientes) {
  const renglones = pendientes.map((f) => `• ${f.producto}${f.cantidad ? ` — ${f.cantidad}` : ""}`);
  return ["Pedido Farmacia Glosar", ...renglones].join("\n");
}
