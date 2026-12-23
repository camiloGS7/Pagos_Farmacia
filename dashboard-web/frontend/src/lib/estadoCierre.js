/**
 * El cierre mientras se llena, sin React: lo que hay en la pantalla, lo que se
 * manda al servidor y lo que se guarda en el equipo por si acaso.
 *
 * Con un reductor cada accion ("agregar egreso", "editar"...) es una transicion
 * con nombre, y las reglas de que se puede hacer en cada modo quedan en un solo
 * sitio en vez de regadas en diez useState que hay que sincronizar a mano. Como
 * no depende de React se prueba con node --test (test/estadoCierre.test.mjs).
 *
 * Modos: "borrador" (nunca guardado), "guardado" (solo lectura) y "editando"
 * (un cierre guardado que se esta corrigiendo).
 *
 * `origen` son los datos del servidor con que se lleno. Contra ellos se sabe si
 * hay algo sin guardar, y sobre esa version se guarda, no sobre la ultima que
 * llego: asi el servidor nota si otro equipo guardo entre tanto.
 */

let siguienteId = 1;
const conId = (e) => ({ ...e, id: siguienteId++ });
/** Solo lo que es del egreso; `id` y `nuevo` (recien puesto, para resaltarlo) son de la pantalla. */
const sinId = ({ concepto, monto, medio }) => ({ concepto, monto, medio });

const EGRESO_VACIO = { concepto: "", monto: null, medio: "efectivo" };

export const versionDe = (datos) => (datos.guardado ? datos.version : null);

export function desdeServidor(datos) {
  return {
    origen: datos,
    modo: datos.guardado ? "guardado" : "borrador",
    tarjetaManual: Boolean(datos.tarjetaEditada),
    tarjeta: datos.tarjetaEditada ? datos.tarjetaTotal : null,
    base: datos.baseInicial || null,
    contado: datos.guardado ? datos.efectivoContado : null,
    egresos: datos.egresos.map(conId),
    // El egreso que se esta escribiendo; null = formulario cerrado.
    egreso: null,
  };
}

/** Lo escrito en este equipo, puesto sobre lo que tiene hoy el servidor. */
function desdeBorrador(borrador, datos) {
  return {
    origen: datos,
    modo: datos.guardado ? "editando" : "borrador",
    tarjetaManual: Boolean(borrador.tarjetaManual),
    tarjeta: borrador.tarjeta ?? null,
    base: borrador.base ?? null,
    contado: borrador.contado ?? null,
    egresos: borrador.egresos.map(conId),
    egreso: borrador.egreso ?? null,
  };
}

export function reductor(estado, accion) {
  switch (accion.tipo) {
    case "cargar":
      return desdeServidor(accion.datos);
    case "recuperar":
      return desdeBorrador(accion.borrador, accion.datos);
    case "campo":
      return { ...estado, [accion.campo]: accion.valor };
    case "tarjeta-a-mano":
      return { ...estado, tarjetaManual: true, tarjeta: accion.valor };
    case "tarjeta-de-bold":
      return { ...estado, tarjetaManual: false, tarjeta: null };
    case "editar":
      return { ...estado, modo: "editando" };
    case "abrir-egreso":
      return { ...estado, egreso: EGRESO_VACIO };
    case "escribir-egreso":
      return estado.egreso ? { ...estado, egreso: { ...estado.egreso, ...accion.cambio } } : estado;
    case "cerrar-egreso":
      return { ...estado, egreso: null };
    case "agregar-egreso":
      // `seguir`: el formulario queda abierto y limpio para el siguiente.
      return {
        ...estado,
        egresos: [...estado.egresos, conId({ ...accion.egreso, nuevo: true })],
        egreso: accion.seguir ? EGRESO_VACIO : null,
      };
    case "quitar-egreso":
      return { ...estado, egresos: estado.egresos.filter((e) => e.id !== accion.id) };
    case "devolver-egreso": {
      // "Deshacer": vuelve al mismo puesto de la lista.
      if (estado.modo === "guardado") return estado;
      const egresos = [...estado.egresos];
      egresos.splice(accion.indice, 0, { ...accion.egreso, nuevo: true });
      return { ...estado, egresos };
    }
    default:
      return estado;
  }
}

/** Lo que Gloria escribio, sin ids locales, para comparar y para enviar. */
export function cuerpo(estado) {
  return {
    // null = la de Bold (automatica); un numero = corregida a mano.
    tarjetaTotal: estado.tarjetaManual ? estado.tarjeta || 0 : null,
    baseInicial: estado.base || 0,
    efectivoContado: estado.contado || 0,
    egresos: estado.egresos.map(sinId),
  };
}

/** La tarjeta que cuenta: la escrita a mano o la de Bold. */
export const tarjetaDe = (estado, datos) => (estado.tarjetaManual ? estado.tarjeta || 0 : datos.tarjetaAuto);

/** Hay algo en el formulario de egresos que todavia no esta en la lista. */
export const egresoEscrito = ({ egreso }) => Boolean(egreso && (egreso.concepto.trim() || egreso.monto));

/** Si hay algo escrito que el servidor no tiene. */
export function hayCambios(estado) {
  if (estado.modo === "guardado") return false;
  return egresoEscrito(estado) || JSON.stringify(cuerpo(estado)) !== JSON.stringify(cuerpo(desdeServidor(estado.origen)));
}

/**
 * Si nadie lo esta llenando: entonces puede seguir a lo que llegue del servidor
 * (la base sugerida, un cierre hecho desde otro equipo) sin quitarle nada a nadie.
 */
export const enReposo = (estado) =>
  estado.modo === "guardado" || (estado.modo === "borrador" && !estado.egreso && !hayCambios(estado));

/** Lo que se guarda en el equipo (lib/borrador.js). */
export function aBorrador(estado) {
  const { origen, tarjetaManual, tarjeta, base, contado, egresos } = estado;
  return {
    version: versionDe(origen), tarjetaManual, tarjeta, base, contado,
    egresos: egresos.map(sinId),
    egreso: egresoEscrito(estado) ? estado.egreso : null,
  };
}
