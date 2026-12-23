/**
 * Confeti corto al cumplir la meta del dia. Una sola vez por dia en cada
 * equipo, y solo cuando la tarjeta del total esta a la vista: si se cumplio
 * mientras se miraba otra cosa, celebra al llegar a ella. Es decorativo: el
 * texto "Meta cumplida" ya esta en la tarjeta.
 */

import { useEffect, useRef, useState } from "react";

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

/** true si a este dia todavia no se le habia celebrado (y lo deja anotado). */
function estrenar(fecha) {
  try {
    if (localStorage.getItem("meta-celebrada") === fecha) return false;
    localStorage.setItem("meta-celebrada", fecha);
    return true;
  } catch {
    return false; // sin donde anotarlo se repetiria cada vez: mejor nada
  }
}

export function Celebracion({ cumplida, fecha }) {
  const ref = useRef(null);
  const [activa, setActiva] = useState(false);

  useEffect(() => {
    if (!cumplida || sinMovimiento()) return undefined;
    // Con la app escondida el navegador no avisa: espera a que se vea.
    const observador = new IntersectionObserver(([tarjeta]) => {
      if (!tarjeta.isIntersecting) return;
      observador.disconnect();
      if (estrenar(fecha)) setActiva(true);
    }, { threshold: 0.6 });
    observador.observe(ref.current);
    return () => observador.disconnect();
  }, [cumplida, fecha]);

  useEffect(() => {
    if (!activa) return undefined;
    const reloj = setTimeout(() => setActiva(false), DURA_MS);
    return () => clearTimeout(reloj);
  }, [activa]);

  return (
    <div ref={ref} className="confeti" aria-hidden="true">
      {activa && PAPELES.map((estilo, i) => <span key={i} style={estilo} />)}
    </div>
  );
}
