/**
 * Egresos del cierre: la lista y el formulario para agregar (en linea en el
 * computador, en una hoja en el celular).
 *
 * Lo que se escribe vive en el estado del cierre (lib/estadoCierre.js), no
 * aqui: asi entra al borrador del equipo y, al guardar, se sabe si quedo algo
 * sin agregar. A la base llega junto con el cierre, nunca uno por uno.
 */

import { flushSync } from "react-dom";

import { egresoEscrito } from "../../lib/estadoCierre.js";
import { pesos, plural, porMedio } from "../../lib/format.js";
import {
  BotonIcono, BottomSheet, Button, Card, CabeceraCard, CampoTexto, Formulario, MoneyInput, Segmented, useCerrarHoja, useErrorDeCampo,
} from "../ui/index.jsx";
import { Iconos } from "../ui/Iconos.jsx";

/** Fijos, para poder llevar el cursor alla desde otra parte de la pantalla. */
export const ID_CONCEPTO = "egreso-concepto";
export const ID_MONTO = "egreso-monto";

/** El mismo tope del servidor (lib/cierre.js). */
const MAX_EGRESOS = 50;

const MEDIOS = [
  { valor: "efectivo", etiqueta: "Efectivo" },
  { valor: "transferencia", etiqueta: "Transferencia" },
];
const MEDIO = Object.fromEntries(MEDIOS.map((m) => [m.valor, m.etiqueta]));

function Campos({ egreso, alEscribir, alAgregar, ancho, children, ...resto }) {
  const error = useErrorDeCampo();
  const escribir = (cambio) => {
    error.limpiar();
    alEscribir(cambio);
  };
  const agregar = () => {
    const concepto = egreso.concepto.trim();
    if (!concepto) return error.marcar(ID_CONCEPTO, "Escribe qué se pagó.");
    if (!egreso.monto) return error.marcar(ID_MONTO, "Escribe el monto.");
    error.limpiar();
    return alAgregar({ ...egreso, concepto });
  };
  return (
    <Formulario alEnviar={agregar} aria-label="Nuevo egreso" {...resto}>
      <div className="egreso-form-campos">
        <CampoTexto
          id={ID_CONCEPTO}
          etiqueta="Qué se pagó"
          required
          maxLength={80}
          enterKeyHint="next"
          placeholder="Ej.: Helados, pago camión"
          valor={egreso.concepto}
          onCambio={(concepto) => escribir({ concepto })}
          error={error.de(ID_CONCEPTO)}
          data-autofocus
        />
        <MoneyInput id={ID_MONTO} etiqueta="Monto" required valor={egreso.monto} onCambio={(monto) => escribir({ monto })} error={error.de(ID_MONTO)} />
      </div>
      <div className="egreso-form-pie">
        <Segmented opciones={MEDIOS} valor={egreso.medio} onCambio={(medio) => escribir({ medio })} etiqueta="Cómo se pagó" ancho={ancho} />
        {children}
      </div>
    </Formulario>
  );
}

function BotonesDeHoja() {
  const cerrar = useCerrarHoja();
  return (
    <div className="hoja-botones">
      <Button variante="secundario" onClick={cerrar}>Cancelar</Button>
      <Button type="submit">Agregar egreso</Button>
    </div>
  );
}

export function Egresos({ estado, dispatch, editable, calc, movil, alQuitar }) {
  const { egresos, egreso } = estado;
  const n = egresos.length;
  const cabeOtro = editable && n < MAX_EGRESOS;
  const escrito = egresoEscrito(estado);

  const cursorEnConcepto = () => document.getElementById(ID_CONCEPTO)?.focus();
  const abrir = () => {
    // flushSync: el campo tiene que existir ya, para dejar el cursor adentro.
    flushSync(() => dispatch({ tipo: "abrir-egreso" }));
    if (!movil) cursorEnConcepto();
  };
  const cerrar = () => dispatch({ tipo: "cerrar-egreso" });
  const formulario = egreso && {
    egreso,
    alEscribir: (cambio) => dispatch({ tipo: "escribir-egreso", cambio }),
    // En el computador el formulario sigue abierto, listo para el siguiente.
    alAgregar: (nuevo) => {
      dispatch({ tipo: "agregar-egreso", egreso: nuevo, seguir: !movil });
      if (!movil) cursorEnConcepto();
    },
  };

  return (
    <Card className="egresos-card" aria-labelledby="egresos-t">
      <CabeceraCard
        id="egresos-t"
        nivel={3}
        titulo="Egresos"
        subtitulo={n ? plural(n, "egreso", "egresos") : editable ? "Lo que se pagó ese día." : null}
      >
        {cabeOtro && (movil || !egreso) && (
          <Button variante="secundario" icono={<Iconos.Mas />} onClick={abrir}>{movil ? "Agregar" : "Agregar egreso"}</Button>
        )}
      </CabeceraCard>

      {cabeOtro && !movil && egreso && (
        <Campos {...formulario} className="egreso-form">
          <div className="egreso-form-botones">
            <Button variante="fantasma" onClick={cerrar}>{escrito ? "Cancelar" : "Cerrar"}</Button>
            <Button type="submit">Agregar</Button>
          </div>
        </Campos>
      )}

      {n === 0 ? (
        <p className="egresos-vacio">Sin egresos.</p>
      ) : (
        <ul>
          {egresos.map((e, i) => (
            <li key={e.id} className={"egreso" + (e.nuevo ? " egreso-nuevo" : "")}>
              <span className="egreso-textos">
                <span className="egreso-concepto">{e.concepto}</span>
                {movil && <span className="egreso-medio-movil">{MEDIO[e.medio]}</span>}
              </span>
              {!movil && <span className="egreso-medio">{MEDIO[e.medio]}</span>}
              <span className="egreso-monto num">{pesos(e.monto)}</span>
              {editable && (
                <BotonIcono etiqueta={`Quitar ${e.concepto}`} onClick={() => alQuitar(e, i)}>
                  <Iconos.Cerrar />
                </BotonIcono>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="egresos-pie">
        <span className="egresos-pie-total">
          Total egresos <strong className="num">{pesos(calc.egresosTotal)}</strong>
        </span>
        {n > 0 && (
          <span className="egresos-pie-split num">
            {calc.egresosEfectivo > 0 && calc.egresosTransferencia > 0 ? "" : "Todo "}{porMedio(calc.egresosEfectivo, calc.egresosTransferencia)}
          </span>
        )}
      </div>

      {movil && (
        <BottomSheet abierto={Boolean(editable && egreso)} alCerrar={cerrar} titulo="Nuevo egreso" escrito={escrito}>
          {egreso && <Campos {...formulario} ancho><BotonesDeHoja /></Campos>}
        </BottomSheet>
      )}
    </Card>
  );
}
