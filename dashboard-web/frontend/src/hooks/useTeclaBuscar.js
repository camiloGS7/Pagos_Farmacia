/**
 * La tecla "/" lleva al buscador de la pantalla; donde no hay, al de los pagos en el
 * Resumen, que es lo que mas se busca. En el teclado numerico esta junto a las
 * cifras: "/", el monto y ya. No hace nada mientras se escribe, ni con una ventana
 * abierta encima.
 */

import { useEffect, useRef } from "react";

import { navegar } from "../lib/ruta.js";

/** Pone el cursor en el buscador, con lo escrito seleccionado para reemplazarlo. */
function enfocarBuscador() {
  const campo = document.querySelector(".principal input[type=search]");
  campo?.focus();
  campo?.select();
  return Boolean(campo);
}

export function useTeclaBuscar(pagina) {
  const alLlegar = useRef(false);

  useEffect(() => {
    const alTeclear = (e) => {
      if (e.key !== "/" || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.target.closest?.("input, textarea, select") || document.querySelector(".capa")) return;
      e.preventDefault();
      if (enfocarBuscador()) return;
      alLlegar.current = true;
      navegar("/resumen");
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, []);

  useEffect(() => {
    if (!alLlegar.current) return;
    alLlegar.current = false;
    enfocarBuscador();
  }, [pagina]);
}
