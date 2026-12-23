/**
 * Confeti corto al cumplir la meta del dia. Una sola vez por dia en cada
 * equipo, y solo con el Resumen a la vista. Es decorativo: el texto "Meta
 * cumplida" ya esta en la tarjeta.
 */

import { useEffect, useState } from "react";

import { sinMovimiento } from "../hooks/useMovimiento.js";

const COLORES = ["var(--hero-accent)", "var(--m-tarjeta)", "var(--b-breb)", "var(--m-efectivo)", "#FFFFFF"];
const DURA_MS = 3200;

/** Reparto fijo que se ve al azar: no hace falta Math.random en cada render. */
const PAPELES = Array.from({ length: 36 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  background: COLORES[i % COLORES.length],
  animationDelay: `${(i * 53) % 700}ms`,
  animationDuration: `${1500 + ((i * 97) % 900)}ms`,
  "--giro": `${(i % 2 ? 1 : -1) * (240 + ((i * 71) % 360))}deg`,
  "--lado": `${((i * 29) % 60) - 30}px`,
}));

export function Celebracion({ cumplida, fecha }) {
  const [activa, setActiva] = useState(false);

  useEffect(() => {
    if (!cumplida || sinMovimiento()) return undefined;
    const celebrar = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", celebrar);
      try {
        if (localStorage.getItem("meta-celebrada") === fecha) return;
        localStorage.setItem("meta-celebrada", fecha);
      } catch {
        return; // sin donde anotarlo se repetiria cada vez: mejor nada
      }
      setActiva(true);
    };
    document.addEventListener("visibilitychange", celebrar);
    celebrar();
    return () => document.removeEventListener("visibilitychange", celebrar);
  }, [cumplida, fecha]);

  useEffect(() => {
    if (!activa) return undefined;
    const reloj = setTimeout(() => setActiva(false), DURA_MS);
    return () => clearTimeout(reloj);
  }, [activa]);

  if (!activa) return null;
  return (
    <div className="confeti" aria-hidden="true">
      {PAPELES.map((estilo, i) => <span key={i} style={estilo} />)}
    </div>
  );
}
