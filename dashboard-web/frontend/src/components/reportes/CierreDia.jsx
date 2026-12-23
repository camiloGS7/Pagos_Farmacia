/**
 * Reportes > Cierre del dia.
 *
 * Gloria escribe la base y el efectivo contado, y anota los egresos. El Bre-B
 * y la tarjeta (datafono Bold) llegan solos desde los correos. La tarjeta se
 * puede corregir a mano: entonces `tarjetaManual` queda en true y se manda el
 * numero; si no, se manda null y el servidor toma lo de Bold.
 *
 * Como se llena esta en lib/estadoCierre.js; que se pregunta antes de guardar,
 * en lib/revisionCierre.js; y lo que se escribe se cuida en el equipo con
 * lib/borrador.js hasta que el cierre queda guardado.
 */

import { useEffect, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useApp } from "../../App.jsx";
import { useDescarga } from "../../hooks/useDescarga.js";
import { sinMovimiento } from "../../hooks/useMovimiento.js";
import { mensajeDeError, pedir, query } from "../../lib/api.js";
import { borrarBorrador, guardarBorrador, leerBorrador } from "../../lib/borrador.js";
import { calcularCierre } from "../../lib/cierre.js";
import { aBorrador, cuerpo, desdeServidor, enReposo, hayCambios, reductor, tarjetaDe, versionDe } from "../../lib/estadoCierre.js";
import { ahoraBogota, sumarDias } from "../../lib/fechas.js";
import { diaConNumero, diaMedio, diaMes, fechaLarga, hora12, pesos, plural } from "../../lib/format.js";
import { revisarCierre } from "../../lib/revisionCierre.js";
import { navegar } from "../../lib/ruta.js";
import { Aviso, BotonIcono, Button, Card, CargandoCard, Pill } from "../ui/index.jsx";
import { Iconos } from "../ui/Iconos.jsx";
import { useToast } from "../ui/Toast.jsx";
import { Anteriores } from "./Anteriores.jsx";
import { AccionesCuadre, BarraAccionCierre, Cuadre } from "./CuadreCard.jsx";
import { Egresos } from "./Egresos.jsx";
import { porCerrar } from "./EstadoDia.jsx";
import { Ingresos } from "./Ingresos.jsx";
import { PreguntaRevision } from "./Revision.jsx";

/** Cuantos dias atras se miran: para la lista, para lo pendiente y para saber que monto es normal. */
const DIAS_RECIENTES = 30;
/** Cuanto dura a la vista que se acaba de guardar (el sello cae en `cuadre-recien`). */
const RECIEN_MS = 1200;
/** Lo que hay para arrepentirse de quitar o descartar algo. */
const DESHACER_MS = 8000;
const DESHACER = "cierre-deshacer";

const rutaDia = (dia, hoy) => (dia === hoy ? "/reportes/cierre" : `/reportes/cierre/${dia}`);

/** "a las 8:52 p. m."; si fue otro dia, "el 21 dic a las 8:52 p. m." Ya trae el punto final. */
function cuandoFue(instante, hoy) {
  const dia = ahoraBogota(new Date(instante)).fecha;
  return `${dia === hoy ? "" : `el ${diaMes(dia)} `}a las ${hora12(instante)}`;
}

/**
 * Lo que se fio y lo que se abono ese dia. Es solo informativo: no cambia el
 * cuadre. Sirve para entender la caja, porque un abono en efectivo entra al
 * cajon igual que una venta y un fiado es mercancia que salio sin plata.
 */
function FiadosDelDia({ fiados }) {
  if (!fiados || (!fiados.fiado && !fiados.abonos)) return null;
  const abonado = fiados.abonosEfectivo + fiados.abonosTransferencia;
  return (
    <Card className="fiados-dia" aria-labelledby="fiados-dia-t">
      <div className="fiados-dia-textos">
        <h3 id="fiados-dia-t" className="card-titulo">Fiados de este día</h3>
        {fiados.abonos > 0 && (
          <p className="fiados-dia-linea num">
            Te abonaron <strong>{pesos(abonado)}</strong> · Efectivo {pesos(fiados.abonosEfectivo)} · Transferencia {pesos(fiados.abonosTransferencia)}
          </p>
        )}
        {fiados.fiado > 0 && (
          <p className="fiados-dia-linea num">
            Fiaste <strong>{pesos(fiados.fiado)}</strong> en {plural(fiados.fiados, "fiado", "fiados")}: salió mercancía sin que entrara plata.
          </p>
        )}
      </div>
      <a className="btn btn-secundario" href="#/fiados">Ver fiados</a>
    </Card>
  );
}

/* ------------------------------------------------------------------ *
 * Un dia
 * ------------------------------------------------------------------ */

