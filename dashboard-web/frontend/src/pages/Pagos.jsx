/**
 * Pagos: todos los de un periodo, con busqueda y filtro por banco.
 *
 * En el telefono es una lista y el detalle se abre encima. Con mas ancho es una
 * tabla y, cuando cabe, el detalle se queda al lado: el del pago que se toque o,
 * si no se ha tocado ninguno, el del mas reciente. En pantallas muy anchas los
 * filtros pasan a la izquierda. Donde va cada parte lo decide el CSS (.pagos).
 */

import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";

import { useApp } from "../App.jsx";
import { HojaPago, PanelPago } from "../components/DetallePago.jsx";
import { FilaPago } from "../components/FilaPago.jsx";
import { BotonTema } from "../components/Navegacion.jsx";
import { Aviso, Button, Card, CampoBusqueda, CargandoCard, Chip, MensajeError, Punto, Segmented, Skeleton } from "../components/ui/index.jsx";
import { Iconos } from "../components/ui/Iconos.jsx";
import { useDescarga } from "../hooks/useDescarga.js";
import { mensajeDeError, pedir, query } from "../lib/api.js";
import { agruparBancos, banco } from "../lib/bancos.js";
import { unir } from "../lib/clases.js";
import { sumarDias } from "../lib/fechas.js";
import { hora24, nombreDia, pesos, plural } from "../lib/format.js";
import { porDia, referenciaDe } from "../lib/pagos.js";

const POR_TANDA = 50;

/** `cuando` lo nombra dentro de una frase; `masAtras`, donde seguir buscando. */
const PERIODOS = [
  { valor: "hoy", etiqueta: "Hoy", cuando: "hoy", masAtras: ["ayer", "7d"] },
  { valor: "ayer", etiqueta: "Ayer", cuando: "ayer", masAtras: ["7d"] },
  { valor: "7d", etiqueta: "7 días", cuando: "en los últimos 7 días", masAtras: ["30d"] },
  { valor: "30d", etiqueta: "30 días", cuando: "en los últimos 30 días", masAtras: [] },
  { valor: "fechas", etiqueta: "Fechas", cuando: "en esas fechas", masAtras: ["30d"] },
];
const periodoDe = (valor) => PERIODOS.find((p) => p.valor === valor);

