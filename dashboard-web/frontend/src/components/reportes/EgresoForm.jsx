/**
 * Formulario para agregar un egreso: en linea en escritorio, en hoja inferior
 * en el celular. Valida al presionar "Agregar" y avisa junto al campo.
 *
 * El egreso solo queda en el estado de la pantalla: se guarda en la base
 * junto con el cierre, nunca uno por uno mientras Gloria escribe.
 */

import { useId, useState } from "react";

import { BottomSheet, Button, CampoTexto, Formulario, MoneyInput, Segmented, useCerrarHoja, useErrorDeCampo } from "../ui/index.jsx";

const MEDIOS = [
  { valor: "efectivo", etiqueta: "Efectivo" },
  { valor: "transferencia", etiqueta: "Transferencia" },
];

function useFormulario(alAgregar) {
  const id = useId();
  const error = useErrorDeCampo();
  const [concepto, setConcepto] = useState("");
  const [monto, setMonto] = useState(null);
  const [medio, setMedio] = useState("efectivo");

  const agregar = () => {
    const limpio = concepto.trim();
    if (!limpio) return error.marcar(`${id}-c`, "Escribe qué se pagó.");
    if (!monto) return error.marcar(`${id}-m`, "Escribe el monto.");
    alAgregar({ concepto: limpio.slice(0, 80), monto, medio });
    setConcepto("");
    setMonto(null);
    setMedio("efectivo");
    return error.limpiar();
  };

  return {
    id, error, concepto, monto, medio, agregar, setMedio,
    setConcepto: (v) => { setConcepto(v); error.limpiar(); },
    setMonto: (v) => { setMonto(v); error.limpiar(); },
  };
}

function Campos({ f }) {
  return (
    <>
      <CampoTexto
        id={`${f.id}-c`}
        etiqueta="Qué se pagó"
        required
        maxLength={80}
        enterKeyHint="next"
        placeholder="Ej.: Helados, pago camión"
        valor={f.concepto}
        onCambio={f.setConcepto}
        error={f.error.de(`${f.id}-c`)}
        data-autofocus
      />
      <MoneyInput id={`${f.id}-m`} etiqueta="Monto" required valor={f.monto} onCambio={f.setMonto} error={f.error.de(`${f.id}-m`)} />
    </>
  );
}

export function EgresoEnLinea({ alAgregar, alCancelar }) {
  const f = useFormulario(alAgregar);
  return (
    <Formulario className="egreso-form" aria-label="Nuevo egreso" alEnviar={f.agregar}>
      <div className="egreso-form-campos">
        <Campos f={f} />
      </div>
      <div className="egreso-form-pie">
        <Segmented opciones={MEDIOS} valor={f.medio} onCambio={f.setMedio} etiqueta="Cómo se pagó" />
        <div className="egreso-form-botones">
          <Button variante="fantasma" onClick={alCancelar}>Cancelar</Button>
          <Button type="submit">Agregar</Button>
        </div>
      </div>
    </Formulario>
  );
}

function FormularioEnHoja({ alAgregar }) {
  const f = useFormulario(alAgregar);
  const cerrar = useCerrarHoja();
  return (
    <Formulario alEnviar={f.agregar}>
      <Campos f={f} />
      <Segmented opciones={MEDIOS} valor={f.medio} onCambio={f.setMedio} etiqueta="Cómo se pagó" ancho />
      <div className="hoja-botones">
        <Button variante="secundario" onClick={cerrar}>Cancelar</Button>
        <Button type="submit">Agregar egreso</Button>
      </div>
    </Formulario>
  );
}

export function EgresoEnHoja({ abierto, alAgregar, alCerrar }) {
  return (
    <BottomSheet abierto={abierto} alCerrar={alCerrar} titulo="Nuevo egreso">
      <FormularioEnHoja alAgregar={alAgregar} />
    </BottomSheet>
  );
}
