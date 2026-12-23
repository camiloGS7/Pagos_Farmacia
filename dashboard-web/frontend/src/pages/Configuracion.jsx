/**
 * Configuracion (en el celular, "Ajustes"): meta diaria, avisos, apariencia y
 * el estado de la captura de pagos.
 *
 * Los switches y el tema se guardan apenas se tocan (no hay boton Guardar:
 * un switch ya es una decision). La meta si espera a "Guardar", porque se
 * escribe cifra por cifra y guardar cada tecla seria raro.
 */

import { useEffect, useState } from "react";

import { useApp } from "../App.jsx";
import { BotonTema } from "../components/Navegacion.jsx";
import { Aviso, BotonGuardar, Button, Card, CabeceraCard, CargandoCard, MoneyInput, Pill, Segmented, Switch } from "../components/ui/index.jsx";
import { Iconos } from "../components/ui/Iconos.jsx";
import { sinMovimiento } from "../hooks/useMovimiento.js";
import { mensajeDeError } from "../lib/api.js";
import { useCaptura, useGuardarConfiguracion } from "../lib/consultas.js";
import { minutosDesdeElUltimo } from "../lib/estadoPagos.js";
import { cuandoLlego } from "../lib/format.js";

const TEMAS = [
  { valor: "claro", etiqueta: "Claro" },
  { valor: "oscuro", etiqueta: "Oscuro" },
  { valor: "auto", etiqueta: "Automático" },
];

function Meta({ meta }) {
  // Su propia mutacion: el chulo de "Guardar" no debe salir por mover un interruptor.
  const guardar = useGuardarConfiguracion();
  const [valor, setValor] = useState(meta);
  const [guardada, setGuardada] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setValor(meta), [meta]);
  const cambio = (valor || 0) !== meta;

  const confirmar = () => {
    setError("");
    guardar.mutate(
      { metaDiaria: valor || 0 },
      {
        onSuccess: () => setGuardada(true),
        onError: (e) => setError(mensajeDeError(e, "guardar")),
      }
    );
  };

  return (
    <Card id="meta" aria-labelledby="meta-t">
      <CabeceraCard id="meta-t" titulo="Meta diaria" subtitulo="Cuánto esperas recaudar en un día." />
      <div className="config-meta-fila">
        <MoneyInput
          id="meta-in"
          etiqueta="Meta diaria en pesos"
          ocultarEtiqueta
          valor={valor}
          onCambio={(v) => { setValor(v); setGuardada(false); setError(""); }}
          onKeyDown={(e) => e.key === "Enter" && cambio && confirmar()}
          error={error}
        />
        {cambio && (
          <div className="config-meta-botones">
            <Button variante="secundario" onClick={() => { setValor(meta); setError(""); }}>Cancelar</Button>
            <BotonGuardar onClick={confirmar} mutacion={guardar}>Guardar</BotonGuardar>
          </div>
        )}
        {guardada && !cambio && (
          <span className="config-ok" role="status"><Iconos.Check className="check-dibujo" />Meta guardada</span>
        )}
      </div>
    </Card>
  );
}

/** Lo que Gloria puede hacer en cada caso. Los pagos que falten entran solos: se leen del correo. */
const AYUDANTE = "avísale a quien te ayuda con el sistema.";
const QUE_HACER = {
  "sin-pagos": [
    "Confirma cada pago en la app del banco antes de entregar.",
    `Si ya debieron llegar varios, ${AYUDANTE}`,
    "No tienes que anotarlos: los que falten entran solos cuando se vuelva a leer el correo.",
  ],
  "sin-internet": [
    "Revisa el wifi o los datos de este equipo.",
    "Mientras vuelve, confirma cada pago en la app del banco.",
  ],
  "sin-servidor": [
    "Espera un momento: la app lo intenta sola cada 10 segundos.",
    "Mientras vuelve, confirma cada pago en la app del banco.",
    `Si dura más de unos minutos, ${AYUDANTE}`,
  ],
};
const TONO_PILL = { ok: "exito", espera: "neutro", aviso: "warn", falla: "warn" };

/**
 * Como va la lectura de los correos: el mismo estado del menu y del Resumen y,
 * si algo anda mal, que hacer. El ultimo pago que se muestra es el de Bre-B: los
 * del datafono llegan por otro lado y taparian que Bre-B dejo de entrar.
 */
