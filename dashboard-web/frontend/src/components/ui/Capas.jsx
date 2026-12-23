/**
 * Lo que se abre encima de la pantalla: la hoja (formularios), la pregunta
 * corta y el dialogo grande (la grafica ampliada).
 *
 * La hoja sale de abajo en el celular, donde llega el pulgar, y centrada en el
 * computador, cerca de donde se hizo clic. El tamaño lo decide el CSS.
 */

import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { sinMovimiento } from "../../hooks/useMovimiento.js";
import { unir } from "../../lib/clases.js";
import { Button } from "./Controles.jsx";

/** Lo que dura la salida; igual que `--salida` en estilos.css. */
const SALIDA_MS = 200;

/**
 * Una capa que se cierra sigue pintada mientras se va, con lo ultimo que tenia
 * adentro. `vez` cambia en cada apertura: al usarlo como key, lo que se escribio
 * la vez pasada no reaparece aunque se abra de nuevo antes de terminar de irse.
 */
function useSalida(abierto, contenido) {
  const [fase, setFase] = useState(abierto ? "abierta" : "cerrada");
  const [vez, setVez] = useState(0);
  const ultimo = useRef(contenido);
  if (abierto) ultimo.current = contenido;

  // Cambiar el estado aqui, y no en un efecto, evita pintar un cuadro viejo.
  if (abierto && fase !== "abierta") {
    setFase("abierta");
    setVez(vez + 1);
  } else if (!abierto && fase === "abierta") {
    setFase("saliendo");
  }

  useEffect(() => {
    if (fase !== "saliendo") return undefined;
    const reloj = setTimeout(() => setFase("cerrada"), sinMovimiento() ? 0 : SALIDA_MS);
    return () => clearTimeout(reloj);
  }, [fase]);

  return { visible: abierto || fase !== "cerrada", saliendo: !abierto, vez, contenido: ultimo.current };
}

/**
 * El foco vuelve a quien abrio la capa, salvo que ya lo hayan puesto en otra
 * parte a proposito (el campo que hay que corregir). Si se abrio con el dedo o
 * el mouse vuelve sin anillo: ese es para quien se mueve con el teclado.
 */
function devolverFoco(capa, nodo, conAnillo) {
  const actual = document.activeElement;
  if (!nodo?.isConnected || (actual !== document.body && !capa.contains(actual))) return;
  if (!conAnillo) {
    nodo.setAttribute("data-sin-anillo", "");
    nodo.addEventListener("blur", () => nodo.removeAttribute("data-sin-anillo"), { once: true });
  }
  nodo.focus();
}

/**
 * Mantiene el foco dentro de la capa, la cierra con Escape, quieta el fondo y
 * al terminar le devuelve el foco a quien la abrio.
 */
function useCapa(ref, alCerrar, activa) {
  const cerrar = useRef(alCerrar);
  cerrar.current = alCerrar;

  useEffect(() => {
    if (!activa) return undefined;
    const nodo = ref.current;
    const previo = document.activeElement;
    const conAnillo = previo?.matches(":focus-visible");
    const desborde = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const enfocables = () =>
      [...nodo.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')];
    (nodo.querySelector("[data-autofocus]") || enfocables()[0])?.focus();

    const alTeclear = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        cerrar.current();
        return;
      }
      if (e.key !== "Tab") return;
      const lista = enfocables();
      if (!lista.length) return;
      const [a, z] = [lista[0], lista[lista.length - 1]];
      const actual = document.activeElement;
      const afuera = !nodo.contains(actual);
      if (e.shiftKey && (afuera || actual === a)) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && (afuera || actual === z)) {
        e.preventDefault();
        a.focus();
      }
    };
    // El foco se puede perder (el boton que lo tenia se deshabilito al guardar) y
    // entonces la tecla no pasa por aqui: la oye la capa de mas arriba.
    const alTeclearSinFoco = (e) => {
      const deArriba = [...document.querySelectorAll(".capa:not(.saliendo)")].at(-1);
      if (e.target === document.body && deArriba?.contains(nodo)) alTeclear(e);
    };
    nodo.addEventListener("keydown", alTeclear);
    document.addEventListener("keydown", alTeclearSinFoco);
    return () => {
      nodo.removeEventListener("keydown", alTeclear);
      document.removeEventListener("keydown", alTeclearSinFoco);
      document.body.style.overflow = desborde;
      devolverFoco(nodo, previo, conAnillo);
    };
  }, [ref, activa]);
}

/* ------------------------------------------------------------------ *
 * Hoja
 * ------------------------------------------------------------------ */

const CerrarHoja = createContext(() => {});

/** Para el boton "Cancelar" de un formulario: cierra, o pregunta si hay algo escrito. */
export const useCerrarHoja = () => useContext(CerrarHoja);

