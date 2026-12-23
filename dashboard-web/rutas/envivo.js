/**
 * GET /api/en-vivo
 *
 * Una conexion que se queda abierta (Server-Sent Events) por la que el
 * servidor avisa apenas entra algo nuevo a la base, para que la app no tenga
 * que esperar su consulta de cada minuto.
 *
 * Por la conexion solo viaja una "marca" (los ultimos ids de cada tabla),
 * nunca datos de pagos: la app la compara con la que tenia y, si cambio, pide
 * lo de siempre. Asi una reconexion tampoco se pierde nada.
 *
 * El servidor pregunta por la marca una vez por segundo, una sola consulta
 * para todos los equipos, y SOLO mientras haya alguno conectado: sin nadie
 * mirando, Neon se puede dormir. Se vigila la base, y no se espera un aviso
 * del lector, para enterarse igual de lo que guarde cualquiera de los scripts.
 */

const express = require("express");

const CADA_MS = 1000;
const LATIDO_MS = 20000;
const MAX_CONEXIONES = 50;

const MARCA = `
  SELECT concat_ws('-',
    (SELECT COALESCE(MAX(id), 0) FROM transacciones),
    (SELECT COALESCE(MAX(id), 0) FROM ventas_tarjeta),
    (SELECT COALESCE(MAX(id), 0) FROM cierres_bold)) AS marca`;

module.exports = function rutasEnVivo(db, { cadaMs = CADA_MS, latidoMs = LATIDO_MS } = {}) {
  const router = express.Router();
  const conectados = new Set();
  let marca = null;
  let reloj = null;
  let fallando = false;

  const enviar = (res, evento, dato) => res.write(`event: ${evento}\ndata: ${dato}\n\n`);

  async function vigilar() {
    try {
      const nueva = (await db.query(MARCA)).rows[0].marca;
      fallando = false;
      if (nueva !== marca) {
        marca = nueva;
        conectados.forEach((res) => enviar(res, "marca", marca));
      }
    } catch (error) {
      // Una vez por caida, no una linea por segundo. La app sigue con su
      // consulta de cada minuto.
      if (!fallando) console.error("En vivo: no se pudo consultar la base.", error.message);
      fallando = true;
    }
    // Se programa al terminar, no con setInterval: si la base se demora, las
    // consultas no se acumulan.
    reloj = conectados.size ? setTimeout(vigilar, fallando ? cadaMs * 10 : cadaMs) : null;
    if (!reloj) marca = null;
  }

  router.get("/api/en-vivo", (req, res) => {
    if (conectados.size >= MAX_CONEXIONES) {
      res.status(503).json({ error: "Demasiadas conexiones." });
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      // Que ningun proxy intermedio junte los avisos antes de entregarlos.
      "X-Accel-Buffering": "no",
    });
    enviar(res, "latido", "");
    if (marca !== null) enviar(res, "marca", marca);

    const latido = setInterval(() => enviar(res, "latido", ""), latidoMs);
    conectados.add(res);
    if (!reloj) reloj = setTimeout(vigilar, 0);

    res.on("close", () => {
      clearInterval(latido);
      conectados.delete(res);
    });
  });

  return router;
};
