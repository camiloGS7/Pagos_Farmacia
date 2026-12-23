/**
 * Faltantes: lo que se acabo o lo que un cliente pidio y no habia.
 *
 * Arriba, una caja para anotar al vuelo (escribir y Enter). Debajo, tres
 * listas que siguen el camino de cada producto:
 *
 *   Por pedir  ->  Pedidos (esperando que lleguen)  ->  Ya llegaron
 *
 * Si se anota algo que ya estaba por pedir no se duplica: se le suma una vez,
 * y lo que mas piden sube al comienzo de la lista.
 */

import { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useApp } from "../App.jsx";
import { BotonTema } from "../components/Navegacion.jsx";
import {
  Aviso, BotonGuardar, BotonIcono, BottomSheet, Button, Card, CabeceraCard, CampoTexto, CargandoCard, Formulario, MensajeError, Pill,
  Segmented, useCerrarHoja, useErrorDeCampo,
} from "../components/ui/index.jsx";
import { Iconos } from "../components/ui/Iconos.jsx";
import { useToast } from "../components/ui/Toast.jsx";
import { useDescarga } from "../hooks/useDescarga.js";
import { avisoDeError, mensajeDeError, mensajeDeGuardado, pedir, verPdf } from "../lib/api.js";
import { useEscrituraFaltantes, useFaltantes } from "../lib/consultas.js";
import { ahoraBogota, diasEntre } from "../lib/fechas.js";
import { copiar } from "../lib/copiar.js";
import { enlaceWhatsApp, haceDias, textoFaltantes } from "../lib/fiados.js";
import { plural } from "../lib/format.js";

const MOTIVOS = [
  { valor: "agotado", etiqueta: "Se acabó" },
  { valor: "cliente", etiqueta: "Lo pidió un cliente" },
];

/** Un instante de la base -> "hoy", "ayer", "hace 5 días" (en dias de Bogota). */
function cuando(momento, hoy) {
  if (!momento) return "";
  return haceDias(diasEntre(ahoraBogota(new Date(momento)).fecha, hoy) - 1);
}

/* ------------------------------------------------------------------ *
 * Anotar al vuelo
 * ------------------------------------------------------------------ */

function Anotar({ sugerencias, alAnotar, mutacion, movil }) {
  const id = useId();
  const campo = useRef(null);
  const error = useErrorDeCampo();
  const [producto, setProducto] = useState("");
  const [cantidad, setCantidad] = useState("");
  const [motivo, setMotivo] = useState("agotado");
  const [nota, setNota] = useState("");

  const enviar = () => {
    if (producto.trim().length < 2) return error.marcar(`${id}-p`, "Escribe qué producto falta.");
    return alAnotar(
      { producto: producto.trim(), cantidad: cantidad.trim() || null, motivo, nota: nota.trim() || null },
      {
        onSuccess: () => {
          // Se limpia y el cursor vuelve al campo: listo para anotar el siguiente.
          setProducto("");
          setCantidad("");
          setNota("");
          error.limpiar();
          campo.current?.focus();
        },
        onError: (err) => error.marcar(null, mensajeDeGuardado(err)),
      }
    );
  };

  return (
    <Formulario className="card anotar" alEnviar={enviar} aria-labelledby={`${id}-t`}>
      <div>
        <h2 id={`${id}-t`} className="card-titulo">¿Qué falta?</h2>
        <p className="card-sub">Anótalo apenas lo notes y no se te olvida al hacer el pedido.</p>
      </div>
      <div className="anotar-fila">
        <CampoTexto
          ref={campo}
          id={`${id}-p`}
          etiqueta="Producto que falta"
          ocultarEtiqueta
          required
          className="anotar-producto"
          maxLength={120}
          autoCapitalize="sentences"
          enterKeyHint="done"
          list={`${id}-s`}
          placeholder="Ej.: Dolex Gripa x 12"
          valor={producto}
          onCambio={(v) => { setProducto(v); error.limpiar(); }}
          error={error.de(`${id}-p`)}
        />
        <datalist id={`${id}-s`}>
          {sugerencias.map((s) => <option key={s} value={s} />)}
        </datalist>
        <CampoTexto
          id={`${id}-c`}
          etiqueta="Cantidad (opcional)"
          ocultarEtiqueta
          maxLength={40}
          enterKeyHint="done"
          placeholder={movil ? "Cantidad" : "Cantidad (opcional)"}
          valor={cantidad}
          onCambio={setCantidad}
        />
        <BotonGuardar type="submit" icono={<Iconos.Mas />} mutacion={mutacion} haciendo="Anotando…" hecho="Anotado">Anotar</BotonGuardar>
      </div>
      <div className="anotar-pie">
        <Segmented opciones={MOTIVOS} valor={motivo} onCambio={setMotivo} etiqueta="Por qué falta" ancho={movil} />
        {motivo === "cliente" && (
          <CampoTexto id={`${id}-n`} etiqueta="A quién avisarle cuando llegue (opcional)" ocultarEtiqueta className="anotar-nota" maxLength={200}
            placeholder="¿A quién avisarle cuando llegue? (opcional)" valor={nota} onCambio={setNota} />
        )}
      </div>
      {error.general && <MensajeError>{error.general}</MensajeError>}
    </Formulario>
  );
}

