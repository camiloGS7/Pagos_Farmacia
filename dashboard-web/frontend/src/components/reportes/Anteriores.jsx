/** Los ultimos cinco dias, debajo del cierre. Los que quedaron abiertos llevan a cerrarlos. */

import { mensajeDeError } from "../../lib/api.js";
import { diaCorto, pesos } from "../../lib/format.js";
import { navegar } from "../../lib/ruta.js";
import { Button, Card, CabeceraCard } from "../ui/index.jsx";
import { Iconos } from "../ui/Iconos.jsx";
import { EstadoDia, porCerrar } from "./EstadoDia.jsx";

const DIAS = 5;

/** Sin cierre, las ventas no traen el efectivo: hay que decirlo, no mostrar un total que parece completo. */
const nota = (d) => (porCerrar(d) ? "Falta el efectivo" : d.egresos ? `Egresos ${pesos(d.egresos)}` : null);

export function Anteriores({ consulta, movil, irAVentas }) {
  const filas = (consulta.data?.filas || []).slice(0, DIAS);
  return (
    <Card className="anteriores" aria-labelledby="anteriores-t">
      <CabeceraCard id="anteriores-t" nivel={3} titulo="Cierres anteriores">
        <Button variante="enlace" onClick={irAVentas}>
          {movil ? "Ver todo" : "Ver todas las ventas"}
          <Iconos.Derecha tam={16} />
        </Button>
      </CabeceraCard>
      {consulta.isError && <p className="vacio" role="alert">{mensajeDeError(consulta.error)}</p>}
      {movil ? (
        <ul className="lista-filas">
          {filas.map((d) => (
            <li key={d.fecha}>
              <a className="fila-tactil" href={`#/reportes/cierre/${d.fecha}`}>
                <span className="fila-tactil-textos">
                  <span className="fila-tactil-titulo">{diaCorto(d.fecha)}</span>
                  <span className="fila-tactil-sub fila-dia-sub num">
                    <span>Ventas {pesos(d.ventas)}</span>
                    {nota(d) && <span>{nota(d)}</span>}
                  </span>
                </span>
                <span className="fila-dia-der">
                  <span className="fila-dia-neto"><span>Neto</span><strong className="num">{pesos(d.neto)}</strong></span>
                  <EstadoDia dia={d} enlace={false} />
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <div className="tabla-caja">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col" className="der">Ventas</th>
                <th scope="col" className="der">Egresos</th>
                <th scope="col" className="der">Neto</th>
                <th scope="col" className="der">Estado</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((d) => (
                <tr key={d.fecha} className="tabla-fila-accion" onClick={() => navegar(`/reportes/cierre/${d.fecha}`)}>
                  <td className="celda-dia"><a className="tabla-enlace" href={`#/reportes/cierre/${d.fecha}`} onClick={(e) => e.stopPropagation()}>{diaCorto(d.fecha)}</a></td>
                  <td className="der num">{pesos(d.ventas)}</td>
                  <td className="der tenue num">{d.egresos ? pesos(d.egresos) : "—"}</td>
                  <td className="der fuerte num">{pesos(d.neto)}</td>
                  <td className="der"><EstadoDia dia={d} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
