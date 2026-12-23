/**
 * El formulario y sus campos: texto, dinero, fecha y busqueda.
 *
 * Los cuatro miden lo mismo y cuentan sus errores igual: el mensaje va pegado
 * al campo que lo tiene, el borde se pone rojo y el cursor salta alla (de eso
 * se encarga useErrorDeCampo). Asi no hay que buscar que falto.
 */

import { forwardRef, useEffect, useId, useLayoutEffect, useReducer, useRef, useState } from "react";

import { unir } from "../../lib/clases.js";
import { alEscribir, alPegar } from "../../lib/dinero.js";
import { cifras } from "../../lib/format.js";
import { Iconos } from "./Iconos.jsx";

/**
 * Un <form> de verdad, para que Enter funcione: pasa al siguiente campo
 * obligatorio que siga vacio y, si no falta ninguno, guarda. En los de varias
 * lineas tambien, porque lo que se escribe es una frase corta; Mayus + Enter si
 * baja de renglon.
 */
export function Formulario({ alEnviar, className, children, ...resto }) {
  const alTeclear = (e) => {
    const campo = e.target;
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || !campo.matches("input, textarea")) return;
    const falta = campo.value.trim()
      && [...e.currentTarget.querySelectorAll("[required]")].find((c) => c !== campo && !c.value.trim());
    if (!falta && campo.tagName === "INPUT") return; // guardar ya lo hace el navegador
    e.preventDefault();
    if (falta) falta.focus();
    else e.currentTarget.requestSubmit();
  };
  return (
    <form
      className={unir("formulario", className)}
      noValidate
      onKeyDown={alTeclear}
      onSubmit={(e) => {
        e.preventDefault();
        alEnviar();
      }}
      {...resto}
    >
      {children}
    </form>
  );
}

/* ------------------------------------------------------------------ *
 * Errores
 * ------------------------------------------------------------------ */

/**
 * Un error a la vez: el primero que hay que resolver.
 *
 *   const error = useErrorDeCampo();
 *   if (!monto) return error.marcar(`${id}-m`, "Escribe el monto.");
 *   <MoneyInput id={`${id}-m`} error={error.de(`${id}-m`)} />
 *
 * marcar(null, texto) es para lo que no es de un campo (se cayo la red): sale
 * en `error.general`.
 */
export function useErrorDeCampo() {
  const [error, setError] = useState(null);
  // Cada marca es un objeto nuevo: si la persona insiste con el mismo error,
  // el cursor vuelve a saltar al campo.
  useEffect(() => {
    if (error?.campo) document.getElementById(error.campo)?.focus();
  }, [error]);
  return {
    marcar: (campo, texto) => setError({ campo, texto }),
    limpiar: () => setError(null),
    de: (campo) => (error?.campo === campo ? error.texto : null),
    general: error && !error.campo ? error.texto : null,
  };
}

