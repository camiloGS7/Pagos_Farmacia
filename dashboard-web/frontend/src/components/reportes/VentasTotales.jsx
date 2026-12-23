/**
 * Reportes > Ventas totales: lo que vendio el negocio entero (Bre-B + datafono
 * + efectivo), los egresos y el neto, por dia o por rango.
 *
 * Los dias sin cierre cuentan Bre-B y datafono, sin efectivo; la pantalla lo
 * dice en vez de esconderlo, porque un total que parece completo y no lo es engaña.
 */

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { useApp } from "../../App.jsx";
import { useMedia } from "../../hooks/useBreakpoint.js";
import { useDescarga } from "../../hooks/useDescarga.js";
import { mensajeDeError, pedir, query } from "../../lib/api.js";
import { unir } from "../../lib/clases.js";
import { sumarDias } from "../../lib/fechas.js";
import { delPeriodo, diaConNumero, pesos, plural, porcentaje } from "../../lib/format.js";
import { BarraApilada, ListaReparto } from "../Reparto.jsx";
import {
  Aviso, BotonIcono, Button, Card, CabeceraCard, CargandoCard, HeroCard, RangoFechas, Segmented,
} from "../ui/index.jsx";
import { Iconos } from "../ui/Iconos.jsx";
import { Dias } from "./Dias.jsx";
import { porCerrar } from "./EstadoDia.jsx";

const RANGOS = [
  { valor: "hoy", etiqueta: "Hoy" },
  { valor: "7d", etiqueta: "7 días" },
  { valor: "30d", etiqueta: "30 días" },
  { valor: "fechas", etiqueta: "Fechas" },
];
// Cuantos dias hacia atras se pueden consultar (v1). El servidor tiene el
// mismo tope en VENTAS_MAX_DIAS y manda el suyo en la respuesta.
const MAX_DIAS = 60;

function ventana(rango, fechas, hoy, minimo) {
  if (rango === "hoy") return { desde: hoy, hasta: hoy };
  if (rango === "7d") return { desde: sumarDias(hoy, -6), hasta: hoy };
  if (rango === "30d") return { desde: sumarDias(hoy, -29), hasta: hoy };
  let { desde, hasta } = fechas;
  if (hasta > hoy) hasta = hoy;
  if (hasta < minimo) hasta = minimo;
  if (desde < minimo) desde = minimo;
  if (desde > hasta) desde = hasta;
  return { desde, hasta };
}

/** Lo que se vendio, lo que se pago y lo que quedo: la misma cuenta del cuadre de un dia. */
function Total({ d, hoy, conDias }) {
  const { ventas, egresos, neto } = d.totales;
  const soloHoy = d.desde === hoy;
  const nota = soloHoy
    ? d.filas[0].efectivo === null && "Falta el efectivo: entra al hacer el cierre."
    : conDias && plural(d.dias, "día", "días");
  return (
    <HeroCard className="ventas-total" aria-labelledby="ventas-t">
      <div className="ventas-total-cifra">
        <h2 id="ventas-t" className="hero-etiqueta">Ventas {delPeriodo(d.desde, d.hasta, hoy)}</h2>
        <p className="ventas-total-valor num">{pesos(ventas)}</p>
        {nota && <p className="ventas-total-nota">{nota}</p>}
      </div>
      <dl className="ventas-cuenta num">
        <div>
          <dt>Egresos{egresos > 0 && ventas > 0 && <span className="ventas-total-nota">{porcentaje(egresos / ventas)} de las ventas</span>}</dt>
          <dd>{pesos(-egresos)}</dd>
        </div>
        <div className="ventas-neto">
          <dt>Neto</dt>
          <dd>{pesos(neto)}</dd>
        </div>
      </dl>
    </HeroCard>
  );
}

function Medios({ totales: t, filas }) {
  // Sin ningun cierre, el efectivo no es cero: es que nadie lo ha contado.
  const contado = filas.some((dia) => dia.efectivo !== null);
  const medios = [
    { clave: "breb", label: "Bre-B (QR)", total: t.breb, color: "var(--b-breb)" },
    { clave: "tarjeta", label: "Datáfono", total: t.tarjeta, color: "var(--m-tarjeta)" },
    { clave: "efectivo", label: "Efectivo", total: contado ? t.efectivo : null, color: "var(--m-efectivo)" },
  ];
  return (
    <Card className="reparto" aria-labelledby="medios-t">
      <CabeceraCard id="medios-t" titulo="Por medio de pago" />
      <BarraApilada partes={medios} total={t.ventas} />
      <ListaReparto partes={medios} total={t.ventas} mostrarCantidad={false} />
    </Card>
  );
}

