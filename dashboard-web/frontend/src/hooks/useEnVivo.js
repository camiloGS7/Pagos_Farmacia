/**
 * Mantiene abierta la conexion con /api/en-vivo y, cuando el servidor avisa
 * que entro algo, vuelve a pedir lo que esta en pantalla.
 *
 * Es un acelerador, no un reemplazo: si la conexion falla, la app sigue con su
 * consulta de cada minuto (REFRESCO_MS) y nadie nota nada raro.
 */

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

/** Lo que cambia cuando entra un pago, una venta o un cierre de Bold. */
const CLAVES = ["resumen", "pagos", "ventas", "cierre", "captura"];

const REINTENTO_MS = 5000;
/** El servidor da señales cada 20 s. Sin ninguna en este rato, la conexion murio. */
const SIN_SENAL_MS = 50000;
/** Con la app escondida se corta al minuto, para no tener la base despierta. */
const ESCONDIDA_MS = 60000;

export function useEnVivo() {
  const cliente = useQueryClient();

  useEffect(() => {
    if (!("EventSource" in window)) return undefined;
    let fuente = null;
    let ultima = null;
    let vigia;
    let reintento;
    let apagado;

    const cerrar = () => {
      clearTimeout(vigia);
      clearTimeout(reintento);
      fuente?.close();
      fuente = null;
    };
    const reabrir = (espera) => {
      cerrar();
      reintento = setTimeout(abrir, espera);
    };
    const senal = () => {
      clearTimeout(vigia);
      vigia = setTimeout(() => reabrir(0), SIN_SENAL_MS);
    };
    function abrir() {
      cerrar();
      fuente = new EventSource("/api/en-vivo");
      senal();
      fuente.addEventListener("latido", senal);
      fuente.addEventListener("marca", ({ data }) => {
        senal();
        const cambio = ultima !== null && data !== ultima;
        ultima = data;
        if (cambio) CLAVES.forEach((clave) => cliente.invalidateQueries({ queryKey: [clave] }));
      });
      // Se reabre a mano: el navegador no reintenta si el servidor contesto
      // con un error, que es lo que pasa durante un despliegue.
      fuente.onerror = () => reabrir(REINTENTO_MS);
    }
    const alCambiarVista = () => {
      clearTimeout(apagado);
      if (document.hidden) apagado = setTimeout(cerrar, ESCONDIDA_MS);
      else if (!fuente) abrir();
    };

    if (!document.hidden) abrir();
    document.addEventListener("visibilitychange", alCambiarVista);
    window.addEventListener("online", abrir);
    return () => {
      clearTimeout(apagado);
      cerrar();
      document.removeEventListener("visibilitychange", alCambiarVista);
      window.removeEventListener("online", abrir);
    };
  }, [cliente]);
}
