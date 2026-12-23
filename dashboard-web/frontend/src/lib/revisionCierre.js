/**
 * Lo que vale la pena preguntar antes de guardar el cierre. No cambia ninguna
 * cuenta ni bloquea nada: encuentra lo que parece un descuido (un egreso sin
 * agregar, la base vacia, un cero de mas) y dice que cifras mostrar.
 */

import { egresoEscrito } from "./estadoCierre.js";

/** Con menos cierres que estos no se sabe que es lo normal. */
const MINIMO_CIERRES = 3;

/**
 * Entre que valores se movio un monto en los ultimos cierres, o null si hay muy
 * pocos. Se dejan por fuera los que se alejan cinco veces del de la mitad: un
 * error viejo no puede volver normal otro igual.
 */
export function loUsual(valores) {
  const v = valores.filter((n) => n > 0).sort((a, b) => a - b);
  if (v.length < MINIMO_CIERRES) return null;
  const mitad = v[Math.floor(v.length / 2)];
  const sanos = v.filter((n) => n >= mitad / 5 && n <= mitad * 5);
  return { desde: sanos[0], hasta: sanos[sanos.length - 1] };
}

/** Mas del doble del mayor, o menos de la tercera parte del menor. */
const seSale = (valor, usual) => Boolean(usual) && (valor > usual.hasta * 2 || valor < usual.desde / 3);

/** Cuanta plata falta para completar la base, si es que falta (> 0). */
export const faltanteDeCaja = (estado, calc) => (estado.base || 0) - (estado.contado || 0) - calc.egresosEfectivo;

/**
 * Lo primero que hay que revisar, o null si todo se ve bien.
 *
 *   estado     el del formulario (lib/estadoCierre.js)
 *   calc       sus cuentas (lib/cierre.js)
 *   recientes  los ultimos dias, del mas nuevo al mas viejo (GET /api/cierres)
 */
export function revisarCierre({ estado, calc, recientes = [] }) {
  const cerrados = recientes.filter((d) => d.cerrado);

  if (egresoEscrito(estado)) {
    const egreso = { ...estado.egreso, concepto: estado.egreso.concepto.trim() };
    return { tipo: "egreso", egreso, falta: !egreso.concepto ? "concepto" : !egreso.monto ? "monto" : null };
  }

  if (!estado.contado) return { tipo: "sin-efectivo" };

  const bases = cerrados.map((d) => d.baseInicial || 0);
  if (!estado.base) {
    // Si nunca ha usado base, que este vacia no es un descuido.
    if (!bases.length || bases.some(Boolean)) return { tipo: "sin-base", ultima: bases.find(Boolean) || null };
  } else if (seSale(estado.base, loUsual(bases))) {
    return { tipo: "base", usual: loUsual(bases) };
  }

  // La formula nunca baja de cero: si daria menos, falta plata en la caja.
  const faltante = faltanteDeCaja(estado, calc);
  if (faltante > 0) return { tipo: "efectivo", faltante };

  const usual = loUsual(cerrados.map((d) => d.efectivo));
  if (seSale(calc.ventaEfectivo, usual)) return { tipo: "efectivo", usual };
  return null;
}
