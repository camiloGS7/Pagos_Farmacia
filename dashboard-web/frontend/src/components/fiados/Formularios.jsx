/**
 * Los formularios de fiados, todos en hoja (abajo en el celular, centrada en
 * pantallas grandes): anotar un fiado, registrar un abono, anular un
 * movimiento y corregir los datos de una persona.
 *
 * Al cerrar la hoja su formulario se desmonta: la proxima vez arranca limpio.
 * Si se cierra con algo a medio escribir, la hoja pregunta antes (Capas.jsx).
 */

import { useId, useMemo, useRef, useState } from "react";

import { mensajeDeGuardado } from "../../lib/api.js";
import { useAnotarMovimiento, useAnularMovimiento, useEditarDeudor } from "../../lib/consultas.js";
import { MEDIOS_ABONO, NOMBRE_MEDIO, clave, fechaBreve, telefonoBonito } from "../../lib/fiados.js";
import { pesos } from "../../lib/format.js";
import {
  BotonGuardar, BottomSheet, Button, CampoFecha, CampoTexto, Formulario, MensajeError, MoneyInput, Pill, Segmented,
  useCerrarHoja, useErrorDeCampo,
} from "../ui/index.jsx";
import { Iconos } from "../ui/Iconos.jsx";

/** Un celular colombiano o un fijo: 7 a 10 digitos. Vacio tambien vale. */
function telefonoValido(texto) {
  let digitos = texto.replace(/\D/g, "");
  if (digitos.length === 12 && digitos.startsWith("57")) digitos = digitos.slice(2);
  return digitos.length === 0 || (digitos.length >= 7 && digitos.length <= 10);
}

/**
 * Lo comun a las cuatro hojas: lo que no es culpa de un campo sale encima de
 * los botones, y "Cancelar" pregunta si hay algo escrito.
 */
function FormularioDeHoja({ alEnviar, mutacion, texto, hecho, peligro = false, errorGeneral, children }) {
  const cerrar = useCerrarHoja();
  return (
    <Formulario alEnviar={alEnviar}>
      {children}
      {errorGeneral && <MensajeError>{errorGeneral}</MensajeError>}
      <div className="hoja-botones">
        <Button variante="secundario" onClick={cerrar}>Cancelar</Button>
        <BotonGuardar type="submit" variante={peligro ? "peligro" : "primario"} mutacion={mutacion} hecho={hecho}>{texto}</BotonGuardar>
      </div>
    </Formulario>
  );
}

/* ------------------------------------------------------------------ *
 * Nuevo fiado
 * ------------------------------------------------------------------ */