/* ------------------------------------------------------------------ *
 * Un renglon de la lista
 * ------------------------------------------------------------------ */

function Renglon({ f, hoy, accion, alEditar }) {
  const partes = [];
  if (f.motivo === "cliente") partes.push("Lo pidió un cliente");
  if (f.nota) partes.push(f.nota);
  if (f.estado === "pendiente") partes.push(`Anotado ${cuando(f.creadoEn, hoy)}`);
  if (f.estado === "pedido") partes.push(`Pedido ${cuando(f.pedidoEn, hoy)}`);
  if (f.estado === "recibido") partes.push(`Llegó ${cuando(f.recibidoEn, hoy)}`);

  return (
    <li className="faltante">
      <button type="button" className="faltante-textos" onClick={() => alEditar(f)} aria-label={`Editar ${f.producto}`}>
        <span className="faltante-nombre">
          {f.producto}
          {f.cantidad && <span className="faltante-cantidad"> · {f.cantidad}</span>}
        </span>
        <span className="faltante-sub">{partes.join(" · ")}</span>
      </button>
      {f.veces > 1 && f.estado !== "recibido" && (
        <Pill tono="info" className="pill-chica" title={`Se ha anotado ${f.veces} veces`}>{f.veces} veces</Pill>
      )}
      {accion}
    </li>
  );
}

/* ------------------------------------------------------------------ *
 * Editar un renglon
 * ------------------------------------------------------------------ */

function FormularioFaltante({ f, alCerrar, editar, mover, quitar, ocupado }) {
  const id = useId();
  const pedirCierre = useCerrarHoja();
  const error = useErrorDeCampo();
  const [producto, setProducto] = useState(f.producto);
  const [cantidad, setCantidad] = useState(f.cantidad || "");
  const [motivo, setMotivo] = useState(f.motivo);
  const [nota, setNota] = useState(f.nota || "");
  const [confirmando, setConfirmando] = useState(false);
  const alFallar = (e) => error.marcar(null, mensajeDeGuardado(e));

  const enviar = () => {
    if (producto.trim().length < 2) return error.marcar(`${id}-p`, "Escribe qué producto falta.");
    return editar.mutate(
      { id: f.id, producto: producto.trim(), cantidad: cantidad.trim() || null, motivo, nota: nota.trim() || null },
      { onSuccess: alCerrar, onError: alFallar }
    );
  };

  return (
    <Formulario alEnviar={enviar}>
      <CampoTexto id={`${id}-p`} etiqueta="Producto" required maxLength={120}
        valor={producto} onCambio={(v) => { setProducto(v); error.limpiar(); }} error={error.de(`${id}-p`)} data-autofocus />
      <CampoTexto id={`${id}-c`} etiqueta="Cantidad (opcional)" maxLength={40} placeholder="Ej.: 2 cajas" valor={cantidad} onCambio={setCantidad} />
      <Segmented opciones={MOTIVOS} valor={motivo} onCambio={setMotivo} etiqueta="Por qué falta" ancho />
      <CampoTexto id={`${id}-n`} etiqueta="Nota (opcional)" maxLength={200} placeholder="Ej.: avisarle a doña Marta" valor={nota} onCambio={setNota} />
      {error.general && <MensajeError>{error.general}</MensajeError>}
      <div className="hoja-botones">
        <Button variante="secundario" onClick={pedirCierre}>Cancelar</Button>
        <BotonGuardar type="submit" mutacion={editar} disabled={ocupado}>Guardar</BotonGuardar>
      </div>
      <div className="hoja-extras">
        {f.estado !== "pendiente" && (
          <Button variante="enlace" icono={<Iconos.Deshacer />} disabled={ocupado}
            onClick={() => mover({ ids: [f.id], estado: "pendiente" }, { onSuccess: alCerrar, onError: alFallar })}>
            Devolver a «Por pedir»
          </Button>
        )}
        {confirmando ? (
          <span className="hoja-confirmar" role="alertdialog" aria-label="Confirmar que se quita">
            ¿Quitarlo de la lista?
            <Button variante="enlace" onClick={() => setConfirmando(false)}>No</Button>
            <Button variante="enlace" className="btn-enlace-peligro" disabled={ocupado}
              onClick={() => quitar(f.id, { onSuccess: alCerrar, onError: alFallar })}>Sí, quitar</Button>
          </span>
        ) : (
          <Button variante="enlace" className="btn-enlace-peligro" onClick={() => setConfirmando(true)}>Quitar de la lista</Button>
        )}
      </div>
    </Formulario>
  );
}

