/**
 * Lo que quedo por hacer fuera de la caja: cuanto deben los fiados, que hay que
 * pedir y, si ayer no se cerro, el cierre. Cada tarjeta lleva a su pantalla.
 *
 * Si una consulta falla, su tarjeta no sale: el Resumen no depende de ellas.
 */

import { unir } from "../../lib/clases.js";
import { useFaltantes, useFiados } from "../../lib/consultas.js";
import { diaConNumero, pesos, plural } from "../../lib/format.js";
import { porCerrar } from "../reportes/EstadoDia.jsx";
import { Card, CargandoCard } from "../ui/index.jsx";
import { Iconos } from "../ui/Iconos.jsx";

function Atajo({ href, titulo, Icono, className, children }) {
  return (
    <Card as="a" href={href} className={unir("atajo", className)}>
      <span className="atajo-arriba">
        <span className="kpi-etiqueta">{titulo}</span>
        <Icono tam={18} />
      </span>
      {children}
    </Card>
  );
}

function deQuienes({ personas, atrasadas }, diasAtraso) {
  if (!personas) return "Nadie debe";
  if (!atrasadas) return plural(personas, "persona", "personas");
  return (
    <>
      {plural(personas, "persona", "personas")}, <strong>{atrasadas} con más de {diasAtraso} días</strong>
    </>
  );
}

function porPedir(pendientes, pedidos) {
  if (!pendientes) return { valor: "Nada", nota: pedidos ? `${pedidos} en camino` : "No hay faltantes" };
  return {
    valor: pendientes,
    nota: (pendientes === 1 ? "producto" : "productos") + (pedidos ? `, y ${pedidos} en camino` : ""),
  };
}

/** `ayer` es la fila de ayer en /api/cierres. */
export function Pendientes({ ayer }) {
  const { data: fiados, isPending: faltanFiados } = useFiados();
  const { data: faltantes, isPending: faltaPedido } = useFaltantes();
  const sinCerrar = ayer && porCerrar(ayer);
  const pedido = faltantes && porPedir(faltantes.pendientes.length, faltantes.pedidos.length);
  if (!fiados && !faltanFiados && !pedido && !faltaPedido && !sinCerrar) return null;
  return (
    <section className="atajos" aria-label="Pendientes">
      {faltanFiados && <CargandoCard forma="dato" className="atajo" etiqueta="Cargando los fiados" />}
      {fiados && (
        <Atajo href="#/fiados" titulo="Te deben" Icono={Iconos.Fiados}>
          <span className="atajo-valor num">{pesos(fiados.totales.saldo)}</span>
          <span className="atajo-nota">{deQuienes(fiados.totales, fiados.diasAtraso)}</span>
        </Atajo>
      )}
      {faltaPedido && <CargandoCard forma="dato" className="atajo" etiqueta="Cargando los faltantes" />}
      {pedido && (
        <Atajo href="#/faltantes" titulo="Por pedir" Icono={Iconos.Faltantes}>
          <span className="atajo-valor num">{pedido.valor}</span>
          <span className="atajo-nota">{pedido.nota}</span>
        </Atajo>
      )}
      {sinCerrar && (
        <Atajo href={`#/reportes/cierre/${ayer.fecha}`} titulo="Cierre de ayer" Icono={Iconos.Reportes} className="atajo-cierre">
          <span className="atajo-valor">Sin hacer</span>
          <span className="btn btn-pendiente">Cerrar el {diaConNumero(ayer.fecha)}</span>
        </Atajo>
      )}
    </section>
  );
}
