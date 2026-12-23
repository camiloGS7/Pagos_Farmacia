/**
 * Avisos flotantes. Hay cuatro, y cada uno se reconoce sin leerlo:
 *
 *   pago    entro plata                        +  verde, con el monto en grande
 *   listo   algo quedo hecho                   ✓
 *   aviso   algo que conviene hacer            reloj, ambar
 *   error   algo no se pudo                    triangulo, rojo; no se va solo
 *
 * Los tres primeros los lee el lector de pantalla cuando pueda (role=status);
 * el error interrumpe (role=alert). Se cierran solos, con la X o deslizandolos
 * hacia un lado, y esperan mientras el mouse o el dedo este encima.
 *
 * El de un pago va aparte: en el telefono baja desde arriba, no tapa los
 * botones de abajo ni le quita el puesto a un "Deshacer", y al tocarlo se abre.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { Iconos } from "./Iconos.jsx";

const Contexto = createContext({ mostrar: () => {}, quitar: () => {}, aLaVista: () => false });

export function useToast() {
  return useContext(Contexto);
}

/** Lo que dura la animacion de salida; igual que `toast-sale` en estilos.css. */
const SALIDA_MS = 200;
/** Cuanto hay que arrastrarlo para que se cierre al soltar. */
const DESLIZAR_PX = 72;
/** Menos que esto es un toque: el dedo nunca cae quieto del todo. */
const TOQUE_PX = 8;
/** Recien aparecido no responde: el dedo iba para lo que habia debajo. */
const LEER_MS = 500;

/** Cuanto se queda cada uno. 0 = hasta que la persona lo cierre. */
const DURACION = { pago: 7000, listo: 5000, aviso: 12000, error: 0 };
const ICONO = {
  pago: <Iconos.Mas />,
  listo: <Iconos.Check tam={18} className="check-dibujo" />,
  aviso: <Iconos.Reloj tam={20} />,
  error: <Iconos.Alerta tam={20} />,
};

function Toast({ aviso, cerrar }) {
  const aparecio = useRef(0);
  const inicio = useRef(null);
  const arrastro = useRef(false);
  const [corrido, setCorrido] = useState(0);
  const [arrastrando, setArrastrando] = useState(false);
  const [detenido, setDetenido] = useState(false);

  useEffect(() => { aparecio.current = performance.now(); }, []);

  useEffect(() => {
    if (!aviso.duracion || detenido || aviso.saliendo) return undefined;
    const reloj = setTimeout(() => cerrar(aviso.id), aviso.duracion);
    return () => clearTimeout(reloj);
  }, [aviso, detenido, cerrar]);

  const alBajar = (e) => {
    if (e.target.closest(".toast-accion, .toast-cerrar") || (e.pointerType === "mouse" && e.button !== 0)) return;
    inicio.current = e.clientX;
    arrastro.current = false;
  };
  const alMover = (e) => {
    if (inicio.current === null) return;
    const total = e.clientX - inicio.current;
    if (!arrastro.current) {
      if (Math.abs(total) < TOQUE_PX) return;
      arrastro.current = true;
      setArrastrando(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setCorrido(total);
  };
  const alSoltar = (e) => {
    if (inicio.current === null) return;
    const total = e.type === "pointercancel" ? 0 : e.clientX - inicio.current;
    inicio.current = null;
    setArrastrando(false);
    if (arrastro.current && Math.abs(total) >= DESLIZAR_PX) cerrar(aviso.id);
    else setCorrido(0);
  };
  const alTocar = () => {
    // Soltar despues de arrastrarlo tambien cuenta como clic, y no lo es.
    if (arrastro.current) { arrastro.current = false; return; }
    if (performance.now() - aparecio.current < LEER_MS) return;
    cerrar(aviso.id);
    aviso.alTocar();
  };

  const contenido = (
    <>
      <span className="toast-icono" aria-hidden="true">{ICONO[aviso.tipo]}</span>
      <span className="toast-textos">
        <span className="toast-titulo num">
          {aviso.tipo === "pago" && <span className="sr-only">Llegó un pago: </span>}
          {aviso.titulo}
        </span>
        {aviso.texto && <span className="toast-texto">{aviso.texto}</span>}
        {aviso.nota && <span className="toast-nota">{aviso.nota}</span>}
      </span>
    </>
  );

  return (
    <div
      className={`toast toast-${aviso.tipo}${aviso.saliendo ? " saliendo" : ""}${arrastrando ? " arrastrando" : ""}`}
      role={aviso.tipo === "error" ? "alert" : "status"}
      // --corrido lo usa tambien la salida: el aviso sigue hacia donde iba.
      style={{ "--corrido": `${corrido}px`, "--hacia": `${Math.sign(corrido) * 120}%`, opacity: 1 - Math.min(0.6, Math.abs(corrido) / 300) }}
      onPointerDown={alBajar}
      onPointerMove={alMover}
      onPointerUp={alSoltar}
      onPointerCancel={alSoltar}
      onPointerEnter={() => setDetenido(true)}
      onPointerLeave={() => setDetenido(false)}
      onFocus={() => setDetenido(true)}
      onBlur={() => setDetenido(false)}
    >
      {aviso.alTocar
        ? <button type="button" className="toast-cuerpo" onClick={alTocar}>{contenido}</button>
        : contenido}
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
  const actuales = useRef(avisos);
  actuales.current = avisos;

  const cerrar = useCallback((id) => {
    setAvisos((lista) => lista.map((a) => (a.id === id ? { ...a, saliendo: true } : a)));
    setTimeout(() => setAvisos((lista) => lista.filter((a) => a.id !== id)), SALIDA_MS);
  }, []);

  /**
   * `clave`: un aviso nuevo reemplaza al anterior con la misma clave. Los
   * errores comparten una, asi que solo se ve el ultimo.
   * `alTocar`: que pasa al tocar el aviso entero (el de un pago lo abre).
   */
  const mostrar = useCallback(({ titulo, texto, nota, tipo = "listo", duracion = DURACION[tipo], accion, alTocar, clave = tipo === "error" ? "error" : undefined }) => {
    const nuevo = { id: siguiente.current++, titulo, texto, nota, tipo, accion, alTocar, duracion, clave };
    setAvisos((lista) => {
      const quedan = clave ? lista.filter((a) => a.clave !== clave) : lista;
      // De los que se van solos, como mucho dos a la vez: una rafaga no debe
      // tapar la pantalla. No cuentan el de un pago, que va aparte, ni los
      // fijos, que esperan a que la persona los cierre.
      const pasajeros = quedan.filter((a) => a.duracion && a.tipo !== "pago");
      const sobran = tipo === "pago" ? [] : pasajeros.slice(0, -1);
      return [...quedan.filter((a) => !sobran.includes(a)), nuevo];
    });
  }, []);

  const quitar = useCallback((clave) => setAvisos((lista) => lista.filter((a) => a.clave !== clave)), []);
  const aLaVista = useCallback((clave) => actuales.current.some((a) => a.clave === clave && !a.saliendo), []);

  const valor = useMemo(() => ({ mostrar, quitar, aLaVista }), [mostrar, quitar, aLaVista]);

  return (
    <Contexto.Provider value={valor}>
      {children}
      <div className="toasts" aria-live="polite">
        {avisos.map((a) => <Toast key={a.id} aviso={a} cerrar={cerrar} />)}
      </div>
    </Contexto.Provider>
  );
}