function FormularioFiado({ deudor, deudores, hoy, alGuardar }) {
  const id = useId();
  const campos = { nombre: `${id}-n`, telefono: `${id}-t`, productos: `${id}-p`, monto: `${id}-m` };
  const anotar = useAnotarMovimiento();
  const error = useErrorDeCampo();
  const [elegido, setElegido] = useState(deudor || null);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [productos, setProductos] = useState("");
  const [monto, setMonto] = useState(null);
  const [fecha, setFecha] = useState(hoy);
  const campoProductos = useRef(null);

  const q = clave(nombre);
  const sugeridos = useMemo(
    () => (q ? deudores.filter((d) => clave(d.nombre).includes(q)).slice(0, 4) : []),
    [q, deudores]
  );
  // Si escribio el nombre completo de alguien que ya existe, es esa persona
  // aunque no la haya tocado en la lista.
  const exacto = useMemo(() => deudores.find((d) => clave(d.nombre) === q) || null, [q, deudores]);
  const esNueva = !elegido && !exacto && q.length >= 2;
  const cambiar = (fn) => (valor) => { fn(valor); error.limpiar(); };
  // Al escoger a la persona el cursor pasa solo a "Qué se llevó".
  const elegir = (d) => {
    setElegido(d);
    error.limpiar();
    setTimeout(() => campoProductos.current?.focus(), 0);
  };
  const cambiarPersona = () => {
    setElegido(null);
    setNombre("");
    setTimeout(() => document.getElementById(campos.nombre)?.focus(), 0);
  };

  const guardar = () => {
    const persona = elegido || exacto;
    if (!persona && q.length < 2) return error.marcar(campos.nombre, "Escribe a quién le fías.");
    if (!persona && !telefonoValido(telefono)) return error.marcar(campos.telefono, "El celular debe tener 10 dígitos.");
    if (!productos.trim()) return error.marcar(campos.productos, "Escribe qué se llevó.");
    if (!monto) return error.marcar(campos.monto, "Escribe cuánto vale lo que se llevó.");
    return anotar.mutate(
      {
        tipo: "fiado",
        monto,
        fecha,
        productos: productos.trim(),
        ...(persona
          ? { deudorId: persona.id }
          : { deudor: { nombre: nombre.trim(), telefono: telefono.trim() || null } }),
      },
      { onSuccess: alGuardar, onError: (e) => error.marcar(null, mensajeDeGuardado(e)) }
    );
  };

  return (
    <FormularioDeHoja alEnviar={guardar} mutacion={anotar} texto="Anotar fiado" hecho="Anotado" errorGeneral={error.general}>
      {elegido ? (
        <div>
          <span className="campo-etiqueta">A quién le fías</span>
          <div className="persona-elegida">
            <span className="persona-elegida-textos">
              <strong>{elegido.nombre}</strong>
              <span>{elegido.saldo > 0 ? `Debe ${pesos(elegido.saldo)}` : "Está al día"}</span>
            </span>
            {!deudor && <Button variante="enlace" onClick={cambiarPersona}>Cambiar</Button>}
          </div>
        </div>
      ) : (
        <div>
          <CampoTexto
            id={campos.nombre}
            etiqueta="A quién le fías"
            required
            maxLength={60}
            autoCapitalize="words"
            enterKeyHint="next"
            placeholder="Nombre de la persona"
            valor={nombre}
            onCambio={cambiar(setNombre)}
            error={error.de(campos.nombre)}
            nota={esNueva && !sugeridos.length ? "Persona nueva: quedará guardada en tu lista." : null}
            data-autofocus
          />
          {sugeridos.length > 0 && (
            <ul className="sugeridos" aria-label="Personas que ya están en tu lista">
              {sugeridos.map((d) => (
                <li key={d.id}>
                  <button type="button" className="sugerido" onClick={() => elegir(d)}>
                    <span className="sugerido-nombre">{d.nombre}</span>
                    <span className="sugerido-saldo num">{d.saldo > 0 ? `Debe ${pesos(d.saldo)}` : "Al día"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {sugeridos.length > 0 && !exacto && (
            <p className="campo-nota">Si ya está en tu lista, tócala. Si es alguien nuevo, termina de escribir su nombre.</p>
          )}
        </div>
      )}

      {esNueva && !sugeridos.length && (
        <CampoTexto
          id={campos.telefono}
          etiqueta="Celular (opcional, para recordarle por WhatsApp)"
          type="tel"
          inputMode="numeric"
          maxLength={16}
          placeholder="300 123 4567"
          valor={telefono}
          onCambio={cambiar(setTelefono)}
          error={error.de(campos.telefono)}
        />
      )}

      <CampoTexto
        ref={campoProductos}
        id={campos.productos}
        etiqueta="Qué se llevó"
        required
        varias
        rows={2}
        maxLength={300}
        enterKeyHint="next"
        placeholder="Ej.: 2 acetaminofén, 1 suero"
        valor={productos}
        onCambio={cambiar(setProductos)}
        error={error.de(campos.productos)}
        data-autofocus={elegido ? true : undefined}
      />

      <div className="campos-dos">
        <MoneyInput id={campos.monto} etiqueta="Cuánto vale" required valor={monto} onCambio={cambiar(setMonto)} error={error.de(campos.monto)} />
        <CampoFecha id={`${id}-f`} valor={fecha} onCambio={setFecha} hoy={hoy} />
      </div>
    </FormularioDeHoja>
  );
}

export function HojaFiado({ abierto, alCerrar, deudor = null, deudores = [], hoy, alGuardar }) {
  return (
    <BottomSheet abierto={abierto} alCerrar={alCerrar} titulo={deudor ? `Fiado para ${deudor.nombre}` : "Nuevo fiado"}>
      <FormularioFiado deudor={deudor} deudores={deudores} hoy={hoy} alGuardar={alGuardar} />
    </BottomSheet>
  );
}

/* ------------------------------------------------------------------ *
 * Abono
 * ------------------------------------------------------------------ */

function FormularioAbono({ deudor, hoy, alGuardar }) {
  const id = useId();
  const anotar = useAnotarMovimiento();
  const error = useErrorDeCampo();
  const [monto, setMonto] = useState(null);
  const [medio, setMedio] = useState("efectivo");
  const [fecha, setFecha] = useState(hoy);
  const [nota, setNota] = useState("");

  const cambiarMonto = (v) => { setMonto(v); error.limpiar(); };
  const queda = deudor.saldo - (monto || 0);
  const guardar = () => {
    if (!monto) return error.marcar(`${id}-m`, "Escribe cuánto abonó.");
    if (monto > deudor.saldo) return error.marcar(`${id}-m`, `Es más de lo que debe: sobran ${pesos(monto - deudor.saldo)}.`);
    return anotar.mutate(
      { tipo: "abono", deudorId: deudor.id, monto, medio, fecha, nota: nota.trim() || null },
      {
        onSuccess: alGuardar,
        onError: (e) =>
          e.codigo === "abono-mayor"
            ? error.marcar(`${id}-m`, `El abono es mayor que lo que debe (${pesos(e.cuerpo.saldo)}).`)
            : error.marcar(null, mensajeDeGuardado(e)),
      }
    );
  };

  return (
    <FormularioDeHoja alEnviar={guardar} mutacion={anotar} texto="Registrar abono" hecho="Registrado" errorGeneral={error.general}>
      <div className="abono-debe">
        <span>Debe</span>
        <strong className="num">{pesos(deudor.saldo)}</strong>
      </div>

      <div>
        <MoneyInput id={`${id}-m`} etiqueta="Cuánto abona" required valor={monto} onCambio={cambiarMonto} error={error.de(`${id}-m`)} grande data-autofocus />
        <div className="abono-atajos">
          <button type="button" className="chip" aria-pressed={monto === deudor.saldo} onClick={() => cambiarMonto(deudor.saldo)}>
            Paga todo · {pesos(deudor.saldo)}
          </button>
        </div>
      </div>

      <div>
        <span className="campo-etiqueta">Cómo pagó</span>
        <Segmented opciones={MEDIOS_ABONO} valor={medio} onCambio={setMedio} etiqueta="Cómo pagó" ancho />
      </div>

      <div className="campos-dos">
        <CampoFecha id={`${id}-f`} valor={fecha} onCambio={setFecha} hoy={hoy} />
        <CampoTexto id={`${id}-n`} etiqueta="Nota (opcional)" maxLength={200} placeholder="Ej.: lo trajo la hija" valor={nota} onCambio={setNota} />
      </div>

      {monto > 0 && !error.de(`${id}-m`) && (
        <p className={"abono-queda" + (queda < 0 ? " abono-queda-mal" : "")} aria-live="polite">
          {queda < 0
            ? `Es más de lo que debe: sobran ${pesos(-queda)}.`
            : queda === 0
              ? "Con este abono queda al día."
              : <>Queda debiendo <strong className="num">{pesos(queda)}</strong>.</>}
        </p>
      )}
    </FormularioDeHoja>
  );
}

export function HojaAbono({ abierto, alCerrar, deudor, hoy, alGuardar }) {
  return (
    <BottomSheet abierto={abierto} alCerrar={alCerrar} titulo={deudor ? `Abono de ${deudor.nombre}` : "Abono"}>
      {deudor && <FormularioAbono deudor={deudor} hoy={hoy} alGuardar={alGuardar} />}
    </BottomSheet>
  );
}

/* ------------------------------------------------------------------ *
 * Anular un movimiento
 * ------------------------------------------------------------------ */

function FormularioAnular({ movimiento, hoy, alGuardar }) {
  const id = useId();
  const anular = useAnularMovimiento();
  const error = useErrorDeCampo();
  const [motivo, setMotivo] = useState("");
  const esFiado = movimiento.tipo === "fiado";

  const guardar = () =>
    anular.mutate(
      { id: movimiento.id, motivo: motivo.trim() },
      {
        onSuccess: alGuardar,
        onError: (e) =>
          error.marcar(
            null,
            e.codigo === "tiene-abonos"
              ? "Este fiado ya tiene abonos encima. Anula primero el abono y después el fiado."
              : mensajeDeGuardado(e)
          ),
      }
    );

  return (
    <FormularioDeHoja alEnviar={guardar} mutacion={anular} texto={esFiado ? "Anular fiado" : "Anular abono"} hecho="Anulado" peligro errorGeneral={error.general}>
      <div className="anular-resumen">
        <span className="anular-resumen-textos">
          <strong>{esFiado ? movimiento.productos : `Abono · ${NOMBRE_MEDIO[movimiento.medio]}`}</strong>
          <span>{fechaBreve(movimiento.fecha, hoy)}</span>
        </span>
        <strong className="num">{pesos(movimiento.monto)}</strong>
      </div>
      <p className="hoja-texto">
        {esFiado ? "El fiado" : "El abono"} deja de contar en el saldo, pero no se borra: queda tachado en el historial con la fecha de hoy.
      </p>
      <CampoTexto id={`${id}-m`} etiqueta="Por qué se anula (opcional)" maxLength={200} placeholder="Ej.: se anotó dos veces" valor={motivo} onCambio={setMotivo} />
    </FormularioDeHoja>
  );
}

export function HojaAnular({ movimiento, hoy, alCerrar, alGuardar }) {
  return (
    <BottomSheet
      abierto={Boolean(movimiento)}
      alCerrar={alCerrar}
      titulo={movimiento?.tipo === "abono" ? "¿Anular este abono?" : "¿Anular este fiado?"}
      preguntar={false}
    >
      {movimiento && <FormularioAnular movimiento={movimiento} hoy={hoy} alGuardar={alGuardar} />}
    </BottomSheet>
  );
}

/* ------------------------------------------------------------------ *
 * Datos de la persona
 * ------------------------------------------------------------------ */

function FormularioDeudor({ deudor, alGuardar }) {
  const id = useId();
  const editar = useEditarDeudor();
  const error = useErrorDeCampo();
  const [nombre, setNombre] = useState(deudor.nombre);
  const [telefono, setTelefono] = useState(telefonoBonito(deudor.telefono));
  const [notas, setNotas] = useState(deudor.notas || "");
  const cambiar = (fn) => (valor) => { fn(valor); error.limpiar(); };

  const guardar = () => {
    if (nombre.trim().length < 2) return error.marcar(`${id}-n`, "Escribe el nombre de la persona.");
    if (!telefonoValido(telefono)) return error.marcar(`${id}-t`, "El celular debe tener 10 dígitos.");
    return editar.mutate(
      { id: deudor.id, nombre: nombre.trim(), telefono: telefono.trim() || null, notas: notas.trim() || null },
      {
        onSuccess: alGuardar,
        onError: (e) =>
          e.codigo === "nombre-repetido"
            ? error.marcar(`${id}-n`, "Ya tienes otra persona con ese nombre.")
            : error.marcar(null, mensajeDeGuardado(e)),
      }
    );
  };

  return (
    <FormularioDeHoja alEnviar={guardar} mutacion={editar} texto="Guardar" errorGeneral={error.general}>
      <CampoTexto id={`${id}-n`} etiqueta="Nombre" required maxLength={60} autoCapitalize="words"
        valor={nombre} onCambio={cambiar(setNombre)} error={error.de(`${id}-n`)} data-autofocus />
      <CampoTexto id={`${id}-t`} etiqueta="Celular (para recordarle por WhatsApp)" type="tel" inputMode="numeric" maxLength={16}
        placeholder="300 123 4567" valor={telefono} onCambio={cambiar(setTelefono)} error={error.de(`${id}-t`)} />
      <CampoTexto id={`${id}-o`} etiqueta="Nota (opcional)" maxLength={200}
        placeholder="Ej.: vive en el 302, paga los 15" valor={notas} onCambio={setNotas} />
    </FormularioDeHoja>
  );
}

export function HojaDeudor({ abierto, alCerrar, deudor, alGuardar }) {
  return (
    <BottomSheet abierto={abierto} alCerrar={alCerrar} titulo="Datos de la persona">
      {deudor && <FormularioDeudor deudor={deudor} alGuardar={alGuardar} />}
    </BottomSheet>
  );
}

/** La etiqueta de estado de una persona: al dia, debe o atrasada. */
export function PillDeuda({ deudor, chica = false }) {
  const clase = chica ? "pill-chica" : undefined;
  if (deudor.saldo <= 0) return <Pill tono="ok" className={clase}><Iconos.Check tam={12} />Al día</Pill>;
  // En la lista (chica) va corta para no comerse el nombre de la persona.
  if (deudor.atrasado) {
    return (
      <Pill tono="warn" className={clase} title={`${deudor.diasSinAbonar} días sin abonar`}>
        {deudor.diasSinAbonar} días{chica ? "" : " sin abonar"}
        {chica && <span className="sr-only"> sin abonar</span>}
      </Pill>
    );
  }
  return null;
}
