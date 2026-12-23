/**
 * Lo que se anima desde JavaScript. Todo lo demas vive en estilos.css.
 * Quien pidio "reducir movimiento" en su equipo no ve ninguna de las dos.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";

export const sinMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Devuelve `valor`, pero cuando sube llega contando en vez de saltar. Al
 * cargar, al bajar (dia nuevo) y con la app en segundo plano cambia de una:
 * nunca debe quedarse en pantalla una cifra a medio contar.
 */
export function useConteo(valor, duracion = 800) {
  const [visto, setVisto] = useState(valor);
  const actual = useRef(valor);

  useEffect(() => {
    const desde = actual.current;
    const poner = (v) => { actual.current = v; setVisto(v); };
    if (valor <= desde || document.hidden || sinMovimiento()) {
      poner(valor);
      return undefined;
    }
    const inicio = performance.now();
    let cuadro;
    const paso = (ahora) => {
      const avance = Math.min(1, Math.max(0, (ahora - inicio) / duracion));
      poner(avance === 1 ? valor : Math.round(desde + (valor - desde) * (1 - (1 - avance) ** 3)));
      if (avance < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [valor, duracion]);

  return visto;
}

/**
 * Donde esta `nodo` dentro de `caja`. Se suma padre por padre: mientras se toca,
 * un boton encogido (transform) pasa a ser la referencia de lo que lleva adentro.
 */
function lugarEn(caja, nodo) {
  let [x, y] = [0, 0];
  for (let n = nodo; n && n !== caja; n = n.offsetParent) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  return `translate(${x}px, ${y}px)`;
}

/**
 * El fondo que se desliza hasta la opcion activa (pestañas y menus). Mide el
 * elemento `selector` dentro de `ref` y devuelve el estilo del indicador, o
 * null si no hay opcion activa. Vuelve a medir si algo cambia de tamaño.
 */
export function useIndicador(ref, selector, activo) {
  const [estilo, setEstilo] = useState(null);

  useLayoutEffect(() => {
    const caja = ref.current;
    if (!caja) return undefined;
    const medir = () => {
      const n = caja.querySelector(selector);
      if (!n || !n.offsetWidth) { setEstilo(null); return; }
      const nuevo = { width: n.offsetWidth, height: n.offsetHeight, transform: lugarEn(caja, n) };
      setEstilo((e) => (e && e.width === nuevo.width && e.height === nuevo.height && e.transform === nuevo.transform ? e : nuevo));
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(caja);
    [...caja.children].forEach((h) => observador.observe(h));
    return () => observador.disconnect();
  }, [ref, selector, activo]);

  return estilo;
}