function Captura({ captura, estado, hoy }) {
  const ultimo = captura.data?.ultimoPago;
  const minutos = minutosDesdeElUltimo(captura.data, captura.dataUpdatedAt, Date.now());
  const pasos = QUE_HACER[estado.tipo];
  return (
    <Card id="captura" aria-labelledby="captura-t">
      <CabeceraCard id="captura-t" titulo="Captura de pagos" subtitulo="Lee los correos de Bre-B y del datáfono (Bold).">
        <Pill tono={TONO_PILL[estado.tono]}><span className="punto" />{estado.titulo}</Pill>
      </CabeceraCard>
      {pasos ? (
        <ul className="captura-pasos">
          {pasos.map((paso) => <li key={paso}>{paso}</li>)}
        </ul>
      ) : (
        <p className="captura-texto">Los pagos entran solos: no tienes que hacer nada.</p>
      )}
      {captura.data && (
        <dl className="captura-datos">
          <dt>Último pago por Bre-B</dt>
          <dd>{ultimo ? cuandoLlego(ultimo.fechaHora, hoy, minutos) : "Ninguno todavía"}</dd>
        </dl>
      )}
    </Card>
  );
}

export default function Configuracion() {
  const { ruta, tamano, tema, config, ahora, estado } = useApp();
  const movil = tamano === "movil";
  const guardar = useGuardarConfiguracion();
  const captura = useCaptura();
  const datos = config.data;

  // #/configuracion/captura y #/configuracion/meta llevan a esa seccion.
  const seccion = ruta.partes[0];
  useEffect(() => {
    if (!seccion || !datos) return;
    document.getElementById(seccion)?.scrollIntoView({ block: "start", behavior: sinMovimiento() ? "auto" : "smooth" });
  }, [seccion, datos]);

  const avisos = datos?.avisos;
  const cambiarAviso = (clave) => (valor) => guardar.mutate({ avisos: { [clave]: valor } });

  return (
    <div className="config">
      <header className="encabezado-pagina">
        <h1>Configuración</h1>
        <BotonTema tema={tema.efectivo} alternar={tema.alternar} />
      </header>

      {config.isError && !datos && (
        <Aviso tono="error" role="alert" titulo={mensajeDeError(config.error)}
          accion={<Button variante="secundario" onClick={() => config.refetch()}>Intentar de nuevo</Button>} />
      )}

      {config.isPending && (
        <>
          <CargandoCard forma="campos" filas={1} etiqueta="Cargando la configuración" />
          <CargandoCard forma="lista" filas={3} />
        </>
      )}

      {datos && <Meta meta={datos.metaDiaria} />}

      {avisos && (
        <Card className="avisos-card" aria-labelledby="avisos-t">
          <CabeceraCard id="avisos-t" titulo="Avisos" />
          <Switch
            etiqueta="Sonido con cada pago"
            descripcion={movil ? "Vibra y suena al llegar un pago." : "Suena y muestra un aviso al llegar un pago."}
            activo={avisos.sonido}
            onCambio={cambiarAviso("sonido")}
          />
          <Switch
            etiqueta="Avisar si no llegan pagos"
            descripcion="Si pasan 2 horas sin pagos en horario de atención."
            activo={avisos.sinPagos2h}
            onCambio={cambiarAviso("sinPagos2h")}
          />
          <Switch
            etiqueta="Recordar el cierre"
            descripcion="Te avisa a las 9:00 p. m. si no has cerrado el día."
            activo={avisos.recordarCierre}
            onCambio={cambiarAviso("recordarCierre")}
          />
        </Card>
      )}

      <Card className="apariencia" aria-labelledby="apariencia-t">
        <CabeceraCard
          id="apariencia-t"
          titulo="Apariencia"
          subtitulo={movil ? "Automático sigue el modo del teléfono." : "Automático sigue el modo del computador."}
        />
        <Segmented opciones={TEMAS} valor={tema.preferencia} onCambio={tema.cambiar} etiqueta="Tema" ancho={movil} />
      </Card>

      <Captura captura={captura} estado={estado} hoy={ahora.fecha} />
    </div>
  );
}
