/** Como quedo un dia: cerrado, editado, sin guardar (hoy) o abierto. */

import { unir } from "../../lib/clases.js";
import { Pill } from "../ui/index.jsx";

const ESTADOS = {
  cerrado: { texto: "Cerrado", tono: "ok" },
  editado: { texto: "Editado", tono: "info" },
  "sin-guardar": { texto: "Sin guardar", tono: "warn" },
  // Un domingo o un festivo que no se abrio: no hay nada que cerrar.
  "sin-cierre": { texto: "Sin movimiento", tono: "neutro" },
};

/** Hubo pagos y nadie conto el efectivo. */
export const porCerrar = (dia) => dia.estado === "sin-cierre" && dia.ventas > 0;

/**
 * El dia que quedo abierto no solo lo dice: lleva a cerrarlo. `enlace={false}`
 * es para los renglones que ya son un enlace entero al mismo dia.
 */
export function EstadoDia({ dia, enlace = true, className }) {
  if (porCerrar(dia)) {
    const clases = unir("btn btn-pendiente", className);
    return enlace
      ? <a className={clases} href={`#/reportes/cierre/${dia.fecha}`}>Cerrar este día</a>
      : <span className={clases}>Cerrar este día</span>;
  }
  const { tono, texto } = ESTADOS[dia.estado];
  return <Pill tono={tono} className={className}>{texto}</Pill>;
}
