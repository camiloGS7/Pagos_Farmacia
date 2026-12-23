/**
 * Ingresos del cierre: el Bre-B y el datafono llegan solos; el efectivo sale de
 * lo que Gloria escribe. En el celular el efectivo va primero, para que lo que
 * hay que llenar se vea sin bajar.
 */

import { tarjetaDe } from "../../lib/estadoCierre.js";
import { pesos, plural } from "../../lib/format.js";
import { faltanteDeCaja } from "../../lib/revisionCierre.js";
import { Button, Card, CabeceraCard, MoneyInput, Punto } from "../ui/index.jsx";

function Renglon({ color, nombre, nota, resalta, children }) {
  return (
    <div className="ingreso-fila">
      <Punto color={color} cuadrado />
      <div className="ingreso-textos">
        <span className="ingreso-nombre">{nombre}</span>
        {nota && <span className={"ingreso-nota" + (resalta ? " nota-aviso" : "")}>{nota}</span>}
      </div>
      {children}
    </div>
  );
}

function Efectivo({ estado, dispatch, datos, editable, calc, movil }) {
  const falta = editable && estado.contado !== null && faltanteDeCaja(estado, calc) > 0;
  const campo = (nombre) => ({
    id: nombre,
    valor: estado[nombre],
    onCambio: (valor) => dispatch({ tipo: "campo", campo: nombre, valor }),
  });
  // Mientras se llena, como sale la cuenta; ya guardado, con que numeros salio.
  const cuenta = !editable && (
    <>
      <span>Contado {pesos(estado.contado)}</span> <span>− base {pesos(estado.base)}</span>
      {calc.egresosEfectivo > 0 && <> <span>+ egresos en efectivo {pesos(calc.egresosEfectivo)}</span></>}
    </>
  );
  return (
    <div className="ingreso">
      <Renglon color="var(--m-efectivo)" nombre="Efectivo" nota={editable ? `Contado − base + egresos ${movil ? "" : "pagados "}en efectivo` : !movil && cuenta}>
        <span className="ingreso-monto num">{pesos(calc.ventaEfectivo)}</span>
      </Renglon>
      {movil && cuenta && <span className="ingreso-detalle num">{cuenta}</span>}
      {editable && (
        <div className="ingreso-campos">
          <MoneyInput etiqueta={movil ? "Base al abrir" : "Base de caja al abrir"} {...campo("base")} />
          <MoneyInput etiqueta={movil ? "Contado al cerrar" : "Efectivo contado al cerrar"} {...campo("contado")} />
        </div>
      )}
      {datos.fiados?.abonosEfectivo > 0 && (
        <span className="ingreso-detalle num">Incluye {pesos(datos.fiados.abonosEfectivo)} de abonos de fiados en efectivo.</span>
      )}
      {falta && (
        <span className="aviso aviso-warn aviso-chico" role="alert">
          Con esa base, lo contado no alcanza. Revisa los dos valores.
        </span>
      )}
    </div>
  );
}

/**
 * El datafono (Bold). Llega solo; Gloria solo lo toca si el numero no coincide
 * con el del aparato, y puede volver al de Bold con un toque.
 */
function Datafono({ estado, dispatch, datos, editable, movil }) {
  const bold = datos.tarjetaBold || { hayDatos: false, total: 0, cantidad: 0, faltan: 0 };
  const manual = estado.tarjetaManual;
  const valor = tarjetaDe(estado, datos);

  let nota;
  if (manual) nota = bold.hayDatos ? `Corregida a mano. Bold registró ${pesos(bold.total)}` : "Escrita a mano";
  else if (bold.hayDatos) nota = `${plural(bold.cantidad, "venta", "ventas")} en Bold${movil ? "" : ", con tarjeta o QR"}`;
  else nota = editable ? "Aún no llegan ventas del datáfono" : "Sin ventas del datáfono";

  const campo = editable && manual && (
    <MoneyInput
      id="tarjeta"
      etiqueta="Total del datáfono"
      ocultarEtiqueta
      valor={estado.tarjeta}
      onCambio={(v) => dispatch({ tipo: "campo", campo: "tarjeta", valor: v })}
      className="money-tarjeta"
      autoFocus
    />
  );

  return (
    <div className="ingreso">
      <Renglon color="var(--m-tarjeta)" nombre="Datáfono" nota={nota} resalta={manual && bold.hayDatos && valor !== bold.total}>
        {campo && !movil ? campo : <span className="ingreso-monto num">{pesos(valor)}</span>}
      </Renglon>
      {movil && campo}
      {editable && (
        <span className="ingreso-detalle">
          {manual ? (
            <Button variante="enlace" className="btn-chico" onClick={() => dispatch({ tipo: "tarjeta-de-bold" })}>
              {bold.hayDatos ? `Usar la de Bold (${pesos(bold.total)})` : "Quitar el valor escrito"}
            </Button>
          ) : (
            <Button variante="enlace" className="btn-chico" onClick={() => dispatch({ tipo: "tarjeta-a-mano", valor: valor || null })}>
              ¿No coincide con el datáfono? Corregir
            </Button>
          )}
        </span>
      )}
      {bold.faltan > 0 && (
        <span className="ingreso-detalle">
          Bold contó {plural(bold.cantidad, "venta", "ventas")} y {bold.comprobantes === 1 ? "llegó 1 comprobante" : `llegaron ${bold.comprobantes} comprobantes`}. El total ya las incluye todas.
        </span>
      )}
    </div>
  );
}

export function Ingresos({ estado, dispatch, datos, editable, calc, breb, movil }) {
  const comun = { estado, dispatch, datos, editable, movil };
  const efectivo = <Efectivo key="efectivo" {...comun} calc={calc} />;
  const solos = [
    <div key="breb" className="ingreso">
      <Renglon
        color="var(--b-breb)"
        nombre="Bre-B (QR)"
        nota={`${plural(editable ? datos.brebEnVivo.cantidad : datos.brebCantidad, "pago", "pagos")}${movil ? "" : ", llegan desde el correo"}`}
      >
        <span className="ingreso-monto num">{pesos(breb)}</span>
      </Renglon>
    </div>,
    <Datafono key="datafono" {...comun} />,
  ];
  return (
    <Card className="ingresos" aria-labelledby="ingresos-t">
      <CabeceraCard
        id="ingresos-t"
        nivel={3}
        titulo="Ingresos"
        subtitulo={editable ? "Escribe el efectivo; lo demás llega solo." : null}
      />
      {movil ? [efectivo, ...solos] : [...solos, efectivo]}
    </Card>
  );
}
