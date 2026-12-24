/**
 * "¿Ya llegó el pago?", lo primero del Resumen. El ultimo pago se lee desde el
 * mostrador sin tocar nada; si no es ese, se busca. Mientras se escribe, los
 * resultados ocupan el sitio de la lista.
 *
 * Que coincide y que tan seguro es lo decide lib/pagos.js. Aqui se cuida lo que
 * se le contesta al cliente: "no ha llegado" solo se dice cuando la app esta al
 * dia (lib/estadoPagos.js) y ya se miraron los pagos de hoy y los de ayer.
 */

import { useMemo, useState } from "react";

import { useApp } from "../../App.jsx";
import { banco } from "../../lib/bancos.js";
import { unir } from "../../lib/clases.js";
import { usePagosDeAyer, usePagosDeHoy } from "../../lib/consultas.js";
import { sumarDias } from "../../lib/fechas.js";
import { cuandoLlego, diaMes, hora24, pesos, plural } from "../../lib/format.js";
import { buscarPago, juntarPagos, montoBuscado } from "../../lib/pagos.js";
import { FilaPago } from "../FilaPago.jsx";
import { Button, CampoBusqueda, Card, Punto, Skeleton } from "../ui/index.jsx";

/** Los que van debajo del ultimo. Cuantos se ven segun la pantalla lo decide el CSS. */
const RECIENTES = 10;
const MINIMO_LETRAS = 2;

const horaDeFila = (pago, hoy) => {
  const dia = pago.fechaHora.slice(0, 10);
  return dia === hoy ? hora24(pago.fechaHora) : `${diaMes(dia)}, ${hora24(pago.fechaHora)}`;
};

/* ------------------------------------------------------------------ *
 * Sin buscar: el ultimo y los recientes
 * ------------------------------------------------------------------ */

function Ultimo({ pago, cuando, nuevo, alTocar }) {
  const b = banco(pago.banco);
  return (
    <button type="button" className={unir("ultimo", nuevo && "ultimo-nuevo")} onClick={() => alTocar(pago)}>
      <span className="sr-only">Último pago:</span>
      <span className="ultimo-monto num">{pesos(pago.monto)}</span>
      <span className="ultimo-nombre">{pago.pagador || "Sin nombre"}</span>
      <span className="ultimo-sub"><Punto color={b.color} />{b.label}, {cuando}</span>
    </button>
  );
}