function useRetrasado(valor, ms = 250) {
  const [retrasado, setRetrasado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setRetrasado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return retrasado;
}

/* ------------------------------------------------------------------ *
 * La lista
 * ------------------------------------------------------------------ */

function Tabla({ dias, hoy, actual, nuevos, alTocar }) {
  return (
    <table className="tabla pagos-tabla">
      <colgroup><col className="col-hora" /><col /><col className="col-banco" /><col className="col-ref" /><col className="col-monto" /></colgroup>
      {/* Los titulos se oyen pero no se ven: cada columna se explica sola. */}
      <thead className="tabla-muda">
        <tr>
          {["Hora", "Quién pagó", "Banco"].map((t) => <th key={t} scope="col"><span className="sr-only">{t}</span></th>)}
          <th scope="col" className="celda-ref"><span className="sr-only">Referencia</span></th>
          <th scope="col"><span className="sr-only">Monto</span></th>
        </tr>
      </thead>
      {dias.map(({ dia, pagos }) => (
        <tbody key={dia}>
          {dias.length > 1 && <tr className="tabla-dia"><th colSpan={4} scope="rowgroup">{nombreDia(dia, hoy)}</th><td className="celda-ref" /></tr>}
          {pagos.map((p) => {
            const b = banco(p.banco);
            // Se toca la fila entera; con el teclado, el nombre es su unica parada.
            return (
              <tr key={p.id} className={unir("tabla-fila-accion", p.id === actual && "seleccionada", nuevos.has(p.id) && "fila-nueva")} onClick={() => alTocar(p.id)}>
                <td className="celda-hora">{hora24(p.fechaHora)}</td>
                <td>
                  <button type="button" className="nombre-btn" aria-current={p.id === actual ? "true" : undefined}>{p.pagador || "Sin nombre"}</button>
                  <span className="nombre-ref mono">{referenciaDe(p)}</span>
                </td>
                <td><span className="banco-etiqueta"><Punto color={b.color} />{b.label}</span></td>
                <td className="celda-ref mono">{referenciaDe(p)}</td>
                <td className="der fuerte num">{pesos(p.monto)}</td>
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}

function Lista({ dias, hoy, nuevos, alTocar }) {
  return dias.map(({ dia, pagos }) => (
    <section key={dia} aria-labelledby={dias.length > 1 ? `dia-${dia}` : undefined}>
      {dias.length > 1 && <h2 id={`dia-${dia}`} className="dia-titulo">{nombreDia(dia, hoy)}</h2>}
      <ul className="lista-filas">
        {pagos.map((p) => <FilaPago key={p.id} pago={p} cuando={hora24(p.fechaHora)} nuevo={nuevos.has(p.id)} alTocar={() => alTocar(p.id)} />)}
      </ul>
    </section>
  ));
}

/** Nada que mostrar: dice que se busco, donde, y ofrece mirar mas atras. */
function SinPagos({ periodo, q, bancoElegido, cambiarPeriodo, quitarFiltros }) {
  const { cuando, masAtras } = periodoDe(periodo);
  const deBanco = bancoElegido ? ` de ${bancoElegido.label}` : "";
  let titulo = `No hubo pagos${deBanco} ${cuando}`;
  let texto = null;
  if (q) {
    titulo = `No encontramos «${q}»${deBanco} ${cuando}`;
    texto = masAtras.length ? "Revisa el monto o el nombre, o busca más atrás." : "Revisa el monto o el nombre, o busca en otras «Fechas».";
  } else if (periodo === "hoy" && !bancoElegido) {
    titulo = "Todavía no llega el primer pago de hoy";
    texto = "Aparece aquí apenas entre.";
  }
  return (
    <div className="vacio">
      <strong>{titulo}</strong>
      {texto}
      <div className="vacio-botones">
        {/* Buscando, de una vez al mas amplio: ya incluye a los otros. */}
        {(q ? masAtras.slice(-1) : masAtras).map((p) => (
          <Button key={p} variante="secundario" onClick={() => cambiarPeriodo(p)}>
            {q ? "Buscar en" : "Ver"} {periodoDe(p).etiqueta.toLowerCase()}
          </Button>
        ))}
        {(q || bancoElegido) && <Button variante="enlace" onClick={quitarFiltros}>Quitar filtros</Button>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Pantalla
 * ------------------------------------------------------------------ */

export default function Pagos() {
  const { tamano, amplio, tema, ahora, ruta, recienLlegados } = useApp();
  const movil = tamano === "movil";
  const hoy = ahora.fecha;

  const [texto, setTexto] = useState(() => ruta.params.get("q") || "");
  const [periodo, setPeriodo] = useState(() => periodoDe(ruta.params.get("periodo"))?.valor || "hoy");
  const [fechas, setFechas] = useState(() => ({ desde: sumarDias(hoy, -6), hasta: hoy }));
  const [bancoElegido, setBancoElegido] = useState(null);
  const [tocado, setTocado] = useState(null);
  const [descargando, bajar] = useDescarga();
  const q = useRetrasado(texto.trim());

  // Se llega con lo que se buscaba en el Resumen (?q=) o con ?periodo=. Tambien
  // estando ya aqui, al tocar el aviso de "3 pagos nuevos".
  useEffect(() => {
    const pedido = periodoDe(ruta.params.get("periodo"))?.valor;
    if (!pedido) return;
    setPeriodo(pedido);
    setTexto(ruta.params.get("q") || "");
    setBancoElegido(null);
    setTocado(null);
  }, [ruta]);

  const filtros = {
    periodo,
    desde: periodo === "fechas" ? fechas.desde : null,
    hasta: periodo === "fechas" ? fechas.hasta : null,
    banco: bancoElegido?.crudos ?? null,
    q,
  };
  const consulta = useInfiniteQuery({
    queryKey: ["pagos", "lista", filtros],
    queryFn: ({ pageParam, signal }) => pedir(`/api/pagos${query({ ...filtros, cursor: pageParam, limite: POR_TANDA })}`, { signal }),
    initialPageParam: null,
    getNextPageParam: (ultima) => ultima.siguiente,
    placeholderData: keepPreviousData,
    refetchInterval: periodo === "hoy" ? 60000 : false,
  });

  const tandas = consulta.data?.pages;
  const primera = tandas?.[0];
  const pagos = useMemo(() => (tandas || []).flatMap((t) => t.pagos), [tandas]);
  const dias = useMemo(() => porDia(pagos), [pagos]);
  const bancos = useMemo(() => agruparBancos(primera?.bancos), [primera]);
  const cuenta = primera?.resumen;
  const elegido = pagos.find((p) => p.id === tocado) || null;
  const enPanel = amplio ? elegido || pagos[0] : null;

  // Un banco junta los nombres con que lo mandan los correos ("Nu", "Nubank"), y no
  // en todos los periodos estan los mismos: al cambiar de periodo se ponen al dia.
  useEffect(() => {
    const g = bancoElegido && bancos.find((b) => b.clave === bancoElegido.clave);
    if (g && String(g.crudos) !== String(bancoElegido.crudos)) setBancoElegido(g);
  }, [bancos, bancoElegido]);

  // Al cambiar cualquier filtro, el detalle vuelve al primero de la lista.
  const filtrando = (cambiar) => (valor) => { cambiar(valor); setTocado(null); };
  const buscar = filtrando(setTexto);
  const cambiarPeriodo = filtrando(setPeriodo);
  const elegirBanco = filtrando(setBancoElegido);
  const cambiarFecha = (cual) => (e) => e.target.value && filtrando(setFechas)((f) => ({ ...f, [cual]: e.target.value }));
  const quitarFiltros = () => { buscar(""); elegirBanco(null); };

  // El banco elegido sigue a la vista aunque en este periodo no tenga pagos: si no,
  // la lista queda vacia y no se sabe por que.
  const conElegido = bancoElegido && !bancos.some((b) => b.clave === bancoElegido.clave) ? [...bancos, { ...bancoElegido, pagos: 0 }] : bancos;
  const deTodos = bancos.reduce((suma, b) => suma + b.pagos, 0);

  const cargando = !primera && consulta.isPending;
  const vieja = consulta.isPlaceholderData;

  return (
    <>
      {!movil && (
        <header className="encabezado-pagina">
          <h1>Pagos</h1>
          <div className="encabezado-acciones">
            <Button variante="secundario" icono={<Iconos.Descargar />} onClick={() => bajar(`/api/pagos.csv${query(filtros)}`, "pagos.csv")} ocupado={descargando} disabled={!pagos.length}>
              Descargar para Excel
            </Button>
            <BotonTema tema={tema.efectivo} alternar={tema.alternar} />
          </div>
        </header>
      )}

      <div className="pagos">
        <section className="pagos-filtros" aria-label="Filtros">
          <CampoBusqueda id="buscar-pagos" etiqueta="Buscar pagos por nombre, monto o referencia" placeholder="Nombre, monto o referencia" valor={texto} onCambio={buscar} />
          <Segmented opciones={PERIODOS} valor={periodo} onCambio={cambiarPeriodo} etiqueta="Periodo" ancho />
          {periodo === "fechas" && (
            <div className="fechas">
              <label>Desde<input type="date" className="campo-fecha" value={fechas.desde} max={hoy} onChange={cambiarFecha("desde")} /></label>
              <label>Hasta<input type="date" className="campo-fecha" value={fechas.hasta} max={hoy} onChange={cambiarFecha("hasta")} /></label>
              {primera?.recortado && <span className="fechas-nota" role="status">Se muestran 90 días, el máximo de una vez.</span>}
            </div>
          )}
          {cargando && <div className="chips pagos-bancos">{[86, 110, 122, 98].map((w) => <Skeleton key={w} alto={40} ancho={w} radio={999} />)}</div>}
          {conElegido.length > 0 && (
            <div className="chips desliza pagos-bancos" role="group" aria-label="Banco">
              <Chip variante="banco" activo={!bancoElegido} color="var(--b-otros)" onClick={() => elegirBanco(null)}>
                Todos<span className="chip-cuenta num">{deTodos}</span>
              </Chip>
              {conElegido.map((b) => {
                const activo = bancoElegido?.clave === b.clave;
                return (
                  <Chip key={b.clave} variante="banco" activo={activo} color={b.color} onClick={() => elegirBanco(activo ? null : b)}>
                    {b.label}<span className="chip-cuenta num">{b.pagos}</span>
                  </Chip>
                );
              })}
            </div>
          )}
        </section>

        {!primera && consulta.isError ? (
          <Aviso tono="error" role="alert" className="pagos-error" titulo={mensajeDeError(consulta.error)}
            accion={<Button variante="secundario" onClick={() => consulta.refetch()}>Intentar de nuevo</Button>} />
        ) : (
          <Card className={unir("pagos-lista", vieja && "pagos-vieja")} aria-label="Lista de pagos" aria-busy={cargando || vieja}>
            {cargando && <div className="pagos-carga">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} alto={20} />)}</div>}
            {pagos.length > 0 && (
              <>
                <p className="pagos-suma" aria-live="polite">
                  <span>{plural(cuenta.pagos, "pago", "pagos")}</span>
                  <strong className="num">{pesos(cuenta.total)}</strong>
                </p>
                {movil
                  ? <Lista dias={dias} hoy={hoy} nuevos={recienLlegados} alTocar={setTocado} />
                  : <Tabla dias={dias} hoy={hoy} actual={enPanel?.id} nuevos={recienLlegados} alTocar={setTocado} />}
              </>
            )}
            {primera && !pagos.length && <SinPagos {...{ periodo, q, bancoElegido, cambiarPeriodo, quitarFiltros }} />}
            {consulta.hasNextPage && (
              <div className="pagos-mas">
                {consulta.isFetchNextPageError && <MensajeError>No pudimos traer más pagos.</MensajeError>}
                <span className="pagos-van">Van {pagos.length} de {plural(cuenta.pagos, "pago", "pagos")}</span>
                <Button variante="secundario" onClick={() => consulta.fetchNextPage()} ocupado={consulta.isFetchingNextPage}>
                  {consulta.isFetchingNextPage ? "Cargando…" : consulta.isFetchNextPageError ? "Intentar de nuevo" : "Ver más pagos"}
                </Button>
              </div>
            )}
          </Card>
        )}

        {enPanel && <PanelPago pago={enPanel} elegido={Boolean(elegido)} />}
        {cargando && amplio && <CargandoCard forma="lista" className="pagos-detalle" etiqueta="Cargando el detalle" />}
      </div>

      {!amplio && <HojaPago pago={elegido} alCerrar={() => setTocado(null)} />}
    </>
  );
}