/* ------------------------------------------------------------------ *
 * Pantalla
 * ------------------------------------------------------------------ */

export default function Faltantes() {
  const { tamano, tema, ahora, slotSuperior } = useApp();
  const movil = tamano === "movil";
  const hoy = ahora.fecha;
  const { mostrar } = useToast();
  const consulta = useFaltantes();
  const datos = consulta.data;

  const [editando, setEditando] = useState(null);
  const [descargando, bajar] = useDescarga();
  const [verLlegados, setVerLlegados] = useState(false);

  const crear = (cuerpo) => pedir("/api/faltantes", { metodo: "POST", cuerpo });
  const anotar = useEscrituraFaltantes(crear);
  // Aparte de la de arriba: el chulo de "Anotar" no debe salir por tocar esta.
  const volverAAnotar = useEscrituraFaltantes(crear);
  const editar = useEscrituraFaltantes(({ id, ...cuerpo }) => pedir(`/api/faltantes/${id}`, { metodo: "PUT", cuerpo }));
  const mover = useEscrituraFaltantes((cuerpo) => pedir("/api/faltantes/estado", { metodo: "POST", cuerpo }));
  const quitar = useEscrituraFaltantes((id) => pedir(`/api/faltantes/${id}`, { metodo: "DELETE" }));
  const ocupado = editar.isPending || mover.isPending || quitar.isPending;

  const alFallar = (e) => mostrar(avisoDeError(e));

  const anotarCon = (mutacion) => (cuerpo, opciones = {}) =>
    mutacion.mutate(cuerpo, {
      ...opciones,
      onSuccess: (r) => {
        opciones.onSuccess?.(r);
        // Avisos cortos: aqui se anota una cosa tras otra y el renglon ya se
        // ve aparecer en la lista.
        mostrar(r.repetido
          ? { titulo: `${r.faltante.producto} ya estaba por pedir`, texto: `Van ${r.faltante.veces} veces que lo anotas.`, duracion: 4000 }
          : { titulo: `Anotado: ${r.faltante.producto}`, duracion: 2500 });
      },
    });

  // Mover un renglon no avisa nada: se ve cambiar de lista. Solo se confirma
  // cuando se mueven varios de un toque (`titulo`).
  const pasar = (ids, estado, titulo) =>
    mover.mutate({ ids, estado }, { onSuccess: () => titulo && mostrar({ titulo, duracion: 3000 }), onError: alFallar });

  const pdf = () => bajar("/api/faltantes/pdf", "faltantes.pdf");

  const pendientes = datos?.pendientes || [];
  const pedidos = datos?.pedidos || [];
  const recibidos = datos?.recibidos || [];
  const hayPendientes = pendientes.length > 0;
  const textoLista = textoFaltantes(pendientes);

  const copiarLista = async () => {
    const ok = await copiar(textoLista);
    mostrar(ok
      ? { titulo: "Lista copiada", duracion: 3000 }
      : { tipo: "error", titulo: "No pudimos copiar la lista.", texto: "Usa «WhatsApp» o descarga el PDF." });
  };

  const encabezado = !movil && (
    <header className="encabezado-pagina">
      <h1>Faltantes</h1>
      <div className="encabezado-acciones">
        <Button variante="secundario" icono={<Iconos.Copiar />} onClick={copiarLista} disabled={!hayPendientes}>Copiar lista</Button>
        <Button variante="secundario" icono={<Iconos.Descargar />} onClick={pdf} ocupado={descargando} disabled={!datos || (!hayPendientes && !pedidos.length)}>
          Descargar PDF
        </Button>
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
          <>
            <CargandoCard forma="campos" filas={movil ? 3 : 2} etiqueta="Cargando los faltantes" className="cargando-anotar" />
            <CargandoCard forma="lista" filas={6} />
          </>
        )}
      </>
    );
  }

  // Para autocompletar: lo que ya llego alguna vez (lo que se pide seguido).
  const sugerencias = [...new Set(recibidos.map((f) => f.producto))];
  const llegadosVisibles = verLlegados ? recibidos : recibidos.slice(0, 5);

  const porPedir = (
    <Card className="faltantes-card" aria-labelledby="por-pedir-t">
      <CabeceraCard id="por-pedir-t" titulo="Por pedir"
        subtitulo={hayPendientes ? plural(pendientes.length, "producto", "productos") : "No hay nada pendiente."}>
        {hayPendientes && (
          <div className="faltantes-acciones">
            <a className="btn btn-secundario" href={enlaceWhatsApp(textoLista)} target="_blank" rel="noopener noreferrer">
              <Iconos.Mensaje />
              {movil ? "WhatsApp" : "Enviar por WhatsApp"}
            </a>
            <Button variante="secundario" icono={<Iconos.Imprimir />} onClick={() => verPdf("/api/faltantes/pdf", "faltantes.pdf", mostrar)}>Imprimir</Button>
          </div>
        )}
      </CabeceraCard>
      {hayPendientes ? (
        <>
          <ul className="faltantes-lista">
            {pendientes.map((f) => (
              <Renglon key={f.id} f={f} hoy={hoy} alEditar={setEditando}
                accion={
                  <Button variante="secundario" className="faltante-boton" disabled={mover.isPending}
                    onClick={() => pasar([f.id], "pedido")}>
                    Ya lo pedí
                  </Button>
                } />
            ))}
          </ul>
          {pendientes.length > 1 && (
            <div className="faltantes-pie">
              <Button variante="enlace" icono={<Iconos.Check />} disabled={mover.isPending}
                onClick={() => pasar(pendientes.map((f) => f.id), "pedido", plural(pendientes.length, "producto pasó a Pedidos", "productos pasaron a Pedidos"))}>
                Ya pedí todo
              </Button>
            </div>
          )}
        </>
      ) : (
        <p className="vacio">
          <strong>Todo al día</strong>
          Cuando algo se acabe o un cliente pregunte por algo que no hay, anótalo arriba.
        </p>
      )}
    </Card>
  );

  const enCamino = pedidos.length > 0 && (
    <Card className="faltantes-card" aria-labelledby="pedidos-t">
      <CabeceraCard id="pedidos-t" titulo="Pedidos" subtitulo={`${plural(pedidos.length, "producto", "productos")} esperando que lleguen.`} />
      <ul className="faltantes-lista">
        {pedidos.map((f) => (
          <Renglon key={f.id} f={f} hoy={hoy} alEditar={setEditando}
            accion={
              <Button variante="secundario" className="faltante-boton" disabled={mover.isPending}
                onClick={() => pasar([f.id], "recibido")}>
                Ya llegó
              </Button>
            } />
        ))}
      </ul>
    </Card>
  );

  const llegados = recibidos.length > 0 && (
    <Card className="faltantes-card" aria-labelledby="llegados-t">
      <CabeceraCard id="llegados-t" titulo="Ya llegaron" subtitulo="Los últimos. Si se vuelve a acabar, anótalo de un toque." />
      <ul className="faltantes-lista">
        {llegadosVisibles.map((f) => (
          <Renglon key={f.id} f={f} hoy={hoy} alEditar={setEditando}
            accion={
              <Button variante="enlace" className="faltante-boton" disabled={volverAAnotar.isPending}
                onClick={() => anotarCon(volverAAnotar)({ producto: f.producto, cantidad: f.cantidad, motivo: "agotado" }, { onError: alFallar })}>
                Volver a anotar
              </Button>
            } />
        ))}
      </ul>
      {recibidos.length > 5 && (
        <div className="faltantes-pie">
          <Button variante="enlace" onClick={() => setVerLlegados((v) => !v)}>{verLlegados ? "Ver menos" : `Ver los ${recibidos.length}`}</Button>
        </div>
      )}
    </Card>
  );

  return (
    <>
      {encabezado}
      <Anotar sugerencias={sugerencias} alAnotar={anotarCon(anotar)} mutacion={anotar} movil={movil} />

      {movil ? (
        <>
          {porPedir}
          {enCamino}
          {llegados}
        </>
      ) : (
        <div className="fila">
          <div style={{ "--crece": 3, "--base": "420px" }}>{porPedir}</div>
          {(enCamino || llegados) && (
            <div style={{ "--crece": 2, "--base": "340px", display: "flex", flexDirection: "column", gap: 20 }}>
              {enCamino}
              {llegados}
            </div>
          )}
        </div>
      )}

      <BottomSheet abierto={Boolean(editando)} alCerrar={() => setEditando(null)} titulo="Editar producto">
        {editando && (
          <FormularioFaltante
            f={editando}
            alCerrar={() => setEditando(null)}
            editar={editar}
            mover={mover.mutate}
            quitar={quitar.mutate}
            ocupado={ocupado}
          />
        )}
      </BottomSheet>

      {movil && slotSuperior && createPortal(
        <>
          <BotonIcono etiqueta="Copiar la lista por pedir" className="btn-icono-plano" onClick={copiarLista} disabled={!hayPendientes}>
            <Iconos.Copiar tam={22} />
          </BotonIcono>
          <BotonIcono etiqueta="Descargar PDF de faltantes" className="btn-icono-plano" onClick={pdf} ocupado={descargando} disabled={!hayPendientes && !pedidos.length}>
            <Iconos.Descargar tam={22} />
          </BotonIcono>
        </>,
        slotSuperior
      )}
    </>
  );
}
