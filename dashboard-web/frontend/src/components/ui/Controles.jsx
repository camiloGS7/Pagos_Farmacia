/**
 * Lo que se toca: botones, filtros, pestañas e interruptores. Como responden al
 * pasar, al presionar y al foco esta en estilos.css ("Tocar"), igual para todos.
 */

import { useId, useLayoutEffect, useRef, useState } from "react";

import { useIndicador } from "../../hooks/useMovimiento.js";
import { unir } from "../../lib/clases.js";
import { Iconos } from "./Iconos.jsx";

const Giro = () => <span className="giro" aria-hidden="true" />;

/**
 * `ocupado`: esta en camino. El circulo de carga toma el sitio del icono y no
 * deja tocarlo dos veces.
 *
 * `moldes`: los otros textos que puede llegar a mostrar. No se ven, pero le
 * reservan el ancho: asi el boton no cambia de tamaño al cambiar de texto.
 */
export function Button({
  variante = "primario", icono, children, className, type = "button", ocupado = false, disabled, moldes, ...resto
}) {
  const contenido = <>{ocupado ? <Giro /> : icono}{children}</>;
  return (
    <button
      type={type}
      className={unir("btn", `btn-${variante}`, ocupado && "ocupado", className)}
      disabled={disabled || ocupado}
      aria-busy={ocupado || undefined}
      {...resto}
    >
      {moldes ? (
        <span className="btn-cara">
          <span className="btn-linea">{contenido}</span>
          {moldes.map((m) => <span key={m} className="btn-molde" data-texto={m} aria-hidden="true" />)}
        </span>
      ) : contenido}
    </button>
  );
}

/** Verdadero por un momento despues de guardar: lo que dura a la vista el chulo. */
const LISTO_MS = 1600;
function useRecienListo(listo) {
  const [reciente, setReciente] = useState(false);
  // Antes de pintar: entre "Guardando…" y el chulo no debe asomarse el texto normal.
  useLayoutEffect(() => {
    setReciente(listo);
    if (!listo) return undefined;
    const reloj = setTimeout(() => setReciente(false), LISTO_MS);
    return () => clearTimeout(reloj);
  }, [listo]);
  return reciente;
}

/**
 * El boton que guarda. Recibe la mutacion de TanStack Query y cuenta en que va:
 * el texto normal, "Guardando…" y un chulo. Mide siempre lo mismo.
 */
export function BotonGuardar({ mutacion, children, haciendo = "Guardando…", hecho = "Guardado", icono, ...resto }) {
  const { isPending: guardando } = mutacion;
  const listo = useRecienListo(mutacion.isSuccess);
  return (
    <Button
      ocupado={guardando}
      icono={listo ? <Iconos.Check tam={18} className="check-dibujo" /> : icono}
      moldes={[haciendo, hecho]}
      {...resto}
    >
      {guardando ? haciendo : listo ? hecho : children}
    </Button>
  );
}

export function BotonIcono({ etiqueta, children, className, ocupado = false, disabled, ...resto }) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={etiqueta}
      className={unir("btn-icono", ocupado && "ocupado", className)}
      disabled={disabled || ocupado}
      aria-busy={ocupado || undefined}
      {...resto}
    >
      {ocupado ? <Giro /> : children}
    </button>
  );
}

/**
 * Selector segmentado. Con `pestanas` se comporta como las pestañas de un
 * programa: una sola parada con Tab, y flechas, Inicio y Fin para moverse. Si
 * no, es un grupo de botones con aria-pressed.
 */
export function Segmented({ opciones, valor, onCambio, etiqueta, pestanas = false, ancho = false, className }) {
  const ref = useRef(null);
  const indicador = useIndicador(ref, ".seg-opcion.activo", valor);

  const alTeclear = (e) => {
    const n = opciones.length;
    const i = opciones.findIndex((o) => o.valor === valor);
    const destino = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (destino === undefined) return;
    e.preventDefault();
    onCambio(opciones[destino].valor);
    ref.current.querySelectorAll('[role="tab"]')[destino].focus();
  };

  return (
    <div
      ref={ref}
      role={pestanas ? "tablist" : "group"}
      aria-label={etiqueta}
      className={unir("seg", indicador && "con-indicador", ancho && "seg-ancho", className)}
      // Iguales, salvo la que necesite mas sitio para su texto.
      style={ancho ? { gridTemplateColumns: `repeat(${opciones.length}, minmax(min-content, 1fr))` } : undefined}
      onKeyDown={pestanas ? alTeclear : undefined}
    >
      {indicador && <span className="seg-indicador" style={indicador} aria-hidden="true" />}
      {opciones.map((o) => {
        const activo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            className={unir("seg-opcion", activo && "activo")}
            onClick={() => onCambio(o.valor)}
            {...(pestanas
              ? { role: "tab", id: o.id, "aria-selected": activo, "aria-controls": o.controla, tabIndex: activo ? 0 : -1 }
              : { "aria-pressed": activo })}
          >
            {o.etiqueta}
          </button>
        );
      })}
    </div>
  );
}

/** Chip de filtro: un banco, con su color. */
export function Chip({ activo, color, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      className={unir("chip", activo && "activo")}
      onClick={onClick}
    >
      {color && <span className="punto" style={{ background: color }} />}
      {children}
    </button>
  );
}

/** `children` va debajo de la descripcion: por ejemplo, que el cambio no se guardo. */
export function Switch({ activo, onCambio, etiqueta, descripcion, children }) {
  const id = useId();
  return (
    <div className="switch-fila">
      <div className="switch-textos">
        <span className="switch-etiqueta" id={`${id}-e`}>{etiqueta}</span>
        {descripcion && <span className="switch-desc" id={`${id}-d`}>{descripcion}</span>}
        {children}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={activo}
        aria-labelledby={`${id}-e`}
        aria-describedby={descripcion ? `${id}-d` : undefined}
        className={unir("switch", activo && "activo")}
        onClick={() => onCambio(!activo)}
      >
        <span className="switch-perilla" />
      </button>
    </div>
  );
}