function Hoja({ saliendo, alCerrar, preguntar, escrito, titulo, idTitulo, className, children }) {
  const ref = useRef(null);
  const generado = useId();
  const tituloId = idTitulo || generado;
  const escribio = useRef(false);
  const ultimoCampo = useRef(null);
  const [descartando, setDescartando] = useState(false);

  const cerrar = () => (preguntar && (escrito ?? escribio.current) ? setDescartando(true) : alCerrar());
  useCapa(ref, cerrar, !saliendo);

  return (
    <div className={unir("capa", "capa-hoja", saliendo && "saliendo")} inert={saliendo ? "" : undefined}>
      <div className="scrim" onClick={cerrar} aria-hidden="true" />
      <div
        ref={ref}
        className={unir("hoja", className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        onInput={() => { escribio.current = true; }}
        onFocus={(e) => { if (e.target.matches("input, textarea")) ultimoCampo.current = e.target; }}
      >
        <span className="hoja-asa" aria-hidden="true" />
        {titulo && <h2 id={tituloId} className="hoja-titulo">{titulo}</h2>}
        <CerrarHoja.Provider value={cerrar}>{children}</CerrarHoja.Provider>
      </div>
      <Pregunta
        abierto={descartando && !saliendo}
        titulo="¿Descartar lo que escribiste?"
        seguro="Seguir escribiendo"
        alSeguro={() => {
          setDescartando(false);
          // Aqui mismo y no despues: el iPhone solo abre el teclado durante el toque.
          ultimoCampo.current?.focus();
        }}
        arriesgado="Descartar"
        alArriesgar={alCerrar}
        peligro
      />
    </div>
  );
}

/**
 * Los formularios van dentro: al cerrarse se desmontan y la proxima vez
 * arrancan limpios. `preguntar={false}` es para lo que no importa perder;
 * `escrito`, para cuando quien la usa sabe mejor si hay algo escrito.
 */
export function BottomSheet({ abierto, alCerrar, titulo, idTitulo, children, className, preguntar = true, escrito }) {
  const capa = useSalida(abierto, { titulo, children });
  if (!capa.visible) return null;
  return createPortal(
    <Hoja
      key={capa.vez}
      saliendo={capa.saliendo}
      {...{ alCerrar, preguntar, escrito, idTitulo, className }}
      titulo={capa.contenido.titulo}
    >
      {capa.contenido.children}
    </Hoja>,
    document.body
  );
}

/* ------------------------------------------------------------------ *
 * Pregunta
 * ------------------------------------------------------------------ */

/**
 * El segundo toque de un doble toque no puede contestar: mientras aparece no
 * oye nada, y el boton arriesgado espera a que haya habido tiempo de leer.
 */
const SORDA_MS = 350;
const LEER_MS = 500;

function VentanaPregunta({ saliendo, titulo, children, seguro, alSeguro, arriesgado, alArriesgar, alCerrar = alSeguro, peligro }) {
  const ref = useRef(null);
  const id = useId();
  const abierta = useRef(performance.now());
  const lleva = () => performance.now() - abierta.current;
  useCapa(ref, alCerrar, !saliendo);
  return (
    <div
      className={unir("capa", "capa-hoja", saliendo && "saliendo")}
      inert={saliendo ? "" : undefined}
      onClickCapture={(e) => { if (lleva() < SORDA_MS) e.stopPropagation(); }}
    >
      <div className="scrim" aria-hidden="true" />
      <div ref={ref} className="hoja hoja-pregunta" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={children ? `${id}-d` : undefined}>
        <h2 id={`${id}-t`} className="hoja-titulo">{titulo}</h2>
        {children && <div id={`${id}-d`} className="hoja-texto">{children}</div>}
        <div className="pregunta-botones">
          <Button variante={peligro ? "peligro-suave" : "secundario"} onClick={() => { if (lleva() >= LEER_MS) alArriesgar(); }}>{arriesgado}</Button>
          <Button variante="primario" onClick={alSeguro} data-autofocus>{seguro}</Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Una pregunta corta en su propia ventana. Lo seguro (no perder nada, volver a
 * revisar) es el boton principal: recibe el foco, y Escape es lo mismo que el, o
 * `alCerrar` si ese boton hace algo mas que volver. Tocar fuera no la cierra:
 * un doble clic la haria desaparecer sin que nadie la leyera.
 */
export function Pregunta({ abierto, ...resto }) {
  const capa = useSalida(abierto, resto);
  if (!capa.visible) return null;
  return createPortal(<VentanaPregunta key={capa.vez} saliendo={capa.saliendo} {...capa.contenido} />, document.body);
}

/* ------------------------------------------------------------------ *
 * Dialogo grande
 * ------------------------------------------------------------------ */

function VentanaDialogo({ saliendo, alCerrar, idTitulo, className, children }) {
  const ref = useRef(null);
  useCapa(ref, alCerrar, !saliendo);
  return (
    <div
      className={unir("capa", "capa-dialogo", saliendo && "saliendo")}
      inert={saliendo ? "" : undefined}
      onMouseDown={(e) => e.target === e.currentTarget && alCerrar()}
    >
      <div ref={ref} className={unir("dialogo", className)} role="dialog" aria-modal="true" aria-labelledby={idTitulo}>
        {children}
      </div>
    </div>
  );
}

export function Dialogo({ abierto, children, ...resto }) {
  const capa = useSalida(abierto, children);
  if (!capa.visible) return null;
  return createPortal(<VentanaDialogo key={capa.vez} saliendo={capa.saliendo} {...resto}>{capa.contenido}</VentanaDialogo>, document.body);
}