/** Lo que el campo le cuenta al lector de pantalla: si esta mal y donde dice por que. */
const ayuda = (id, error, nota) => ({
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${id}-error` : nota ? `${id}-nota` : undefined,
});

export function MensajeError({ id, children }) {
  return (
    <p id={id} className="campo-error" role="alert">
      <Iconos.Alerta tam={16} />
      <span>{children}</span>
    </p>
  );
}

/** Etiqueta arriba; debajo, la nota o el error (nunca los dos). */
function Envoltura({ id, etiqueta, ocultarEtiqueta, nota, error, className, children }) {
  return (
    <div className={unir("campo", className)}>
      {etiqueta && (
        <label htmlFor={id} className={ocultarEtiqueta ? "sr-only" : "campo-etiqueta"}>{etiqueta}</label>
      )}
      {children}
      {error
        ? <MensajeError id={`${id}-error`}>{error}</MensajeError>
        : nota && <p id={`${id}-nota`} className="campo-nota">{nota}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Texto
 * ------------------------------------------------------------------ */

export const CampoTexto = forwardRef(function CampoTexto(
  { id, etiqueta, ocultarEtiqueta = false, nota, error, varias = false, valor, onCambio, className, ...resto },
  ref
) {
  const generado = useId();
  const idCampo = id || generado;
  const Control = varias ? "textarea" : "input";
  return (
    <Envoltura {...{ id: idCampo, etiqueta, ocultarEtiqueta, nota, error, className }}>
      <Control
        ref={ref}
        id={idCampo}
        type={varias ? undefined : "text"}
        className={unir("campo-texto", varias && "campo-area")}
        autoComplete="off"
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        {...ayuda(idCampo, error, nota)}
        {...resto}
      />
    </Envoltura>
  );
});

/* ------------------------------------------------------------------ *
 * Dinero
 * ------------------------------------------------------------------ */

/**
 * Muestra "$ 610.000" mientras se escribe y entrega solo el numero.
 * inputmode="numeric" abre el teclado de numeros en el celular.
 *
 * Cada tecla vuelve a poner los puntos, y al cambiar el texto el navegador
 * manda el cursor al final. Por eso se guarda donde debe quedar y se pone ahi
 * antes de pintar: corregir una cifra de la mitad no toca las demas.
 */
export function MoneyInput({
  id, valor, onCambio, etiqueta, ocultarEtiqueta = false, nota, error, placeholder = "0", grande = false, className, ...resto
}) {
  const generado = useId();
  const idCampo = id || generado;
  const texto = valor === null || valor === undefined || valor === "" ? "" : cifras(valor);
  const campo = useRef(null);
  const cursor = useRef(null);
  // Una letra no cambia el numero, pero si mueve el cursor: hay que repintar igual.
  const [, repintar] = useReducer((n) => n + 1, 0);

  useLayoutEffect(() => {
    if (cursor.current === null) return;
    if (document.activeElement === campo.current) campo.current.setSelectionRange(cursor.current, cursor.current);
    cursor.current = null;
  });

  const aplicar = (r) => {
    cursor.current = r.cursor;
    repintar();
    if (r.valor !== (valor ?? null)) onCambio(r.valor);
  };

  return (
    <Envoltura {...{ id: idCampo, etiqueta, ocultarEtiqueta, nota, error }} className={unir("money-campo", className)}>
      <div className={unir("money", grande && "money-grande")} onClick={() => campo.current.focus()}>
        <span className="money-signo" aria-hidden="true">$</span>
        <input
          ref={campo}
          id={idCampo}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={placeholder}
          value={texto}
          onChange={(e) =>
            aplicar(alEscribir({
              antes: texto,
              crudo: e.target.value,
              cursor: e.target.selectionStart ?? e.target.value.length,
              tipo: e.nativeEvent.inputType,
            }))}
          onPaste={(e) => {
            e.preventDefault();
            const r = alPegar({
              antes: texto,
              pegado: e.clipboardData.getData("text"),
              desde: e.target.selectionStart,
              hasta: e.target.selectionEnd,
            });
            if (r) aplicar(r);
          }}
          {...ayuda(idCampo, error, nota)}
          {...resto}
        />
      </div>
    </Envoltura>
  );
}

/* ------------------------------------------------------------------ *
 * Fecha y busqueda
 * ------------------------------------------------------------------ */

/** Un dia que ya paso o el de hoy: la app no anota nada en el futuro. */
export function CampoFecha({ id, etiqueta = "Fecha", valor, onCambio, hoy, ...resto }) {
  return (
    <Envoltura id={id} etiqueta={etiqueta}>
      <input
        id={id}
        type="date"
        className="campo-fecha campo-fecha-ancho"
        value={valor}
        max={hoy}
        onChange={(e) => e.target.value && onCambio(e.target.value)}
        {...resto}
      />
    </Envoltura>
  );
}

/** Dos fechas para escoger un periodo. `alCambiar` recibe solo la que cambio. */
export function RangoFechas({ desde, hasta, min, max, alCambiar, nota }) {
  const alEscoger = (cual) => (e) => e.target.value && alCambiar({ [cual]: e.target.value });
  return (
    <div className="fechas">
      <label>Desde<input type="date" className="campo-fecha" value={desde} min={min} max={max} onChange={alEscoger("desde")} /></label>
      <label>Hasta<input type="date" className="campo-fecha" value={hasta} min={min} max={max} onChange={alEscoger("hasta")} /></label>
      {nota && <span className="fechas-nota" role="status">{nota}</span>}
    </div>
  );
}

export function CampoBusqueda({ id, valor, onCambio, etiqueta, placeholder, grande = false }) {
  const campo = useRef(null);
  return (
    <div className={unir("busqueda", grande && "busqueda-grande")}>
      <label htmlFor={id} className="sr-only">{etiqueta}</label>
      <Iconos.Lupa className="busqueda-icono" />
      <input
        ref={campo}
        id={id}
        type="search"
        autoComplete="off"
        // El corrector cambia los nombres propios y las referencias.
        autoCorrect="off"
        spellCheck={false}
        aria-keyshortcuts="/"
        enterKeyHint="search"
        placeholder={placeholder}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        // Los resultados ya estan a la vista: en el telefono, "Buscar" solo
        // esconde el teclado que los tapa.
        onKeyDown={(e) => e.key === "Enter" && window.matchMedia("(pointer: coarse)").matches && e.target.blur()}
      />
      {/* La tecla que trae hasta aqui (useTeclaBuscar). Solo se ve en el computador. */}
      {!valor && <kbd className="busqueda-tecla" title="Presiona / para buscar" aria-hidden="true">/</kbd>}
      {valor && (
        <button
          type="button"
          className="busqueda-limpiar"
          aria-label="Borrar la búsqueda"
          title="Borrar la búsqueda"
          onClick={() => {
            onCambio("");
            campo.current?.focus();
          }}
        >
          <Iconos.Cerrar />
        </button>
      )}
    </div>
  );
}
