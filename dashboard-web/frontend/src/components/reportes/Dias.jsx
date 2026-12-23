/**
 * Los dias, uno por renglon: en tabla donde caben todas las columnas y, en lo demas,
 * en lista. El renglon entero lleva al cierre de ese dia.
 *
 * Con `medios` dice tambien cuanto entro por cada uno (Ventas totales).
 */

import { unir } from "../../lib/clases.js";
import { diaCorto, pesos } from "../../lib/format.js";
import { navegar } from "../../lib/ruta.js";
import { EstadoDia, porCerrar } from "./EstadoDia.jsx";

const MEDIOS = [["Bre-B", "breb"], ["Datáfono", "tarjeta"], ["Efectivo", "efectivo"]];

const enlaceA = (dia) => `#/reportes/cierre/${dia.fecha}`;
/** Sin cierre no se sabe cuanto efectivo hubo: eso no es un cero. */
const monto = (valor) => (valor === null ? "—" : pesos(valor));
const egresos = (dia) => (dia.egresos ? pesos(dia.egresos) : "—");

const Dato = ({ nombre, children }) => <span>{nombre} <b>{children}</b></span>;

function Lista({ filas, medios }) {
  return (
    <ul className="lista-filas">
      {filas.map((d) => (
        <li key={d.fecha}>
          <a className="fila-tactil dia-fila" href={enlaceA(d)}>
            <span className="fila-tactil-titulo">{diaCorto(d.fecha)}</span>
            <EstadoDia dia={d} enlace={false} />
            <span className="dia-neto">Neto <strong className="num">{pesos(d.neto)}</strong></span>
            <span className="dia-datos num">
              {medios
                ? MEDIOS.map(([nombre, clave]) => <Dato key={clave} nombre={nombre}>{monto(d[clave])}</Dato>)
                : <Dato nombre="Ventas">{pesos(d.ventas)}</Dato>}
              {porCerrar(d) && !medios
                ? <span>Falta el efectivo</span>
                : (medios || d.egresos > 0) && <Dato nombre="Egresos">{egresos(d)}</Dato>}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function Tabla({ filas, medios }) {
  const columnas = [...(medios ? MEDIOS.map(([nombre]) => nombre) : []), "Ventas", "Egresos", "Neto", "Estado"];
  return (
    <table className="tabla dias-tabla">
      <thead>
        <tr>
          <th scope="col">Día</th>
          {columnas.map((nombre) => <th key={nombre} scope="col" className="der">{nombre}</th>)}
        </tr>
      </thead>
      <tbody>
        {filas.map((d) => (
          <tr key={d.fecha} className="tabla-fila-accion" onClick={() => navegar(enlaceA(d))}>
            <td className="celda-dia"><a className="tabla-enlace" href={enlaceA(d)} onClick={(e) => e.stopPropagation()}>{diaCorto(d.fecha)}</a></td>
            {medios && MEDIOS.map(([, clave]) => <td key={clave} className="der num">{monto(d[clave])}</td>)}
            <td className={unir("der num", medios && "suma")}>{pesos(d.ventas)}</td>
            <td className="der tenue num">{egresos(d)}</td>
            <td className="der fuerte num">{pesos(d.neto)}</td>
            <td className="der"><EstadoDia dia={d} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const Dias = ({ enTabla, ...resto }) => (enTabla ? <Tabla {...resto} /> : <Lista {...resto} />);