function Dia({ fecha, hoy, movil, slotEstado, irAVentas }) {
  const { principal, slotAccion } = useApp();
  const { mostrar, quitar } = useToast();
  const cliente = useQueryClient();
  const cuadreRef = useRef(null);

  const consulta = useQuery({
    queryKey: ["cierre", fecha],
    queryFn: ({ signal }) => pedir(`/api/cierres/${fecha}`, { signal }),
  });
  const datos = consulta.data;

  const rango = { desde: sumarDias(hoy, -DIAS_RECIENTES), hasta: sumarDias(hoy, -1) };
  const recientes = useQuery({
    queryKey: ["cierres", rango.desde, rango.hasta],
    queryFn: ({ signal }) => pedir(`/api/cierres${query(rango)}`, { signal }),
  });

  const [estado, dispatch] = useReducer(reductor, null);
  const [error, setError] = useState(null);
  const [revision, setRevision] = useState(null);
  const [recien, setRecien] = useState(false);
  const [descargando, bajar] = useDescarga();

  // Lo que se habia escrito antes: `recuperado` es la hora del borrador que se
  // puso de vuelta; `ajeno`, uno que no se puso porque el cierre cambio desde
  // otro equipo mientras tanto.
  const [recuperado, setRecuperado] = useState(null);
  const [ajeno, setAjeno] = useState(null);

  // Los datos del servidor entran al formulario al abrir el dia, y despues solo
  // si nadie lo esta llenando: si llega un pago mientras Gloria escribe, el
  // Bre-B se actualiza (sale de `datos`) pero no se le borra nada.
  useEffect(() => {
    if (!datos || datos === estado?.origen || (estado && !enReposo(estado))) return;
    const borrador = leerBorrador(fecha);
    const sirve = borrador?.version === versionDe(datos);
    dispatch(sirve ? { tipo: "recuperar", borrador, datos } : { tipo: "cargar", datos });
    setRecuperado(sirve ? borrador.cuando : null);
    setAjeno(sirve ? null : borrador);
    setError(null);
  }, [datos, estado, fecha]);

  // Cada cambio queda en el equipo. Mientras haya un borrador ajeno sin
  // resolver no se borra: es lo unico que queda de lo que se escribio.
  const cambios = Boolean(estado && hayCambios(estado));
  const [aSalvo, setASalvo] = useState(true);
  useEffect(() => {
    if (!estado) return;
    if (cambios) setASalvo(guardarBorrador(fecha, aBorrador(estado)));
    else if (!ajeno) borrarBorrador(fecha);
  }, [estado, cambios, ajeno, fecha]);

  // Solo si el equipo no dejo guardar el borrador se avisa antes de salir.
  const enRiesgo = cambios && !aSalvo;
  useEffect(() => {
    if (!enRiesgo) return undefined;
    const alSalir = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", alSalir);
    return () => window.removeEventListener("beforeunload", alSalir);
  }, [enRiesgo]);

  // Un dia nuevo se empieza a leer desde arriba. Y "Deshacer" es de esta
  // pantalla: al salir, ya no aplica.
  useEffect(() => {
    principal.current?.scrollTo({ top: 0 });
    return () => quitar(DESHACER);
  }, [principal, quitar]);

  // En el celular el cuadre esta mas abajo: al guardar se muestra, ya con su sello.
  useEffect(() => {
    if (!recien) return undefined;
    if (movil) cuadreRef.current?.scrollIntoView({ block: "start", behavior: sinMovimiento() ? "auto" : "smooth" });
    const reloj = setTimeout(() => setRecien(false), RECIEN_MS);
    return () => clearTimeout(reloj);
  }, [recien, movil]);

  const mutacion = useMutation({
    mutationFn: (e) =>
      pedir(`/api/cierres/${fecha}`, { metodo: "PUT", cuerpo: { version: versionDe(e.origen), ...cuerpo(e) } }),
    onSuccess: (respuesta) => {
      borrarBorrador(fecha);
      cliente.setQueryData(["cierre", fecha], respuesta);
      dispatch({ tipo: "cargar", datos: respuesta });
      setRecuperado(null);
      setAjeno(null);
      setRecien(true);
      // "cierre" tambien: la base que se sugiere en los demas dias sale de este.
      for (const clave of ["cierre", "cierres", "ventas", "resumen"]) cliente.invalidateQueries({ queryKey: [clave] });
    },
    onError: async (e, enviado) => {
      if (e.estado !== 409) {
        setError(mensajeDeError(e, "guardar"));
        return;
      }
      // Otro equipo guardo este dia primero. Se muestra lo que quedo alla y lo
      // de aqui se ofrece aparte: no se pierde ninguno de los dos.
      const { data, isError } = await consulta.refetch();
      if (isError) {
        setError("Este día ya se guardó desde otro equipo. Intenta de nuevo.");
        return;
      }
      dispatch({ tipo: "cargar", datos: data });
      setRecuperado(null);
      if (hayCambios(enviado)) setAjeno(aBorrador(enviado));
      else mostrar({ tipo: "aviso", titulo: "Este día ya se guardó desde otro equipo", texto: "Aquí ves cómo quedó." });
    },
  });
  const guardando = mutacion.isPending;

  if (!datos || !estado) {
    if (consulta.isError) {
      return (
        <Aviso tono="error" role="alert" titulo={mensajeDeError(consulta.error)}
          accion={<Button variante="secundario" onClick={() => consulta.refetch()}>Intentar de nuevo</Button>} />
      );
    }
    return (
      <div className="fila">
        <CargandoCard forma="campos" filas={4} etiqueta="Cargando el cierre" style={{ "--crece": 3, "--base": "520px" }} />
        <CargandoCard forma="lista" filas={4} hero style={{ "--crece": 2, "--base": "320px" }} />
      </div>
    );
  }

  const editable = estado.modo !== "guardado";
  // Un cierre guardado muestra su foto de Bre-B; mientras se escribe o se
  // edita, el Bre-B en vivo, que es el que quedara al guardar.
  const breb = editable ? datos.brebEnVivo.total : datos.brebTotal;
  const cuentas = (e) => calcularCierre({ ...cuerpo(e), tarjetaTotal: tarjetaDe(e, datos), brebTotal: breb });
  const calc = cuentas(estado);
  const tardio = editable ? 0 : datos.brebEnVivo.total - datos.brebTotal;
  const dias = recientes.data?.filas || [];

  /* Guardar: primero se revisa; si algo parece un descuido, se pregunta. */

  const enviar = (e) => {
    setRevision(null);
    setError(null);
    mutacion.mutate(e);
  };
  const guardar = (e) => {
    quitar(DESHACER);
    const calcE = cuentas(e);
    const r = revisarCierre({ estado: e, calc: calcE, recientes: dias.filter((d) => d.fecha !== fecha) });
    if (r) setRevision({ ...r, estado: e, calc: calcE });
    else enviar(e);
  };
  /** Aplica una accion y sigue guardando con el resultado, sin esperar a que se pinte. */
  const seguirCon = (e, accion) => {
    dispatch(accion);
    guardar(reductor(e, accion));
  };

  /* Descartar o quitar algo siempre se puede deshacer. */

  const conDeshacer = (titulo, texto, alTocar) =>
    mostrar({ titulo, texto, clave: DESHACER, duracion: DESHACER_MS, accion: { texto: "Deshacer", alTocar } });
  const descartar = (titulo) => {
    const previo = aBorrador(estado);
    dispatch({ tipo: "cargar", datos });
    setRecuperado(null);
    setError(null);
    if (cambios) conDeshacer(titulo, null, () => dispatch({ tipo: "recuperar", borrador: previo, datos }));
  };
  const quitarEgreso = (egreso, indice) => {
    dispatch({ tipo: "quitar-egreso", id: egreso.id });
    conDeshacer("Egreso quitado", `${egreso.concepto}, ${pesos(egreso.monto)}`, () => dispatch({ tipo: "devolver-egreso", egreso, indice }));
  };

  const c = {
    modo: estado.modo,
    recien,
    puedeGuardar: estado.modo === "borrador" || cambios,
    guardando,
    descargando,
    error,
    textoGuardado: datos.guardado
      && `Guardado a las ${hora12(datos.creadoEn)}${datos.editado ? `, editado a las ${hora12(datos.actualizadoEn)}` : ""}`,
    guardar: () => guardar(estado),
    editar: () => dispatch({ tipo: "editar" }),
    cancelarEdicion: () => descartar("Cambios descartados"),
    pdf: () => bajar(`/api/reportes/pdf${query({ desde: fecha, hasta: fecha })}`, `cierre_${fecha}.pdf`),
  };

  const pill = {
    borrador: { tono: "warn", texto: "Sin guardar" },
    editando: { tono: "info", texto: "Editando" },
    guardado: { tono: "ok", texto: datos.editado ? "Guardado y editado" : "Guardado" },
  }[estado.modo];

  const ayer = fecha === hoy && dias.find((d) => d.fecha === rango.hasta && porCerrar(d));

  const cuadre = (
    <Cuadre ref={cuadreRef} c={c} calc={calc} breb={breb} tarjeta={tarjetaDe(estado, datos)} contado={estado.contado || 0} pegado={!movil}>
      {!movil && <AccionesCuadre c={c} />}
    </Cuadre>
  );

  return (
    <>
      {slotEstado && createPortal(
        <>
          <Pill tono={pill.tono}>{pill.texto}</Pill>
          {movil && estado.modo === "editando" && cambios && (
            <Button variante="enlace" className="btn-chico" onClick={c.cancelarEdicion}>Cancelar edición</Button>
          )}
        </>,
        slotEstado
      )}
      <p className="sr-only" role="status">{recien ? `Cierre guardado. Neto del día: ${pesos(calc.neto)}.` : ""}</p>

      {ajeno && (
        <Aviso tono="warn" titulo="Este día se guardó desde otro equipo."
          accion={
            <div className="aviso-botones">
              <Button variante="fantasma" onClick={() => { borrarBorrador(fecha); setAjeno(null); }}>Descartar lo mío</Button>
              <Button variante="secundario" onClick={() => { dispatch({ tipo: "recuperar", borrador: ajeno, datos }); setAjeno(null); }}>Usar lo mío</Button>
            </div>
          }>
          Lo que escribiste aquí no está en ese cierre.
        </Aviso>
      )}
      {recuperado && cambios && (
        <Aviso tono="info" className="aviso-bajo"
          accion={estado.modo === "borrador" && <Button variante="fantasma" onClick={() => descartar("Borrador descartado")}>Empezar de cero</Button>}>
          Aquí sigue lo que escribiste {cuandoFue(recuperado, hoy)}
        </Aviso>
      )}
      {ayer && (
        <Aviso tono="warn" className="aviso-bajo"
          accion={<a className="btn btn-secundario" href={`#${rutaDia(ayer.fecha, hoy)}`}>Cerrar el {diaConNumero(ayer.fecha)}</a>}>
          {leerBorrador(ayer.fecha) ? "Dejaste a medias el cierre de ayer." : "El cierre de ayer quedó sin hacer."}
        </Aviso>
      )}
      {tardio !== 0 && (
        <Aviso tono="info" icono={<Iconos.Alerta />}
          titulo={tardio > 0 ? `Llegaron ${pesos(tardio)} en Bre-B después del cierre.` : `El Bre-B cambió ${pesos(tardio)} después del cierre.`}
          accion={<Button variante="secundario" onClick={() => enviar(desdeServidor(datos))} ocupado={guardando}>Actualizar cierre</Button>} />
      )}

      <div className="cierre">
        {/* Mientras se guarda no se puede escribir: lo que se ve es lo que queda. */}
        <div className="cierre-columna" inert={guardando ? "" : undefined}>
          <Ingresos estado={estado} dispatch={dispatch} datos={datos} editable={editable} calc={calc} breb={breb} movil={movil} />
          <Egresos estado={estado} dispatch={dispatch} editable={editable} calc={calc} movil={movil} alQuitar={quitarEgreso} />
          <FiadosDelDia fiados={datos.fiados} />
        </div>
        {cuadre}
      </div>

      <Anteriores consulta={recientes} movil={movil} irAVentas={irAVentas} />

      <PreguntaRevision
        revision={revision}
        alCerrar={() => setRevision(null)}
        alGuardar={(r) => enviar(r.estado)}
        alAgregarEgreso={(r) => seguirCon(r.estado, { tipo: "agregar-egreso", egreso: r.egreso })}
        alSoltarEgreso={(r) => seguirCon(r.estado, { tipo: "cerrar-egreso" })}
      />
      {movil && slotAccion && createPortal(<BarraAccionCierre c={c} neto={calc.neto} />, slotAccion)}
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Pantalla
 * ------------------------------------------------------------------ */

/**
 * El encabezado, con las flechas para pasar de un dia a otro, no se desmonta al
 * cambiar de dia: el foco se queda en la flecha. `Dia` si empieza de nuevo cada
 * vez, y pone en el encabezado como va ("Sin guardar") por `slotEstado`.
 */
export default function CierreDia({ fecha, irAVentas }) {
  const { tamano, ahora } = useApp();
  const movil = tamano === "movil";
  const hoy = ahora.fecha;
  const [slotEstado, setSlotEstado] = useState(null);
  const ir = (dias) => navegar(rutaDia(sumarDias(fecha, dias), hoy));

  return (
    <>
      <div className="cierre-encabezado">
        <BotonIcono etiqueta="Día anterior" onClick={() => ir(-1)}><Iconos.Izquierda tam={20} /></BotonIcono>
        <h2>{movil ? diaMedio(fecha) : fechaLarga(fecha)}</h2>
        <BotonIcono etiqueta="Día siguiente" onClick={() => ir(1)} disabled={fecha >= hoy}><Iconos.Derecha tam={20} /></BotonIcono>
        <div className="cierre-estado">
          <span className="cierre-estado-dia" ref={setSlotEstado} />
          {fecha !== hoy && <a className="btn btn-enlace btn-chico" href="#/reportes/cierre">Ir a hoy</a>}
        </div>
      </div>
      <Dia key={fecha} {...{ fecha, hoy, movil, slotEstado, irAVentas }} />
    </>
  );
}
