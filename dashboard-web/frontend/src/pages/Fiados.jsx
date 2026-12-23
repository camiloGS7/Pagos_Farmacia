/**
 * Fiados: a quien se le fio, cuanto debe cada persona y que ha abonado.
 *
 *   #/fiados        la lista de personas
 *   #/fiados/12     la ficha de una persona
 *
 * Cuando cabe, la ficha se abre al lado de la lista; si no, la reemplaza, con un
 * enlace para volver.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useApp } from "../App.jsx";
import FichaDeudor from "../components/fiados/FichaDeudor.jsx";
import { HojaFiado } from "../components/fiados/Formularios.jsx";
import { BotonTema } from "../components/Navegacion.jsx";
import { Aviso, BotonIcono, Button, Card, CampoBusqueda, CargandoCard, HeroCard, Segmented } from "../components/ui/index.jsx";
import { Iconos } from "../components/ui/Iconos.jsx";
import { useToast } from "../components/ui/Toast.jsx";
import { useDescarga } from "../hooks/useDescarga.js";
import { mensajeDeError } from "../lib/api.js";
import { unir } from "../lib/clases.js";
import { useFiados } from "../lib/consultas.js";
import { clave, comoVa } from "../lib/fiados.js";
import { pesos, plural } from "../lib/format.js";
import { navegar } from "../lib/ruta.js";

function Total({ totales, diasAtraso }) {
  const { personas, atrasadas } = totales;
  return (
    <HeroCard className="fiados-total" aria-labelledby="fiados-total-t">
      <div className="fiados-total-principal">
        <h2 id="fiados-total-t" className="hero-etiqueta">Te deben</h2>
        <span className="recaudado-monto num">{pesos(totales.saldo)}</span>
        <span className="fiados-total-nota">
          {personas ? `Entre ${plural(personas, "persona", "personas")}` : "Nadie te debe en este momento."}
        </span>
      </div>
      {personas > 0 && (
        <dl className="fiados-total-datos">
          <div>
            <dt>{atrasadas ? `${plural(atrasadas, "atrasada", "atrasadas")}, más de ${diasAtraso} días` : "Nadie está atrasado"}</dt>
            <dd className={unir("num", atrasadas > 0 && "fiados-atraso")}>{pesos(totales.saldoAtrasado)}</dd>
          </div>
          <div>
            <dt>{personas - atrasadas} al día con sus abonos</dt>
            <dd className="num">{pesos(totales.saldo - totales.saldoAtrasado)}</dd>
          </div>
        </dl>
      )}
    </HeroCard>
  );
}

function FilaDeudor({ d, hoy, activa }) {
  return (
    <li>
      <a className={unir("fila-tactil fila-deudor", activa && "seleccionada")} href={`#/fiados/${d.id}`} aria-current={activa ? "true" : undefined}>
        <span className="inicial" aria-hidden="true">{d.nombre.trim().charAt(0).toUpperCase()}</span>
        <span className="fila-tactil-textos">
          <span className="fila-tactil-titulo">{d.nombre}</span>
          <span className={unir("fila-tactil-sub", d.atrasado && "fila-atrasada")}>{comoVa(d, hoy)}</span>
        </span>
        {d.saldo > 0
          ? <span className="fila-tactil-monto num">{pesos(d.saldo)}</span>
          : <span className="fila-al-dia"><Iconos.Check tam={16} />Al día</span>}
      </a>
    </li>
  );
}

export default function Fiados() {
  const { ruta, tamano, amplio, tema, slotAccion, slotSuperior } = useApp();
  const movil = tamano === "movil";
  const { mostrar } = useToast();
  const consulta = useFiados();
  const datos = consulta.data;

  const idAbierto = /^\d+$/.test(ruta.partes[0] || "") ? Number(ruta.partes[0]) : null;
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState("deben");
  const [nuevo, setNuevo] = useState(false);
  const [descargando, bajar] = useDescarga();

  // Al abrirse la ficha la lista se angosta y la persona escogida cambia de sitio:
  // que siga a la vista.
  const zona = useRef(null);
  useEffect(() => {
    if (amplio && idAbierto) zona.current?.querySelector(".fila-deudor.seleccionada")?.scrollIntoView({ block: "nearest" });
  }, [amplio, idAbierto]);

  const deudores = datos?.deudores || [];
  const q = clave(texto);
  const visibles = useMemo(() => {
    // Al buscar se mira en todas las personas, deban o no: quien escribe un
    // nombre quiere encontrar a esa persona, no adivinar en que filtro esta.
    if (q) {
      const digitos = texto.replace(/\D/g, "");
      return deudores.filter((d) =>
        clave(d.nombre).includes(q) || (digitos.length >= 3 && (d.telefono || "").includes(digitos))
      );
    }
    if (filtro === "atrasados") return deudores.filter((d) => d.atrasado);
    if (filtro === "todos") return deudores;
    return deudores.filter((d) => d.saldo > 0);
  }, [deudores, q, texto, filtro]);

  const pdf = () => bajar("/api/fiados/pdf", "fiados.pdf");

  const fiadoAnotado = (ficha) => {
    setNuevo(false);
    mostrar({ titulo: "Fiado anotado", texto: `${ficha.deudor.nombre} queda debiendo ${pesos(ficha.deudor.saldo)}` });
    if (amplio) navegar(`/fiados/${ficha.deudor.id}`);
  };

  const encabezado = !movil && (
    <header className="encabezado-pagina">
      <h1>Fiados</h1>
      <div className="encabezado-acciones">
        <Button variante="secundario" icono={<Iconos.Descargar />} onClick={pdf} ocupado={descargando} disabled={!datos?.totales.personas}>
          Descargar PDF
        </Button>
        <Button variante="primario" icono={<Iconos.Mas />} onClick={() => setNuevo(true)} disabled={!datos}>Nuevo fiado</Button>
        <BotonTema tema={tema.efectivo} alternar={tema.alternar} />
      </div>
    </header>
  );

  if (!datos) {
    return (
      <>
        {encabezado}
        {consulta.isError ? (
          <Aviso tono="error" role="alert" titulo={mensajeDeError(consulta.error)}
            accion={<Button variante="secundario" onClick={() => consulta.refetch()}>Intentar de nuevo</Button>} />
        ) : (
          <div className="fiados">
            <CargandoCard hero className="fiados-carga" etiqueta="Cargando los fiados" />
            <CargandoCard forma="lista" filas={7} avatar={!movil} />
          </div>
        )}
      </>
    );
  }

  const { totales, hoy, diasAtraso } = datos;
  const filtros = [
    { valor: "deben", etiqueta: `Deben (${totales.personas})` },
    { valor: "atrasados", etiqueta: `Atrasados (${totales.atrasadas})` },
    { valor: "todos", etiqueta: "Todos" },
  ];

  const vacio = !deudores.length ? (
    <div className="vacio">
      <strong>Aún no has anotado fiados</strong>
      Cuando le fíes a alguien, anótalo con «Nuevo fiado» y aquí verás cuánto te debe.
    </div>
  ) : !visibles.length ? (
    <div className="vacio">
      {q ? (
        <><strong>No encontramos a «{texto.trim()}»</strong>Revisa el nombre, o anótale un fiado nuevo.</>
      ) : filtro === "atrasados" ? (
        <><strong>Nadie está atrasado</strong>Todos han abonado en los últimos {diasAtraso} días.</>
      ) : (
        <><strong>Nadie te debe</strong>Todas las cuentas están al día.</>
      )}
    </div>
  ) : null;

  const lista = (
    <Card className="fiados-lista" aria-label="Personas">
      {deudores.length > 0 && (
        <div className="fiados-filtros">
          <CampoBusqueda id="buscar-fiados" etiqueta="Buscar una persona" placeholder="Buscar por nombre" valor={texto} onCambio={setTexto} />
          <Segmented opciones={filtros} valor={q ? null : filtro} onCambio={(f) => { setFiltro(f); setTexto(""); }} etiqueta="Qué personas ver" ancho={movil} />
        </div>
      )}
      {vacio}
      {visibles.length > 0 && (
        <ul className="lista-filas">
          {visibles.map((d) => <FilaDeudor key={d.id} d={d} hoy={hoy} activa={d.id === idAbierto} />)}
        </ul>
      )}
    </Card>
  );

  const hojaNuevo = (
    <HojaFiado abierto={nuevo} alCerrar={() => setNuevo(false)} deudores={deudores} hoy={hoy} alGuardar={fiadoAnotado} />
  );

  // Si no caben las dos, la ficha toma el sitio de la lista.
  if (idAbierto && !amplio) {
    return (
      <>
        {encabezado}
        <FichaDeudor key={idAbierto} id={idAbierto} alCerrar={() => navegar("/fiados")} />
        {hojaNuevo}
      </>
    );
  }

  return (
    <>
      {encabezado}
      <div ref={zona} className={unir("fiados", idAbierto && "con-ficha")}>
        {deudores.length > 0 && <Total totales={totales} diasAtraso={diasAtraso} />}
        {lista}
        {idAbierto && <FichaDeudor key={idAbierto} id={idAbierto} alCerrar={() => navegar("/fiados")} />}
      </div>

      {hojaNuevo}

      {movil && slotSuperior && createPortal(
        <BotonIcono etiqueta="Descargar PDF de los fiados" className="btn-icono-plano" onClick={pdf} ocupado={descargando} disabled={!totales.personas}>
          <Iconos.Descargar tam={22} />
        </BotonIcono>,
        slotSuperior
      )}
      {movil && slotAccion && createPortal(
        <div className="barra-accion">
          <Button variante="primario" icono={<Iconos.Mas />} onClick={() => setNuevo(true)}>Nuevo fiado</Button>
        </div>,
        slotAccion
      )}
    </>
  );
}
