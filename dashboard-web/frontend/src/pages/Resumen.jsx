/**
 * Resumen: primero la respuesta que mas se repite (¿ya llegó el pago?), despues
 * cuanto va del dia, lo que quedo pendiente y como va la semana.
 *
 * El orden es el del telefono. En pantallas grandes se reparte en dos o tres
 * columnas sin cambiar de lugar en el codigo: lo acomoda la rejilla `.resumen`.
 */

import { useQueryClient } from "@tanstack/react-query";

import { useApp } from "../App.jsx";
import { LineaEstado } from "../components/EstadoPagos.jsx";
import GraficaVentas from "../components/GraficaVentas.jsx";
import { BotonTema } from "../components/Navegacion.jsx";
import { BarraApilada, ListaReparto, topConOtros } from "../components/Reparto.jsx";
import { PagosDeHoy } from "../components/resumen/PagosDeHoy.jsx";
import { Pendientes } from "../components/resumen/Pendientes.jsx";
import { Kpis, Recaudado } from "../components/resumen/Recaudado.jsx";
import { Aviso, Button, Card, CabeceraCard, CargandoCard } from "../components/ui/index.jsx";
import { Iconos } from "../components/ui/Iconos.jsx";
import { mensajeDeError } from "../lib/api.js";
import { agruparBancos } from "../lib/bancos.js";
import { useCierresRecientes } from "../lib/consultas.js";
import { HORA_RECORDATORIO_CIERRE, sumarDias } from "../lib/fechas.js";
import { fechaLarga, saludo } from "../lib/format.js";

function PorBanco({ datos }) {
  const grupos = topConOtros(agruparBancos(datos.porBanco));
  if (!grupos.length) return null;
  return (
    <Card className="reparto" aria-labelledby="banco-t">
      <CabeceraCard id="banco-t" titulo="Por banco" subtitulo={`Hoy lidera ${grupos[0].label}.`} />
      <BarraApilada partes={grupos} total={datos.total} />
      <ListaReparto partes={grupos} total={datos.total} />
    </Card>
  );
}

export default function Resumen() {
  const { tamano, tema, ahora, resumen, config, estado } = useApp();
  const cliente = useQueryClient();
  const movil = tamano === "movil";
  const datos = resumen.data;
  const hoy = ahora.fecha;
  const avisos = config.data?.avisos;
  const ayer = useCierresRecientes(hoy).data?.filas.find((f) => f.fecha === sumarDias(hoy, -1));
  const avisarSinPagos = avisos?.sinPagos2h && estado.tipo === "sin-pagos";
  const fallo = !datos && resumen.isError;
  // En el telefono el titulo de la pantalla ya esta en la barra de arriba.
  const Titulo = movil ? "p" : "h1";

  return (
    <>
      <header className="resumen-encabezado">
        <div className="saludo">
          <Titulo className="saludo-titulo">{saludo(ahora.h)}, Gloria</Titulo>
          <div className="saludo-linea">
            <span>{fechaLarga(hoy)}</span>
            {!avisarSinPagos && <LineaEstado estado={estado} />}
          </div>
        </div>
        <span className="solo-grande"><BotonTema tema={tema.efectivo} alternar={tema.alternar} /></span>
      </header>

      {fallo && (
        <Aviso
          tono="error"
          role="alert"
          titulo={mensajeDeError(resumen.error)}
          accion={(
            <Button variante="secundario" onClick={() => cliente.refetchQueries({ type: "active" })} ocupado={resumen.isFetching}>
              Intentar de nuevo
            </Button>
          )}
        />
      )}

      {avisarSinPagos && (
        <Aviso
          tono="warn"
          role="alert"
          icono={<Iconos.Alerta />}
          titulo={`${estado.titulo}.`}
          accion={<a className="btn btn-secundario" href="#/configuracion/captura">Qué hacer</a>}
        >
          Mientras tanto, confirma cada pago en la app del banco.
        </Aviso>
      )}

      {avisos?.recordarCierre && datos && !datos.cierreGuardado && ahora.h >= HORA_RECORDATORIO_CIERRE && (
        <Aviso
          tono="info"
          className="aviso-bajo"
          titulo="Aún no cierras la caja de hoy."
          accion={<a className="btn btn-secundario" href="#/reportes/cierre">Cerrar caja</a>}
        />
      )}

      <div className="resumen">
        <PagosDeHoy datos={datos} hoy={hoy} movil={movil} />
        <div className="resumen-dia">
          {datos ? (
            <>
              <Recaudado datos={datos} hoy={hoy} ayer={ayer} />
              {datos.pagos > 0 && <Kpis datos={datos} />}
            </>
          ) : (
            !fallo && (
              <>
                <CargandoCard hero className="recaudado-carga" etiqueta="Cargando el total de hoy" />
                <CargandoCard forma="dato" className="kpis-card kpis-carga" etiqueta="Cargando las cifras de hoy" />
              </>
            )
          )}
          <Pendientes ayer={ayer} />
        </div>
        <div className="resumen-abajo">
          {!fallo && <GraficaVentas />}
          {datos && <PorBanco datos={datos} />}
        </div>
      </div>
    </>
  );
}
