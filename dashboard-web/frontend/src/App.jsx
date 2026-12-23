import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { BarraInferior, BarraLateral, BarraSuperior, SECCIONES, estadoCaptura } from "./components/Navegacion.jsx";
import { useToast } from "./components/ui/Toast.jsx";
import { useAhora } from "./hooks/useAhora.js";
import { useBreakpoint } from "./hooks/useBreakpoint.js";
import { useEnVivo } from "./hooks/useEnVivo.js";
import { useTema } from "./hooks/useTema.js";
import { banco } from "./lib/bancos.js";
import { useConexion } from "./lib/conexion.js";
import { useConfiguracion, useResumenHoy } from "./lib/consultas.js";
import { HORA_RECORDATORIO_CIERRE, enHorario } from "./lib/fechas.js";
import { pesos } from "./lib/format.js";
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
 * Lo que todas las pantallas comparten: tamaño de pantalla, tema, hora de
 * Bogota y los dos "huecos" del armazon movil donde una pantalla puede poner
 * botones propios (la barra de accion del cierre y el icono del PDF).
 */
const Contexto = createContext(null);
export const useApp = () => useContext(Contexto);

const PAGINAS = { resumen: Resumen, pagos: Pagos, fiados: Fiados, faltantes: Faltantes, reportes: Reportes, configuracion: Configuracion };
const TITULOS_MOVIL = { resumen: "Farmacia Glosar", pagos: "Pagos", fiados: "Fiados", faltantes: "Faltantes", reportes: "Reportes", configuracion: "Ajustes" };

/**
 * Avisa cuando entra un pago nuevo: toast, sonido (si esta activado) y
 * recarga de las listas que lo muestran. Compara contra los pagos ya vistos;
 * la primera carga no avisa nada. No se puede comparar "el id mas alto": los
 * del datafono llegan con id negativo (vista v_pagos).
 * Devuelve los ids recien llegados, para resaltarlos en las listas.
 */
const NINGUNO = new Set();

function useAvisoPagoNuevo(resumen, sonido) {
  const vistos = useRef(null);
  const [recienLlegados, setRecienLlegados] = useState(NINGUNO);
  const { mostrar } = useToast();
  const cliente = useQueryClient();

  // El resaltado dura lo mismo que su animacion (fila-nueva en estilos.css).
  useEffect(() => {
    if (!recienLlegados.size) return undefined;
    const reloj = setTimeout(() => setRecienLlegados(NINGUNO), 4000);
    return () => clearTimeout(reloj);
  }, [recienLlegados]);

  useEffect(() => {
    const ultimos = resumen?.ultimos;
    if (!ultimos) return;
    if (vistos.current === null) {
      vistos.current = new Set(ultimos.map((p) => p.id));
      return;
    }
    const nuevos = ultimos.filter((p) => !vistos.current.has(p.id));
    if (!nuevos.length) return;
    nuevos.forEach((p) => vistos.current.add(p.id));
    setRecienLlegados(new Set(nuevos.map((n) => n.id)));
    const p = nuevos[0];
    const extra = nuevos.length > 1 ? ` · y ${nuevos.length - 1} más` : "";
    mostrar({
      tipo: "pago",
      titulo: `Nuevo pago · ${pesos(p.monto)}`,
      texto: `${banco(p.banco).label} · ${p.pagador || "Sin nombre"} · ahora${extra}`,
    });
    if (sonido) sonarPago();
    cliente.invalidateQueries({ queryKey: ["pagos"] });
    cliente.invalidateQueries({ queryKey: ["ventas"] });
    cliente.invalidateQueries({ queryKey: ["cierre"] });
    cliente.invalidateQueries({ queryKey: ["captura"] });
  }, [resumen, sonido, mostrar, cliente]);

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
 * Mientras no hay internet, vuelve a pedir lo que esta en pantalla cada 10 s y
 * apenas el equipo recupera la señal. refetchOnReconnect no basta: si la app
 * se abrio ya sin internet, TanStack Query no se entera de que volvio.
 */
const REINTENTO_MS = 10000;
function useRecuperarConexion(conectada) {
  const cliente = useQueryClient();
  useEffect(() => {
    if (conectada) return undefined;
    const reintentar = () => cliente.invalidateQueries({ refetchType: "active" });
    const reloj = setInterval(reintentar, REINTENTO_MS);
    window.addEventListener("online", reintentar);
    return () => {
      clearInterval(reloj);
      window.removeEventListener("online", reintentar);
    };
  }, [conectada, cliente]);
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
  const tema = useTema();
  const ahora = useAhora();
  const resumen = useResumenHoy();
  const config = useConfiguracion();
  const avisos = config.data?.avisos;

  const [slotAccion, setSlotAccion] = useState(null);
  const [slotSuperior, setSlotSuperior] = useState(null);
  const principal = useRef(null);

  const recienLlegados = useAvisoPagoNuevo(resumen.data, avisos?.sonido);
  useVersionNueva();
  useEnVivo();
  const conectada = useConexion();
  useRecuperarConexion(conectada);
  useRecordatorioCierre(ahora, resumen.data, avisos?.recordarCierre, ruta);

  const captura = estadoCaptura(resumen.data?.ultimoPago, enHorario(ahora));
  const Pagina = PAGINAS[ruta.pagina];
  const seccion = SECCIONES.find((s) => s.pagina === ruta.pagina);

  // Al cambiar de pantalla se vuelve arriba y se actualiza el titulo de la pestaña.
  useEffect(() => {
    principal.current?.scrollTo({ top: 0 });
    document.title = `${seccion.etiqueta} · Farmacia Glosar`;
  }, [ruta.pagina, seccion]);

  const valor = { ruta, tamano, tema, ahora, resumen, config, captura, recienLlegados, slotAccion, slotSuperior, principal };

  return (
    <Contexto.Provider value={valor}>
      <div className="app">
        <a href="#contenido" className="saltar" onClick={(e) => { e.preventDefault(); principal.current?.focus(); }}>
          Saltar al contenido
        </a>
        <BarraLateral pagina={ruta.pagina} captura={captura} />
        <div className="marco">
          <BarraSuperior
            titulo={TITULOS_MOVIL[ruta.pagina]}
            pagina={ruta.pagina}
            tema={tema.efectivo}
            alternarTema={tema.alternar}
            refAcciones={setSlotSuperior}
          />
          <div role="status" className="sin-internet-caja">
            {!conectada && (
              <p className="sin-internet">
                <strong>Sin internet.</strong> Lo que ves puede no estar al día.
              </p>
            )}
          </div>
          <main id="contenido" className="principal" ref={principal} tabIndex={-1}>
            <div className="contenido">
              <Pagina />
            </div>
          </main>
          <div className="slot-barra-accion" ref={setSlotAccion} />
          <BarraInferior pagina={ruta.pagina} />
        </div>
      </div>
    </Contexto.Provider>
  );
}
