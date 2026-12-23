import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { HojaPago } from "./components/DetallePago.jsx";
import { FranjaEstado } from "./components/EstadoPagos.jsx";
import { BarraInferior, BarraLateral, BarraSuperior, SECCIONES } from "./components/Navegacion.jsx";
import { useToast } from "./components/ui/Toast.jsx";
import { useAhora } from "./hooks/useAhora.js";
import { useAmplio, useBreakpoint } from "./hooks/useBreakpoint.js";
import { useEnVivo } from "./hooks/useEnVivo.js";
import { useTeclaBuscar } from "./hooks/useTeclaBuscar.js";
import { useTema } from "./hooks/useTema.js";
import { banco } from "./lib/bancos.js";
import { useConexion } from "./lib/conexion.js";
import { useConfiguracion, useResumenHoy } from "./lib/consultas.js";
import { estadoPagos } from "./lib/estadoPagos.js";
import { HORA_RECORDATORIO_CIERRE } from "./lib/fechas.js";
import { pesos } from "./lib/format.js";
import { loNuevo } from "./lib/pagos.js";
import { registrarApp } from "./lib/pwa.js";
import { navegar, useRuta } from "./lib/ruta.js";
import { sonarPago } from "./lib/sonido.js";

import Resumen from "./pages/Resumen.jsx";
import Pagos from "./pages/Pagos.jsx";
import Fiados from "./pages/Fiados.jsx";
import Faltantes from "./pages/Faltantes.jsx";
import Reportes from "./pages/Reportes.jsx";
import Configuracion from "./pages/Configuracion.jsx";

/**
 * Lo que todas las pantallas comparten: tamaño de pantalla, si cabe el detalle al
 * lado (`amplio`), tema, hora de Bogota, el estado de los pagos, `verPago` (abre el
 * detalle de uno encima de lo que haya) y los dos "huecos" del armazon movil donde
 * una pantalla puede poner botones propios (la barra de accion y los iconos).
 */
const Contexto = createContext(null);
export const useApp = () => useContext(Contexto);

const PAGINAS = { resumen: Resumen, pagos: Pagos, fiados: Fiados, faltantes: Faltantes, reportes: Reportes, configuracion: Configuracion };
const TITULOS_MOVIL = { resumen: "Farmacia Glosar", pagos: "Pagos", fiados: "Fiados", faltantes: "Faltantes", reportes: "Reportes", configuracion: "Ajustes" };

/** Lo que dice el aviso: un pago se presenta con nombre; varios, con su suma. */
function textoDeLlegada({ pagos: [p], cuantos }) {
  if (cuantos > 1) return `${cuantos} pagos nuevos`;
  return p ? `${p.pagador || "Sin nombre"}, ${banco(p.banco).label}` : "Un pago que venía demorado";
}

/**
 * Avisa cuando entra un pago nuevo: aviso flotante, sonido (si esta activado) y
 * recarga de las listas que lo muestran. Compara contra los pagos ya vistos;
 * la primera carga no avisa nada. No se puede comparar "el id mas alto": los
 * del datafono llegan con id negativo (vista v_pagos).
 *
 * Si llega otro mientras el aviso sigue a la vista, se suman en el mismo: asi
 * ninguno se pierde en una racha. Tocarlo abre el pago, o la lista si son varios.
 *
 * Devuelve los ids recien llegados, para resaltarlos en las listas.
 */
const NINGUNO = new Set();
const AVISO_PAGO = "pago";

function useAvisoPagoNuevo(resumen, sonido, verPago) {
  const anterior = useRef(null);
  const vistos = useRef(new Set());
  const enElAviso = useRef(null);
  const [recienLlegados, setRecienLlegados] = useState(NINGUNO);
  const { mostrar, aLaVista } = useToast();
  const cliente = useQueryClient();

  // El resaltado dura lo mismo que su animacion (fila-nueva en estilos.css).
  useEffect(() => {
    if (!recienLlegados.size) return undefined;
    const reloj = setTimeout(() => setRecienLlegados(NINGUNO), 4000);
    return () => clearTimeout(reloj);
  }, [recienLlegados]);

  useEffect(() => {
    if (!resumen) return;
    const antes = anterior.current;
    anterior.current = resumen;
    const llegaron = antes && loNuevo(vistos.current, antes, resumen);
    resumen.ultimos.forEach((p) => vistos.current.add(p.id));
    if (!llegaron) return;
    setRecienLlegados((ids) => new Set([...ids, ...llegaron.pagos.map((p) => p.id)]));

    const previo = aLaVista(AVISO_PAGO) && enElAviso.current;
    const llegada = previo
      ? { pagos: [...llegaron.pagos, ...previo.pagos], cuantos: previo.cuantos + llegaron.cuantos, total: previo.total + llegaron.total }
      : llegaron;
    enElAviso.current = llegada;
    const { cuantos, total, pagos: [pago] } = llegada;
    const cumplioLaMeta = resumen.meta > 0 && resumen.total >= resumen.meta && resumen.total - llegaron.total < resumen.meta;
    mostrar({
      tipo: "pago",
      clave: AVISO_PAGO,
      titulo: pesos(total),
      texto: textoDeLlegada(llegada),
      nota: cumplioLaMeta ? "Con esto cumples la meta del día" : undefined,
      alTocar: () => (cuantos === 1 && pago ? verPago(pago) : navegar("/pagos?periodo=hoy")),
    });
    if (sonido) sonarPago();
    cliente.invalidateQueries({ queryKey: ["pagos"] });
    cliente.invalidateQueries({ queryKey: ["ventas"] });
    cliente.invalidateQueries({ queryKey: ["cierre"] });
    cliente.invalidateQueries({ queryKey: ["captura"] });
  }, [resumen, sonido, mostrar, aLaVista, verPago, cliente]);

  return recienLlegados;
}

