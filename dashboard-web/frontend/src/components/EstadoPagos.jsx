/**
 * El estado de los pagos (lib/estadoPagos.js) donde se dice con palabras:
 *
 *   LineaEstado   en el Resumen, junto a la fecha
 *   FranjaEstado  encima de cualquier pantalla, solo si algo falla: lo que se
 *                 esta viendo puede no estar completo
 *
 * En el menu lateral lo pinta Navegacion.jsx y en Ajustes, Configuracion.jsx.
 */

export function LineaEstado({ estado }) {
  if (estado.tono === "falla") return null; // la franja ya lo dice, mas grande
  return (
    <a className={`estado estado-${estado.tono}`} href="#/configuracion/captura">
      <span className="punto" aria-hidden="true" />
      {estado.titulo}
    </a>
  );
}

/** Sin nada cargado no sale: cada pantalla ya dice su propio error y ofrece reintentar. */
export function FranjaEstado({ estado, hayDatos }) {
  return (
    <div role="status" className="franja-caja">
      {estado.tono === "falla" && hayDatos && (
        <p className="franja"><strong>{estado.titulo}.</strong> {estado.detalle}</p>
      )}
    </div>
  );
}
