import { useState } from "react";

import { useToast } from "../components/ui/Toast.jsx";
import { avisoDeError, descargar } from "../lib/api.js";

/**
 * Descarga un PDF o CSV y cuenta como le fue, igual en toda la app: el nombre
 * con que quedo, o que no se pudo y un boton para reintentar.
 *
 *   const [descargando, bajar] = useDescarga();
 *   <Button ocupado={descargando} onClick={() => bajar("/api/fiados/pdf", "fiados.pdf")}>
 */
export function useDescarga() {
  const { mostrar, quitar } = useToast();
  const [descargando, setDescargando] = useState(false);

  const bajar = async (ruta, nombrePorDefecto) => {
    quitar("error");
    setDescargando(true);
    try {
      const nombre = await descargar(ruta, nombrePorDefecto, mostrar);
      if (nombre) mostrar({ titulo: `Se descargó ${nombre}`, clave: "archivo" });
    } catch (e) {
      mostrar({
        ...avisoDeError(e, "descargar"),
        accion: { texto: "Reintentar", alTocar: () => bajar(ruta, nombrePorDefecto) },
      });
    } finally {
      setDescargando(false);
    }
  };

  return [descargando, bajar];
}
