/**
 * Avisos flotantes: "Nuevo pago · $ 12.000" y "Se descargó cierre_2026-10-21.pdf".
 *
 * Abajo a la derecha en escritorio y encima de la barra de navegacion en el
 * celular. role="status" hace que el lector de pantalla los lea sin quitarle
 * el foco a lo que Gloria esta haciendo. Se cierran solos, con la X o
 * deslizandolos hacia un lado.
 */

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

import { Iconos } from "./Iconos.jsx";

const Contexto = createContext({ mostrar: () => {} });

export function useToast() {
  return useContext(Contexto);
}

/** Lo que dura la animacion de salida; igual que `toast-sale` en estilos.css. */
const SALIDA_MS = 200;
/** Cuanto hay que arrastrarlo para que se cierre al soltar. */
const DESLIZAR_PX = 72;

function Toast({ aviso, cerrar }) {
  const inicio = useRef(null);
  const [corrido, setCorrido] = useState(0);
  const [arrastrando, setArrastrando] = useState(false);

  const alBajar = (e) => {
    if (e.target.closest("button") || (e.pointerType === "mouse" && e.button !== 0)) return;
    inicio.current = e.clientX;
    setArrastrando(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const alMover = (e) => {
    if (inicio.current !== null) setCorrido(e.clientX - inicio.current);
  };
  const alSoltar = (e) => {
    if (inicio.current === null) return;
    const total = e.type === "pointercancel" ? 0 : e.clientX - inicio.current;
    inicio.current = null;
    setArrastrando(false);
    if (Math.abs(total) >= DESLIZAR_PX) cerrar(aviso.id);
    else setCorrido(0);
  };

  return (
    <div
      className={`toast toast-${aviso.tipo}${aviso.saliendo ? " saliendo" : ""}${arrastrando ? " arrastrando" : ""}`}
      role="status"
      // --corrido lo usa tambien la salida: el aviso sigue hacia donde iba.
      style={{ "--corrido": `${corrido}px`, "--hacia": `${Math.sign(corrido) * 120}%`, opacity: 1 - Math.min(0.6, Math.abs(corrido) / 300) }}
      onPointerDown={alBajar}
      onPointerMove={alMover}
      onPointerUp={alSoltar}
      onPointerCancel={alSoltar}
    >
      <span className="toast-icono" aria-hidden="true">
        {aviso.tipo === "pago" ? <Iconos.Mas /> : <Iconos.Check className="check-dibujo" />}
      </span>
      <span className="toast-textos">
        <span className="toast-titulo">{aviso.titulo}</span>
        {aviso.texto && <span className="toast-texto">{aviso.texto}</span>}
      </span>
      {aviso.accion && (
        <button type="button" className="toast-accion" onClick={() => { cerrar(aviso.id); aviso.accion.alTocar(); }}>
          {aviso.accion.texto}
        </button>
      )}
      <button type="button" className="toast-cerrar" aria-label="Cerrar aviso" onClick={() => cerrar(aviso.id)}>
        <Iconos.Cerrar />
      </button>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [avisos, setAvisos] = useState([]);
  const siguiente = useRef(1);

  const cerrar = useCallback((id) => {
    setAvisos((lista) => lista.map((a) => (a.id === id ? { ...a, saliendo: true } : a)));
    setTimeout(() => setAvisos((lista) => lista.filter((a) => a.id !== id)), SALIDA_MS);
  }, []);

  const mostrar = useCallback(
    ({ titulo, texto, tipo = "listo", duracion = 7000, accion }) => {
      const id = siguiente.current++;
      // Como mucho dos a la vez: una rafaga de pagos no debe tapar la pantalla.
      // Los que no caducan (duracion 0) solo se van cuando ella los cierra.
      const fijo = !duracion;
      setAvisos((lista) => [
        ...lista.filter((a) => a.fijo),
        ...lista.filter((a) => !a.fijo).slice(-1),
        { id, titulo, texto, tipo, accion, fijo },
      ]);
      if (duracion) setTimeout(() => cerrar(id), duracion);
    },
    [cerrar]
  );

  const valor = useMemo(() => ({ mostrar }), [mostrar]);

  return (
    <Contexto.Provider value={valor}>
      {children}
      <div className="toasts" aria-live="polite">
        {avisos.map((a) => <Toast key={a.id} aviso={a} cerrar={cerrar} />)}
      </div>
    </Contexto.Provider>
  );
}
