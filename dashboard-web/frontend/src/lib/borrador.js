/**
 * El cierre a medio llenar, guardado en este equipo con cada cambio: no se
 * pierde al mirar otra seccion, al pasar la medianoche ni si el telefono cierra
 * la app. No va a la base de datos: existe solo donde se escribio y se borra
 * al guardar el cierre.
 */

const clave = (fecha) => `cierre-borrador:${fecha}`;

/** Sin la hora, para saber si de verdad cambio algo. */
const contenido = (b) => JSON.stringify({ ...b, cuando: null });

export function leerBorrador(fecha, almacen = globalThis.localStorage) {
  try {
    const b = JSON.parse(almacen.getItem(clave(fecha)));
    return b && Array.isArray(b.egresos) ? b : null;
  } catch {
    return null; // sin almacenamiento, o alguien lo daño
  }
}

/**
 * Devuelve si quedo guardado. Si no se pudo (navegacion privada, sin espacio)
 * la pantalla avisa antes de salir.
 */
export function guardarBorrador(fecha, borrador, { cuando = new Date().toISOString(), almacen = globalThis.localStorage } = {}) {
  try {
    const previo = leerBorrador(fecha, almacen);
    // Lo mismo de antes conserva su hora: es la de la ultima vez que se escribio.
    if (previo && contenido(previo) === contenido(borrador)) return true;
    almacen.setItem(clave(fecha), JSON.stringify({ ...borrador, cuando }));
    return true;
  } catch {
    return false;
  }
}

export function borrarBorrador(fecha, almacen = globalThis.localStorage) {
  try {
    almacen.removeItem(clave(fecha));
  } catch {
    /* no habia donde guardarlo */
  }
}
