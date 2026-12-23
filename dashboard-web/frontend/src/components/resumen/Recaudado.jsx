/**
 * La plata del dia: el total con su meta, y tres datos para entenderlo. Antes del
 * primer pago no se llena de ceros: muestra lo de ayer, que es lo que hay que
 * alcanzar.
 */

import { useConteo } from "../../hooks/useMovimiento.js";
import { banco } from "../../lib/bancos.js";
import { comparar, pesos, plural, porcentaje } from "../../lib/format.js";
import { Celebracion } from "../Celebracion.jsx";
import { Card, HeroCard, Punto } from "../ui/index.jsx";

/** Un medio de pago dentro del total: nombre, monto y cuantos pagos. */
function Medio({ color, nombre, total, pagos }) {
  const visto = useConteo(total);
  return (
    <div className="medio">
      <dt><Punto color={color} />{nombre}</dt>
      <dd className="medio-monto num">{pesos(visto)}</dd>
      <dd className="medio-pagos">{pagos ? plural(pagos, "pago", "pagos") : "Sin pagos"}</dd>
    </div>
  );
}

function Meta({ meta, total }) {
  if (meta <= 0) {
    return <p className="meta-nota">Aún no tienes meta diaria. <a className="meta-enlace" href="#/configuracion/meta">Poner una meta</a></p>;
  }
  const fraccion = Math.min(1, total / meta);
  const faltan = meta - total;
  return (
    <div className="meta">
      <div className="meta-arriba">
        <span>Meta del día <strong>{porcentaje(fraccion)}</strong></span>
        <span className="meta-objetivo num">{pesos(meta)}</span>
      </div>
      <div
        className="barra-progreso"
        role="progressbar"
        aria-label="Avance de la meta del día"
        aria-valuenow={Math.round(fraccion * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ "--avance": fraccion * 100 }} />
      </div>
      <div className="meta-pie">
        <span className="meta-nota">
          {faltan > 0 ? `Faltan ${pesos(faltan)}` : faltan === 0 ? "Meta cumplida." : `Meta cumplida. Vas ${pesos(-faltan)} por encima.`}
        </span>
        <a className="meta-enlace solo-grande" href="#/configuracion/meta">Cambiar meta</a>
      </div>
    </div>
  );
}

/** Antes del primer pago: lo de ayer y la meta de hoy, sin barra ni porcentajes en cero. */
function PrimerasHoras({ datos, ayer }) {
  // Lo mismo que cuenta "Recaudado hoy": lo que llega solo, sin el efectivo.
  const deAyer = ayer ? ayer.breb + ayer.tarjeta : 0;
  return (
    <HeroCard className="recaudado" aria-labelledby="recaudado-t">
      <div>
        <h2 id="recaudado-t" className="hero-etiqueta">{deAyer ? "Ayer recaudaste" : "Recaudado hoy"}</h2>
        <span className="recaudado-monto num">{pesos(deAyer)}</span>
      </div>
      {datos.meta > 0 ? (
        <div className="meta-pie">
          <p className="meta-nota">La meta de hoy es <strong className="num">{pesos(datos.meta)}</strong></p>
          <a className="meta-enlace solo-grande" href="#/configuracion/meta">Cambiar meta</a>
        </div>
      ) : <Meta meta={0} total={0} />}
    </HeroCard>
  );
}

export function Recaudado({ datos, hoy, ayer }) {
  const total = useConteo(datos.total);
  if (!datos.pagos) return <PrimerasHoras datos={datos} ayer={ayer} />;

  // Lo que entro por el datafono (Bold); el resto es Bre-B.
  const datafono = datos.porBanco.find((f) => f.banco === "Datáfono") || { total: 0, pagos: 0 };
  const cambio = comparar(datos.variacion.total, "ayer a esta hora");
  return (
    <HeroCard className="recaudado" aria-labelledby="recaudado-t">
      <Celebracion cumplida={datos.meta > 0 && datos.total >= datos.meta} fecha={hoy} />
      <div>
        <h2 id="recaudado-t" className="hero-etiqueta">Recaudado hoy</h2>
        <span className="recaudado-monto num">{pesos(total)}</span>
        <p className="recaudado-variacion">
          {cambio?.cambio && <span className={"pill-hero" + (cambio.baja ? " baja" : "")}>{cambio.cambio}</span>}
          {cambio ? cambio.frase : datos.ayerALaHora.pagos === 0 && "Ayer a esta hora todavía no había pagos."}
        </p>
      </div>
      <dl className="medios">
        <Medio color="var(--b-breb)" nombre="Bre-B" total={datos.total - datafono.total} pagos={datos.pagos - datafono.pagos} />
        <Medio color="var(--m-tarjeta)" nombre="Datáfono" total={datafono.total} pagos={datafono.pagos} />
      </dl>
      <Meta meta={datos.meta} total={datos.total} />
    </HeroCard>
  );
}

/* ------------------------------------------------------------------ */

function Cambio({ fraccion }) {
  const c = comparar(fraccion, "ayer");
  if (!c) return null;
  if (!c.cambio) return c.frase;
  return (
    <>
      <strong className={c.baja ? "baja" : "sube"}>{c.cambio}</strong>
      <span className="kpi-largo"> {c.frase}</span>
    </>
  );
}

function Kpi({ nombre, valor, children }) {
  return (
    <div className="kpi">
      <dt className="kpi-etiqueta">{nombre}</dt>
      <dd className="kpi-valor num">{valor}</dd>
      <dd className="kpi-nota">{children}</dd>
    </div>
  );
}

export function Kpis({ datos }) {
  return (
    <Card aria-label="Pagos de hoy en cifras" className="kpis-card">
      <dl className="kpis">
        <Kpi nombre="Pagos" valor={datos.pagos.toLocaleString("es-CO")}><Cambio fraccion={datos.variacion.pagos} /></Kpi>
        <Kpi nombre="Promedio" valor={pesos(datos.promedio)}><Cambio fraccion={datos.variacion.promedio} /></Kpi>
        <Kpi nombre="El más alto" valor={pesos(datos.masAlto.monto)}>{banco(datos.masAlto.banco).label}</Kpi>
      </dl>
    </Card>
  );
}
