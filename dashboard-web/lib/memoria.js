/**
 * La memoria del servidor: recuerda lo que contesto la base para no volver a
 * preguntarle lo mismo mientras nada cambie.
 *
 * Por que hace falta: la app pide todo otra vez cada minuto. Si cada vuelta
 * llega hasta Neon, la base no se duerme mientras haya una pantalla abierta, y
 * el plan gratis se cobra por horas encendida.
 *
 * Solo se usa mientras se pueda confiar en ella (`confiar`): cuando el lector
 * de correos esta vivo y cuenta cada cosa que guarda (lib/lector.js). Si el
 * lector se calla, cada consulta va a la base como si esto no existiera.
 *
 * Que borra lo recordado, todo de una vez:
 *   - cualquier escritura: las que pasan por aqui, y las de enTransaccion y las
 *     del lector, que llaman a olvidar() desde server.js
 *   - media hora: asi se recoge lo que haya cambiado otro (el respaldo de
 *     GitHub, un arreglo a mano en la base). Se borra todo junto, y no cada
 *     consulta por su lado, para despertar a la base una sola vez.
 */

const VIGENCIA_MS = 30 * 60000;
const MAX_CONSULTAS = 200;
/** Un listado grande (el CSV de 90 dias) no vale la memoria que ocupa. */
const MAX_FILAS = 1000;

/** Ante la duda, no: un SELECT ... FOR UPDATE va directo a la base. */
const soloLee = (sql) => /^\s*(SELECT|WITH)\b/i.test(sql) && !/\b(INSERT|UPDATE|DELETE)\b/i.test(sql);

function crearMemoria(db, { confiar = () => true, ahora = Date.now, vigenciaMs = VIGENCIA_MS } = {}) {
  // Olvidar es estrenar mapa. Lo que la base todavia este contestando se queda
  // en el viejo: esa respuesta, que puede ser de antes del cambio, no la vuelve
  // a usar nadie, y si termina en error no borra la nueva.
  let recuerdos = new Map();
  let desde = 0;
  const olvidar = () => {
    recuerdos = new Map();
  };

  function preguntar(clave, sql, valores) {
    const mapa = recuerdos;
    if (!mapa.size) desde = ahora();
    const respuesta = db.query(sql, valores);
    // Se guarda la promesa, no el resultado: si tres pantallas preguntan lo
    // mismo a la vez, a la base le llega una sola consulta.
    mapa.set(clave, respuesta);
    respuesta.then(
      ({ rows }) => rows.length > MAX_FILAS && mapa.delete(clave),
      () => mapa.delete(clave)
    );
    return respuesta;
  }

  async function query(sql, valores) {
    if (!soloLee(sql)) {
      try {
        return await db.query(sql, valores);
      } finally {
        olvidar();
      }
    }
    if (!confiar()) return db.query(sql, valores);

    if (ahora() - desde >= vigenciaMs || recuerdos.size >= MAX_CONSULTAS) olvidar();
    const clave = JSON.stringify([sql, valores]);
    const { rows, rowCount } = await (recuerdos.get(clave) || preguntar(clave, sql, valores));
    // Una copia para cada quien: si una ruta cambia sus filas, no cambia el recuerdo.
    return { rows: structuredClone(rows), rowCount };
  }

  return { query, olvidar };
}

module.exports = { crearMemoria };
