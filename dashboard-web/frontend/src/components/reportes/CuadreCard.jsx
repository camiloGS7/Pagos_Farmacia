/**
 * "Cuadre del dia": la tarjeta oscura con Bre-B, datafono y efectivo, las
 * ventas, los egresos y el neto. En el computador lleva tambien los botones de
 * guardar, editar y descargar; en el celular van en la barra fija de abajo.
 *
 * Un dia cerrado lleva su sello, como el del cuaderno de caja. Al guardar cae
 * sobre la tarjeta: es lo que dice, sin leer nada, que ya quedo.
 */

import { forwardRef } from "react";

import { unir } from "../../lib/clases.js";
import { pesos } from "../../lib/format.js";
import { Button, HeroCard, MensajeError, Punto } from "../ui/index.jsx";
import { Iconos } from "../ui/Iconos.jsx";

export const Cuadre = forwardRef(function Cuadre({ c, calc, breb, tarjeta, contado, children }, ref) {
  return (
    <HeroCard as="aside" className={unir("cuadre", c.recien && "cuadre-recien")} aria-labelledby="cuadre-t">
      <div className="cuadre-arriba" ref={ref}>
        <h3 id="cuadre-t" className="hero-etiqueta">Cuadre del día</h3>
        {c.modo === "guardado" && <span className="sello"><Iconos.Check tam={16} />Cerrado</span>}
      </div>
      <dl className="cuadre-medios">
        <div><Punto color="var(--b-breb)" /><dt>Bre-B (QR)</dt><dd className="num">{pesos(breb)}</dd></div>
        <div><Punto color="var(--m-tarjeta)" /><dt>Datáfono</dt><dd className="num">{pesos(tarjeta)}</dd></div>
        <div><Punto color="var(--m-efectivo)" /><dt>Efectivo</dt><dd className="num">{pesos(calc.ventaEfectivo)}</dd></div>
      </dl>
      <div className="cuadre-linea" />
      <div className="cuadre-fila"><span>Ventas del día</span><strong className="cuadre-ventas num">{pesos(calc.ventas)}</strong></div>
      <div className="cuadre-fila"><span>Egresos</span><strong className="cuadre-egresos num">{pesos(-calc.egresosTotal)}</strong></div>
      <div className="cuadre-linea" />
      <div className="cuadre-neto">
        <span className="cuadre-neto-etiqueta">Neto del día</span>
        <span className="cuadre-neto-valor num">{pesos(calc.neto)}</span>
        <span className="cuadre-caja num">En caja al cerrar: {pesos(contado)}</span>
      </div>
      {c.modo === "guardado" && <p className="cuadre-guardado">{c.textoGuardado}</p>}
      {children}
    </HeroCard>
  );
});

const textoGuardar = (c, corto) =>
  c.guardando ? "Guardando…" : c.modo === "editando" ? "Guardar cambios" : corto ? "Guardar cierre" : "Guardar cierre del día";

/** Los botones del cuadre en el computador, segun el modo. */
export function AccionesCuadre({ c }) {
  if (c.modo === "guardado") {
    return (
      <div className="cuadre-botones">
        <Button variante="hero-borde" icono={<Iconos.Editar />} onClick={c.editar}>Editar</Button>
        <Button variante="hero-borde" icono={<Iconos.Descargar tam={16} />} onClick={c.pdf} ocupado={c.descargando}>Descargar PDF</Button>
      </div>
    );
  }
  return (
    <div className="cuadre-acciones">
      {c.error && <MensajeError>{c.error}</MensajeError>}
      {c.puedeGuardar && <Button variante="hero" onClick={c.guardar} ocupado={c.guardando}>{textoGuardar(c)}</Button>}
      {c.modo === "editando" && <Button variante="hero-borde" onClick={c.cancelarEdicion}>Cancelar</Button>}
      <span className="cuadre-nota">
        {c.modo === "editando" ? "El cambio queda en el historial del cierre." : "Podrás editarlo después si olvidas algo."}
      </span>
    </div>
  );
}

/**
 * La barra fija de abajo en el celular. Siempre de una sola fila: cada pixel
 * que ocupa se lo quita a lo que se esta llenando. Queda fuera de <main>: por
 * eso es una seccion con nombre, para que el lector de pantalla la encuentre.
 */
export function BarraAccionCierre({ c, neto }) {
  if (c.modo === "guardado") {
    return (
      <section className="barra-accion barra-accion-botones" aria-label="Cierre guardado">
        <Button variante="secundario" onClick={c.editar}>Editar</Button>
        <Button variante="secundario" onClick={c.pdf} ocupado={c.descargando}>Descargar PDF</Button>
      </section>
    );
  }
  return (
    <section className="barra-accion" aria-label="Guardar el cierre">
      {c.error && <MensajeError>{c.error}</MensajeError>}
      <div className="barra-accion-fila">
        <div className="barra-accion-neto">
          <span>Neto del día</span>
          <strong className="num">{pesos(neto)}</strong>
        </div>
        {c.puedeGuardar
          ? <Button onClick={c.guardar} ocupado={c.guardando}>{textoGuardar(c, true)}</Button>
          : <Button variante="secundario" onClick={c.cancelarEdicion}>Cancelar edición</Button>}
      </div>
    </section>
  );
}