export default function VentasTotales() {
  const { tamano, ahora, slotSuperior } = useApp();
  const movil = tamano === "movil";
  // En un monitor las ocho columnas caben al lado del total; en lo demas, una lista.
  const enTabla = useMedia("(min-width: 1700px)");
  const hoy = ahora.fecha;
  const minimo = sumarDias(hoy, -(MAX_DIAS - 1));

  const [rango, setRango] = useState("7d");
  const [fechas, setFechas] = useState(() => ({ desde: sumarDias(hoy, -13), hasta: hoy }));
  const [descargando, bajar] = useDescarga();
  const { desde, hasta } = useMemo(() => ventana(rango, fechas, hoy, minimo), [rango, fechas, hoy, minimo]);

  const consulta = useQuery({
    queryKey: ["ventas", desde, hasta],
    queryFn: ({ signal }) => pedir(`/api/ventas/resumen${query({ desde, hasta })}`, { signal }),
    placeholderData: keepPreviousData,
  });
  const d = consulta.data;
  const vieja = consulta.isPlaceholderData && "vieja";
  const abiertos = d ? d.filas.filter(porCerrar) : [];

  const pdf = {
    onClick: () => bajar(`/api/reportes/pdf${query({ desde, hasta, tipo: "ventas" })}`, "ventas.pdf"),
    ocupado: descargando,
    disabled: !d,
  };

  return (
    <div className="ventas">
      {movil && slotSuperior && createPortal(
        <BotonIcono etiqueta="Descargar PDF" className="btn-icono-plano" {...pdf}><Iconos.Descargar tam={22} /></BotonIcono>,
        slotSuperior
      )}

      <div className="ventas-controles">
        <Segmented opciones={RANGOS} valor={rango} onCambio={setRango} etiqueta="Periodo" ancho={movil} />
        {rango === "fechas" && (
          <RangoFechas desde={desde} hasta={hasta} min={minimo} max={hoy}
            alCambiar={(parte) => setFechas((f) => ({ ...f, ...parte }))}
            nota={fechas.desde < minimo && `Se ven hasta ${MAX_DIAS} días atrás.`} />
        )}
        {!movil && <Button variante="secundario" icono={<Iconos.Descargar />} {...pdf}>Descargar PDF</Button>}
      </div>

      {d && (
        <>
          <div className={unir("ventas-lado", vieja)}>
            <div className="ventas-resumen">
              <Total d={d} hoy={hoy} conDias={rango === "fechas"} />
              {abiertos.length > 0 && (
                <Aviso tono="warn"
                  accion={<a className="btn btn-secundario" href={`#/reportes/cierre/${abiertos[0].fecha}`}>Cerrar el {diaConNumero(abiertos[0].fecha)}</a>}>
                  {plural(abiertos.length, "día sin cierre", "días sin cierre")}: a estos totales les falta el efectivo.
                </Aviso>
              )}
            </div>
            <Medios totales={d.totales} filas={d.filas} />
          </div>
          <Card className={unir("dias-card", vieja)} aria-labelledby="dia-t">
            <CabeceraCard id="dia-t" titulo="Por día" />
            <Dias filas={d.filas} enTabla={enTabla} medios />
          </Card>
        </>
      )}
      {!d && consulta.isError && (
        <Aviso tono="error" role="alert" className="ventas-error" titulo={mensajeDeError(consulta.error)}
          accion={<Button variante="secundario" onClick={() => consulta.refetch()}>Intentar de nuevo</Button>} />
      )}
      {!d && !consulta.isError && (
        <>
          <div className="ventas-lado">
            <CargandoCard hero etiqueta="Cargando las ventas" className="ventas-resumen" />
            <CargandoCard forma="lista" filas={3} />
          </div>
          <CargandoCard forma="lista" filas={7} className="dias-card" />
        </>
      )}
    </div>
  );
}
