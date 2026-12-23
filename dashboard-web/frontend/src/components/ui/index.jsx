/**
 * Componentes base del sistema de diseño. Toda la apariencia sale de los
 * tokens de estilos.css (.t-claro / .t-oscuro), asi que ninguno sabe en que
 * tema esta: el modo oscuro lo cambian las variables CSS.
 *
 * Aqui van las superficies y los avisos. Lo que se toca esta en Controles.jsx,
 * lo que se escribe en Campos.jsx y lo que se abre encima en Capas.jsx.
 */

import { unir } from "../../lib/clases.js";

export { BotonGuardar, BotonIcono, Button, Chip, Segmented, Switch } from "./Controles.jsx";
export { CampoBusqueda, CampoFecha, CampoTexto, Formulario, MensajeError, MoneyInput, RangoFechas, useErrorDeCampo } from "./Campos.jsx";
export { BottomSheet, Dialogo, Pregunta, useCerrarHoja } from "./Capas.jsx";

/* ------------------------------------------------------------------ *
 * Superficies
 * ------------------------------------------------------------------ */

export function Card({ as: Etiqueta = "section", className, children, ...resto }) {
  return (
    <Etiqueta className={unir("card", className)} {...resto}>
      {children}
    </Etiqueta>
  );
}

/** La tarjeta oscura: "Recaudado hoy", la grafica, el cuadre y las ventas totales. */
export function HeroCard({ as: Etiqueta = "section", className, children, ...resto }) {
  return (
    <Etiqueta className={unir("card", "hero", className)} {...resto}>
      {children}
    </Etiqueta>
  );
}

/** Titulo de tarjeta con subtitulo opcional y acciones a la derecha. */
export function CabeceraCard({ titulo, id, subtitulo, children, nivel = 2 }) {
  const H = `h${nivel}`;
  return (
    <div className="card-cabecera">
      <div className="card-cabecera-textos">
        <H id={id} className="card-titulo">{titulo}</H>
        {subtitulo && <p className="card-sub">{subtitulo}</p>}
      </div>
      {children}
    </div>
  );
}

export function Pill({ tono = "ok", children, className, ...resto }) {
  return (
    <span className={unir("pill", `pill-${tono}`, className)} {...resto}>
      {children}
    </span>
  );
}

/** Punto de color de un banco o medio de pago. Nunca va solo: siempre con su nombre. */
export function Punto({ color, cuadrado = false, tam }) {
  return (
    <span
      aria-hidden="true"
      className={unir("punto", cuadrado && "punto-cuadrado")}
      style={{ background: color, ...(tam ? { width: tam, height: tam } : null) }}
    />
  );
}

/* ------------------------------------------------------------------ *
 * Avisos y carga
 * ------------------------------------------------------------------ */

export function Aviso({ tono = "warn", icono, titulo, children, accion, role = "status", className }) {
  return (
    <div className={unir("aviso", `aviso-${tono}`, className)} role={role}>
      {icono}
      <span className="aviso-texto">
        {titulo && <strong>{titulo}</strong>} {children}
      </span>
      {accion}
    </div>
  );
}

export function Skeleton({ alto = 16, ancho = "100%", radio = 8, className }) {
  return <span aria-hidden="true" className={unir("skeleton", className)} style={{ height: alto, width: ancho, borderRadius: radio }} />;
}

const veces = (n, pintar) => Array.from({ length: n }, (_, i) => pintar(i));

/** Las siluetas: cada una tiene la forma y el alto de lo que va a llegar. */
const SILUETAS = {
  total: () => (
    <>
      <Skeleton alto={16} ancho={110} />
      <Skeleton alto={40} ancho={230} />
      <Skeleton alto={14} ancho={170} />
    </>
  ),
  dato: () => (
    <>
      <Skeleton alto={14} ancho="56%" />
      <Skeleton alto={24} ancho="74%" />
      <Skeleton alto={12} ancho="44%" />
    </>
  ),
  lista: (filas, avatar) => (
    <>
      <Skeleton alto={22} ancho="38%" />
      {veces(filas, (i) => (
        <span key={i} className="silueta-fila">
          {avatar && <Skeleton alto={40} ancho={40} radio={999} className="silueta-fija" />}
          <span className="silueta-textos">
            <Skeleton alto={16} ancho={`${62 - (i % 3) * 9}%`} />
            <Skeleton alto={12} ancho={`${40 - (i % 2) * 8}%`} />
          </span>
          <Skeleton alto={18} ancho={84} className="silueta-fija" />
        </span>
      ))}
    </>
  ),
  campos: (filas) => (
    <>
      <Skeleton alto={22} ancho="38%" />
      {veces(filas, (i) => (
        <span key={i} className="silueta-campo">
          <Skeleton alto={14} ancho="30%" />
          <Skeleton alto={46} radio={12} />
        </span>
      ))}
    </>
  ),
};

/**
 * Una tarjeta mientras llegan sus datos. `forma` es la silueta de lo que viene
 * ("total", "dato", "lista", "campos"), para que la pantalla no brinque.
 */
export function CargandoCard({ forma = "total", filas = 4, avatar = false, alto, hero = false, etiqueta = "Cargando", className, style }) {
  return (
    <div
      className={unir("card", hero && "hero", "cargando-card", `cargando-${forma}`, className)}
      style={{ minHeight: alto, ...style }}
      aria-busy="true"
    >
      <span className="sr-only">{etiqueta}…</span>
      {SILUETAS[forma](filas, avatar)}
    </div>
  );
}
