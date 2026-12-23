import { useEffect, useState } from "react";

import { ahoraBogota } from "../lib/fechas.js";

/**
 * La hora de Bogota, al dia cada 30 segundos. Sirve para el saludo, para el
 * recordatorio del cierre de las 9 p. m. y para notar el cambio de dia con la
 * pagina abierta toda la noche.
 *
 * Con el telefono bloqueado el reloj se detiene: al desbloquearlo se mira la
 * hora de una vez, para no mostrar ni un momento la de antes.
 */
export function useAhora(intervaloMs = 30000) {
  const [ahora, setAhora] = useState(() => ahoraBogota());
  useEffect(() => {
    const mirar = () => {
      if (!document.hidden) setAhora(ahoraBogota());
    };
    const reloj = setInterval(mirar, intervaloMs);
    document.addEventListener("visibilitychange", mirar);
    return () => {
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", mirar);
    };
  }, [intervaloMs]);
  return ahora;
}
