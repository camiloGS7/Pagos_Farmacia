/**
 * El detalle de un pago: al lado de la lista cuando cabe (PanelPago) o encima, en
 * una hoja (HojaPago). Adentro es el mismo: cuanto y quien, los datos y, pegados a
 * ellos, los dos botones.
 */

import { useState } from "react";

import { banco } from "../lib/bancos.js";
import { copiar } from "../lib/copiar.js";
import { hoyBogota } from "../lib/fechas.js";
import { horaLarga, nombreDia, pesos } from "../lib/format.js";
import { esDatafono, referenciaDe } from "../lib/pagos.js";
import { BotonIcono, BottomSheet, Button, Punto } from "./ui/index.jsx";
import { Iconos } from "./ui/Iconos.jsx";
import { useToast } from "./ui/Toast.jsx";

/** Busca el correo original en Gmail por el numero del pago. */
function enlaceCorreo(pago) {
  return `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(`"${pago.numero}"`)}`;
}

const queEs = (pago) => (esDatafono(pago) ? "Venta con datáfono" : "Pago recibido");
const conTarjeta = (pago) => esDatafono(pago) && Boolean(pago.tarjeta?.ultimos4);

/** Los renglones, en el orden en que se comparan con el comprobante del cliente. */
function datosDe(pago) {
  const cuando = [["Fecha", nombreDia(pago.fechaHora, hoyBogota())], ["Hora", horaLarga(pago.fechaHora)]];
  if (!esDatafono(pago)) {
    const b = banco(pago.banco);
    return [["Banco", b.label, b.color], ...cuando, ["Referencia", referenciaDe(pago), "mono"]];
  }
  const t = pago.tarjeta || {};
  return [
    ["Medio", "Datáfono de Bold", "var(--m-tarjeta)"],
    t.tipoCuenta && ["Cuenta", t.tipoCuenta],
    ...cuando,
    t.autorizacion && [conTarjeta(pago) ? "Autorización" : "Referencia", t.autorizacion, "mono"],
    ["ID de Bold", pago.numero, "mono"],
  ].filter(Boolean);
}

function Contenido({ pago, etiqueta, idTitulo, children }) {
  const { mostrar } = useToast();
  const [copiada, setCopiada] = useState(false);
  const que = conTarjeta(pago) ? "autorización" : "referencia";
  const copiarla = async () => {
    const ok = await copiar(referenciaDe(pago));
    setCopiada(ok);
    if (!ok) mostrar({ tipo: "error", titulo: `No pudimos copiar la ${que}.`, texto: `Escríbela a mano: ${referenciaDe(pago)}` });
  };

  return (
    <>
      <div className="detalle-cabeza">
        <div className="detalle-cabeza-textos">
          <h2 id={idTitulo} className="kpi-etiqueta">{etiqueta}</h2>
          <span className="detalle-monto num">{pesos(pago.monto)}</span>
          <span className="detalle-nombre">{pago.pagador || "Sin nombre"}</span>
        </div>
        {children}
      </div>
      <dl className="detalle-datos">
        {datosDe(pago).map(([nombre, valor, extra]) => (
          <div key={nombre}>
            <dt>{nombre}</dt>
            <dd className={extra === "mono" ? "mono" : undefined}>
              {extra && extra !== "mono" && <Punto color={extra} />}
              {valor}
            </dd>
          </div>
        ))}
      </dl>
      <div className="detalle-acciones">
        <Button
          variante="secundario"
          icono={copiada ? <Iconos.Check tam={18} className="check-dibujo" /> : <Iconos.Copiar />}
          moldes={["Copiada"]}
          onClick={copiarla}
          aria-live="polite"
        >
          {copiada ? "Copiada" : `Copiar ${que}`}
        </Button>
        <a className="btn btn-enlace" href={enlaceCorreo(pago)} target="_blank" rel="noopener noreferrer" title="Abrir el correo original en Gmail">
          Ver correo
        </a>
      </div>
    </>
  );
}

/** `elegido`: lo escogio la persona. Si no, es el primero de la lista y asi lo dice. */
export function PanelPago({ pago, elegido }) {
  return (
    <aside className="card pagos-detalle" aria-labelledby="detalle-t">
      <div key={pago.numero} className="detalle">
        <Contenido pago={pago} etiqueta={elegido ? queEs(pago) : "El más reciente"} idTitulo="detalle-t" />
      </div>
    </aside>
  );
}

export function HojaPago({ pago, alCerrar }) {
  return (
    <BottomSheet abierto={Boolean(pago)} alCerrar={alCerrar} idTitulo="hoja-pago-t">
      {pago && (
        <Contenido key={pago.numero} pago={pago} etiqueta={queEs(pago)} idTitulo="hoja-pago-t">
          <BotonIcono etiqueta="Cerrar" className="btn-icono-suave" onClick={alCerrar}>
            <Iconos.Cerrar tam={18} />
          </BotonIcono>
        </Contenido>
      )}
    </BottomSheet>
  );
}