function Recientes({ pagos, cuantosHoy, hoy, minutos, nuevos, alTocar }) {
  const deHoy = pagos.filter((p) => p.fechaHora.startsWith(hoy));

  if (!deHoy.length) {
    const anteriores = pagos.slice(0, 3);
    const deAyer = anteriores[0]?.fechaHora.startsWith(sumarDias(hoy, -1));
    return (
      <>
        <div className="primer-pago">
          <p className="primer-pago-titulo">Todavía no llega el primer pago de hoy</p>
          <p>Aparece aquí apenas entre.</p>
        </div>
        {anteriores.length > 0 && (
          <>
            <h3 className="recientes-titulo">{deAyer ? "Los últimos de ayer" : "Los últimos"}</h3>
            <ul className="lista-filas">
              {anteriores.map((p) => <FilaPago key={p.numero} pago={p} cuando={deAyer ? hora24(p.fechaHora) : horaDeFila(p, hoy)} alTocar={alTocar} />)}
            </ul>
            <a className="btn btn-enlace recientes-todos" href={`#/pagos?periodo=${deAyer ? "ayer" : "7d"}`}>
              {deAyer ? "Ver los de ayer" : "Ver los de la semana"}
            </a>
          </>
        )}
      </>
    );
  }

  const [ultimo, ...resto] = deHoy;
  const total = Math.max(cuantosHoy, deHoy.length);
  return (
    <>
      <Ultimo key={ultimo.numero} pago={ultimo} cuando={cuandoLlego(ultimo.fechaHora, hoy, minutos)} nuevo={nuevos.has(ultimo.numero)} alTocar={alTocar} />
      {resto.length > 0 && (
        <ul className="lista-filas recientes">
          {resto.slice(0, RECIENTES).map((p) => (
            <FilaPago key={p.numero} pago={p} cuando={hora24(p.fechaHora)} nuevo={nuevos.has(p.numero)} alTocar={alTocar} />
          ))}
        </ul>
      )}
      <a className="btn btn-enlace recientes-todos" href="#/pagos">
        {total === 1 ? "Ver en Pagos" : `Ver los ${total.toLocaleString("es-CO")} de hoy`}
      </a>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Buscando
 * ------------------------------------------------------------------ */

/** Lo que hay que saber antes de decir "si, ya llego". */
function comoLeerlo({ tipo, dia, pagos }, monto) {
  const n = pagos.length;
  if (tipo === "parecido") return monto >= 1000 ? `Ninguno de ${pesos(monto)} exacto. Empiezan igual:` : "Empiezan igual:";
  if (tipo === "referencia") return dia === "hoy" ? "Coincide la referencia:" : "Coincide la referencia, pero es de ayer:";
  if (dia === "ayer") return n === 1 ? "Hoy no ha llegado. Ayer sí:" : `Hoy no ha llegado. Ayer hubo ${n}:`;
  if (n === 1) return null;
  return monto ? `Hoy hay ${n} de ${pesos(monto)}. Compara el nombre y la hora.` : plural(n, "pago de hoy", "pagos de hoy");
}

function Resultados({ resultado, monto, hoy, caben, nuevos, alTocar }) {
  const [todos, setTodos] = useState(false);
  const { tipo, dia, pagos } = resultado;
  const visibles = todos ? pagos : pagos.slice(0, caben);
  const faltan = pagos.length - visibles.length;
  const guia = comoLeerlo(resultado, monto);
  return (
    <>
      {guia && <p className="busca-guia">{guia}</p>}
      <ul className="lista-filas">
        {visibles.map((p) => (
          <FilaPago
            key={p.numero}
            pago={p}
            cuando={horaDeFila(p, hoy)}
            nuevo={nuevos.has(p.numero)}
            // El chulo es un "si": solo cuando es ese, es de hoy y no hay otro igual.
            marcado={tipo === "seguro" && dia === "hoy" && pagos.length === 1}
            detalle={tipo === "referencia" && p.referencia ? `Ref. ${p.referencia}` : undefined}
            alTocar={alTocar}
          />
        ))}
      </ul>
      {faltan > 0 && (
        <Button variante="enlace" className="recientes-todos" onClick={() => setTodos(true)}>Ver {faltan} más</Button>
      )}
    </>
  );
}

/** Que contestar cuando no aparece; null mientras no se sepa. */
function respuesta({ q, monto, estado, deHoy, deAyer }) {
  const que = monto ? `uno de ${pesos(monto)}` : `«${q}»`;
  if (estado.tono === "falla") {
    return { titulo: "No podemos confirmarlo ahora", texto: `${estado.titulo}. ${estado.detalle} Confírmalo en la app del banco.` };
  }
  if (!deHoy.data && deHoy.isError) {
    return { titulo: "No pudimos buscar", texto: "Inténtalo de nuevo o confírmalo en la app del banco.", repetir: [deHoy, deAyer] };
  }
  if (!deHoy.data || deAyer.isPending || estado.tono === "espera") return null;
  if (estado.tipo === "sin-pagos") {
    return { titulo: `No aparece ${que}`, texto: `${estado.titulo}: confírmalo en la app del banco.` };
  }
  const titulo = `Aún no llega ${que}`;
  if (deHoy.data.siguiente) return { titulo, texto: "No está entre los últimos 200 de hoy.", enPagos: true };
  if (deAyer.isError) return { titulo, texto: "No está entre los de hoy. Los de ayer no los pudimos mirar.", repetir: [deAyer] };
  return { titulo, texto: "No está entre los de hoy ni los de ayer. Si entra, aparece aquí solo." };
}

/* ------------------------------------------------------------------ */

export function PagosDeHoy({ datos, hoy, movil }) {
  const { estado, recienLlegados, verPago } = useApp();
  const [texto, setTexto] = useState("");
  const q = texto.trim();
  const buscando = q.length >= MINIMO_LETRAS;

  const deHoy = usePagosDeHoy();
  const deAyer = usePagosDeAyer(hoy, buscando);
  // El Resumen y la lista llegan por separado: un pago cuenta desde que lo trae
  // cualquiera de los dos.
  const pagos = useMemo(() => juntarPagos(datos?.ultimos, deHoy.data?.pagos), [datos, deHoy.data]);

  const resultado = useMemo(() => {
    if (!buscando) return null;
    const esDeHoy = (p) => p.fechaHora.startsWith(hoy);
    return buscarPago(q, {
      hoy: pagos.filter(esDeHoy),
      ayer: juntarPagos(pagos, deAyer.data?.pagos).filter((p) => !esDeHoy(p)),
    });
  }, [buscando, q, pagos, deAyer.data, hoy]);

  const monto = montoBuscado(q);
  const no = buscando && !resultado && respuesta({ q, monto, estado, deHoy, deAyer });

  // No se pudo cargar nada: el Resumen ya lo dice y ofrece reintentar.
  if (!q && !datos && !deHoy.data && deHoy.isError) return null;

  let cuerpo;
  if (!buscando) {
    cuerpo = datos || deHoy.data ? (
      <Recientes
        pagos={pagos}
        cuantosHoy={datos?.fecha === hoy ? datos.pagos : 0}
        hoy={hoy}
        minutos={pagos[0]?.fechaHora === datos?.ultimoPago?.fechaHora ? estado.minutos : null}
        nuevos={recienLlegados}
        alTocar={verPago}
      />
    ) : (
      <div className="pagos-hoy-carga" aria-busy="true">
        <Skeleton alto={44} ancho="58%" />
        <Skeleton alto={16} ancho="46%" />
        {[0, 1, 2].map((i) => <Skeleton key={i} alto={44} />)}
      </div>
    );
  } else if (resultado) {
    cuerpo = <Resultados key={q} resultado={resultado} monto={monto} hoy={hoy} caben={movil ? 4 : 6} nuevos={recienLlegados} alTocar={verPago} />;
  } else if (no) {
    cuerpo = (
      <div className="no-llega">
        <strong>{no.titulo}</strong>
        <span>{no.texto}</span>
        {no.enPagos && <a className="btn btn-secundario" href={`#/pagos?q=${encodeURIComponent(q)}`}>Buscar en Pagos</a>}
        {no.repetir && (
          <Button variante="secundario" onClick={() => no.repetir.forEach((c) => c.refetch())} ocupado={no.repetir.some((c) => c.isFetching)}>
            Intentar de nuevo
          </Button>
        )}
      </div>
    );
  } else {
    cuerpo = <p className="buscando"><span className="giro" aria-hidden="true" />Buscando…</p>;
  }

  const paraOir = !buscando ? "" : resultado ? plural(resultado.pagos.length, "pago encontrado", "pagos encontrados") : no ? no.titulo : "";

  return (
    <Card className="pagos-hoy" aria-labelledby="verificar-t">
      <h2 id="verificar-t" className="card-titulo">¿Ya llegó el pago?</h2>
      <CampoBusqueda
        id="verificar"
        etiqueta="Buscar un pago por monto, nombre, banco o referencia"
        placeholder={movil ? "Monto, nombre o banco" : "Monto, nombre, banco o referencia"}
        valor={texto}
        onCambio={setTexto}
        grande
      />
      <span className="sr-only" role="status">{paraOir}</span>
      <div className="pagos-hoy-cuerpo">{cuerpo}</div>
    </Card>
  );
}
