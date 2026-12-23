/**
 * Un pago en una lista: quien y de que banco a la izquierda; cuanto y cuando a la
 * derecha, en columna, para comparar montos de una mirada. Al tocarlo se abre su
 * detalle.
 */

import { unir } from "../lib/clases.js";
import { banco } from "../lib/bancos.js";
import { pesos } from "../lib/format.js";
import { Punto } from "./ui/index.jsx";
import { Iconos } from "./ui/Iconos.jsx";

/**
 * `marcado`: es justo lo que se estaba buscando. `detalle`: lo que va en lugar
 * del banco (la referencia, si coincidio por ella).
 */
export function FilaPago({ pago, cuando, nuevo = false, marcado = false, detalle, alTocar }) {
  const b = banco(pago.banco);
  return (
    <li className={unir(nuevo && "fila-nueva") || undefined}>
      <button type="button" className="fila-tactil" onClick={() => alTocar(pago)}>
        {marcado && <span className="fila-pago-check"><Iconos.Check tam={18} /></span>}
        <span className="fila-tactil-textos">
          <span className="fila-tactil-titulo">{pago.pagador || "Sin nombre"}</span>
          <span className="fila-tactil-sub"><Punto color={b.color} />{detalle || b.label}</span>
        </span>
        <span className="fila-pago-der">
          <span className="fila-tactil-monto num">{pesos(pago.monto)}</span>
          <span className="fila-tactil-sub num">{cuando}</span>
        </span>
      </button>
    </li>
  );
}
