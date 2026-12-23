/**
 * ¿Hay internet? El navegador solo sabe si hay wifi, no si el wifi tiene
 * internet; por eso tambien cuenta si la ultima peticion a la API llego.
 */

import { useSyncExternalStore } from "react";

let ultimaLlego = true;
const oyentes = new Set();
const avisar = () => oyentes.forEach((f) => f());

export function anotarConexion(llego) {
  if (llego === ultimaLlego) return;
  ultimaLlego = llego;
  avisar();
}

function suscribir(f) {
  oyentes.add(f);
  window.addEventListener("online", f);
  window.addEventListener("offline", f);
  return () => {
    oyentes.delete(f);
    window.removeEventListener("online", f);
    window.removeEventListener("offline", f);
  };
}

export const useConexion = () => useSyncExternalStore(suscribir, () => navigator.onLine && ultimaLlego);
