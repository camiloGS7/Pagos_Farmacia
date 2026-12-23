/**
 * Lo que se pregunta antes de guardar el cierre; cuando se pregunta lo decide
 * lib/revisionCierre.js. Va en su propia ventana, muestra las cifras y deja
 * como boton principal el de revisar.
 */

import { useRef } from "react";

import { pesos } from "../../lib/format.js";
import { Pregunta } from "../ui/index.jsx";
import { ID_CONCEPTO, ID_MONTO } from "./Egresos.jsx";

/** La cuenta del efectivo, renglon por renglon: ahi se ve cual numero esta mal. */
function Cuenta({ estado, calc }) {
  return (
    <dl className="cuenta num">
      <div><dt>Contado al cerrar</dt><dd>{pesos(estado.contado)}</dd></div>
      <div><dt>Base al abrir</dt><dd>− {pesos(estado.base)}</dd></div>
      {calc.egresosEfectivo > 0 && <div><dt>Egresos en efectivo</dt><dd>+ {pesos(calc.egresosEfectivo)}</dd></div>}
      <div className="cuenta-total"><dt>Venta en efectivo</dt><dd>{pesos(calc.ventaEfectivo)}</dd></div>
    </dl>
  );
}

const entre = ({ desde, hasta }) =>
  desde === hasta
    ? <>fue de <strong className="num">{pesos(desde)}</strong></>
    : <>estuvo entre <strong className="num">{pesos(desde)}</strong> y <strong className="num">{pesos(hasta)}</strong></>;

/** Titulo, explicacion, botones y a que campo lleva "revisar". */
function textos({ tipo, egreso, falta, usual, ultima, faltante, estado, calc }) {
  switch (tipo) {
    case "egreso":
      return falta
        ? {
            titulo: "Quedó un egreso a medias",
            detalle: <p>{falta === "monto" ? `A «${egreso.concepto}» le falta el monto.` : `Falta decir qué se pagó con los ${pesos(egreso.monto)}.`}</p>,
            seguro: "Terminarlo", arriesgado: "Guardar sin él", campo: falta === "monto" ? ID_MONTO : ID_CONCEPTO,
          }
        : {
            titulo: "Falta agregar un egreso",
            detalle: <p>Escribiste <strong>«{egreso.concepto}»</strong> por <strong className="num">{pesos(egreso.monto)}</strong>, pero no está en la lista.</p>,
            seguro: "Agregarlo y guardar", arriesgado: "Guardar sin él",
          };
    case "sin-efectivo":
      return {
        titulo: "¿Guardar sin efectivo?",
        detalle: <p>No escribiste cuánto contaste. A las ventas les faltaría el efectivo: quedarían en <strong className="num">{pesos(calc.ventas)}</strong>.</p>,
        seguro: "Escribir el efectivo", arriesgado: "Guardar sin efectivo", campo: "contado",
      };
    case "sin-base":
      return {
        titulo: "Falta la base de caja",
        detalle: (
          <>
            <Cuenta estado={estado} calc={calc} />
            <p>{ultima ? <>La última vez fue de <strong className="num">{pesos(ultima)}</strong>. </> : null}Sin restar la base, la venta en efectivo queda más alta.</p>
          </>
        ),
        seguro: "Escribir la base", arriesgado: "Guardar sin base", campo: "base",
      };
    case "base":
      return {
        titulo: `¿La base es de ${pesos(estado.base)}?`,
        detalle: <><Cuenta estado={estado} calc={calc} /><p>En los últimos cierres {entre(usual)}.</p></>,
        seguro: "Revisar la base", arriesgado: "Guardar así", campo: "base",
      };
    default:
      return {
        titulo: "¿El efectivo está bien?",
        detalle: (
          <>
            <Cuenta estado={estado} calc={calc} />
            <p>
              {faltante
                ? <>Lo contado no alcanza para la base: faltan <strong className="num">{pesos(faltante)}</strong>.</>
                : <>En los últimos cierres {entre(usual)}.</>}
            </p>
          </>
        ),
        seguro: "Revisar el efectivo", arriesgado: "Guardar así", campo: "contado",
      };
  }
}

/** Lleva el cursor al campo con lo escrito seleccionado, para reemplazarlo de una. */
function irAlCampo(id) {
  const campo = document.getElementById(id);
  campo?.focus();
  campo?.select();
}

/** `revision` trae ademas el estado y las cuentas que se revisaron. Escape es volver sin guardar. */
export function PreguntaRevision({ revision, alCerrar, alGuardar, alAgregarEgreso, alSoltarEgreso }) {
  // Al cerrarse sigue pintada mientras se va, con lo ultimo que pregunto.
  const ultima = useRef(null);
  if (revision) ultima.current = revision;
  const r = ultima.current;
  if (!r) return null;
  const t = textos(r);
  const deEgreso = r.tipo === "egreso";
  return (
    <Pregunta
      // Si despues de una viene otra, es una ventana nueva: un doble toque en la
      // primera no contesta la segunda.
      key={r.tipo}
      abierto={Boolean(revision)}
      titulo={t.titulo}
      seguro={t.seguro}
      alSeguro={() => {
        if (deEgreso && !r.falta) return alAgregarEgreso(r);
        alCerrar();
        return irAlCampo(t.campo);
      }}
      arriesgado={t.arriesgado}
      alArriesgar={() => (deEgreso ? alSoltarEgreso(r) : alGuardar(r))}
      alCerrar={alCerrar}
    >
      {t.detalle}
    </Pregunta>
  );
}