/**
 * A las 9 p. m., si no hay cierre del dia, un recordatorio y uno solo: en Resumen
 * es la franja de arriba; en las demas secciones, este aviso. En el cierre
 * mismo no hace falta ninguno.
 */
function useRecordatorioCierre(ahora, resumen, activo, ruta) {
  const { mostrar } = useToast();
  const sobra = ruta.pagina === "resumen" || (ruta.pagina === "reportes" && ruta.partes[0] !== "ventas");
  useEffect(() => {
    if (!activo || !resumen || resumen.cierreGuardado) return;
    if (ahora.h < HORA_RECORDATORIO_CIERRE) return;
    const clave = `recordatorio-cierre-${ahora.fecha}`;
    try {
      if (localStorage.getItem(clave)) return;
      localStorage.setItem(clave, "1");
    } catch {
      /* sin storage se avisa igual, una vez por carga */
    }
    if (sobra) return;
    mostrar({
      tipo: "aviso",
      titulo: "Aún no cierras la caja de hoy",
      accion: { texto: "Cerrar caja", alTocar: () => navegar("/reportes/cierre") },
    });
  }, [ahora, resumen, activo, sobra, mostrar]);
}

/**
 * Mientras falla el internet o el sistema, vuelve a pedir lo que esta en
 * pantalla cada 10 s y apenas el equipo recupera la señal. refetchOnReconnect
 * no basta: si la app se abrio ya sin internet, TanStack Query no se entera de
 * que volvio.
 */
const REINTENTO_MS = 10000;
function useRecuperarConexion(falla) {
  const cliente = useQueryClient();
  useEffect(() => {
    if (!falla) return undefined;
    const reintentar = () => cliente.invalidateQueries({ refetchType: "active" });
    const reloj = setInterval(reintentar, REINTENTO_MS);
    window.addEventListener("online", reintentar);
    return () => {
      clearInterval(reloj);
      window.removeEventListener("online", reintentar);
    };
  }, [falla, cliente]);
}

/** Si se desplego una version nueva con la app abierta, ofrece recargar. */
function useVersionNueva() {
  const { mostrar } = useToast();
  useEffect(
    () =>
      registrarApp(() =>
        mostrar({
          tipo: "aviso",
          clave: "version",
          titulo: "Hay una versión nueva",
          texto: "Guarda antes de actualizar.",
          duracion: 0,
          accion: { texto: "Actualizar", alTocar: () => window.location.reload() },
        })
      ),
    [mostrar]
  );
}

export default function App() {
  const ruta = useRuta();
  const tamano = useBreakpoint();
  const amplio = useAmplio();
  const tema = useTema();
  const ahora = useAhora();
  const resumen = useResumenHoy();
  const config = useConfiguracion();
  const avisos = config.data?.avisos;

  const [slotAccion, setSlotAccion] = useState(null);
  const [slotSuperior, setSlotSuperior] = useState(null);
  const principal = useRef(null);
  const [pagoAbierto, verPago] = useState(null);

  const conectada = useConexion();
  const estado = estadoPagos({
    conectada,
    // Una peticion que no llego (estado 0) es de la red, que ya la cuenta `conectada`.
    error: resumen.isError && resumen.error.estado !== 0 ? resumen.error : null,
    datos: resumen.data,
    actualizadoEn: resumen.dataUpdatedAt,
    ahora,
    reloj: Date.now(),
  });

  const recienLlegados = useAvisoPagoNuevo(resumen.data, avisos?.sonido, verPago);
  useVersionNueva();
  useEnVivo();
  useRecuperarConexion(estado.tono === "falla");
  useRecordatorioCierre(ahora, resumen.data, avisos?.recordarCierre, ruta);
  useTeclaBuscar(ruta.pagina);

  const Pagina = PAGINAS[ruta.pagina];
  const seccion = SECCIONES.find((s) => s.pagina === ruta.pagina);

  // Al cambiar de pantalla se vuelve arriba y se actualiza el titulo de la pestaña.
  // Con useLayoutEffect va antes que los efectos de la pantalla: si ella baja hasta
  // una seccion (#/configuracion/captura), esto no la devuelve.
  useLayoutEffect(() => {
    principal.current?.scrollTo({ top: 0 });
    document.title = `${seccion.etiqueta} · Farmacia Glosar`;
  }, [ruta.pagina, seccion]);

  const valor = { ruta, tamano, amplio, tema, ahora, resumen, config, estado, recienLlegados, verPago, slotAccion, slotSuperior, principal };

  return (
    <Contexto.Provider value={valor}>
      <div className="app">
        <a href="#contenido" className="saltar" onClick={(e) => { e.preventDefault(); principal.current?.focus(); }}>
          Saltar al contenido
        </a>
        <BarraLateral pagina={ruta.pagina} estado={estado} />
        <div className="marco">
          <BarraSuperior
            titulo={TITULOS_MOVIL[ruta.pagina]}
            pagina={ruta.pagina}
            tema={tema.efectivo}
            alternarTema={tema.alternar}
            refAcciones={setSlotSuperior}
          />
          <FranjaEstado estado={estado} hayDatos={Boolean(resumen.data)} />
          <main id="contenido" className="principal" ref={principal} tabIndex={-1}>
            <div className="contenido">
              <Pagina />
            </div>
          </main>
          <div className="slot-barra-accion" ref={setSlotAccion} />
          <BarraInferior pagina={ruta.pagina} />
        </div>
      </div>
      <HojaPago pago={pagoAbierto} alCerrar={() => verPago(null)} />
    </Contexto.Provider>
  );
}
