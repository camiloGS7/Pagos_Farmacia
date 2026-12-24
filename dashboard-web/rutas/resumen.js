/**
 * GET /api/resumen/hoy
 *
 * Todo lo que la pantalla de Resumen muestra de hoy, en una sola respuesta:
 * total, numero de pagos, promedio, pago mas alto, variaciones frente a ayer a
 * esta misma hora, meta, desglose por banco y los ultimos 5 pagos. Las cuentas
 * estan en lib/resumen.js.
 *
 * Cuenta Bre-B y datafono juntos (vista v_pagos): la meta diaria es de lo que
 * vende la farmacia, no de un solo medio. El efectivo no entra porque solo se
 * conoce al cerrar la caja.
 *
 * Con ?porGuardar=1 entran tambien los pagos que el lector ya leyo y todavia no
 * estan en la base (lib/lector.js). Salen sin id, asi que solo los pide la app
 * que reconoce los pagos por numero: una abierta desde antes de este cambio
 * contaria el mismo pago como nuevo dos veces.
 */

const express = require("express");

const { ahoraBogota, sumarDias } = require("../lib/fechas");
const { ruta } = require("../lib/http");
const { APROBADA } = require("../lib/ventas");
const { leerConfiguracion } = require("../lib/configuracion");
const { CUANTOS_ULTIMOS, calcularResumen } = require("../lib/resumen");
const { COLUMNAS, filaPago } = require("./pagos");

async function cierreDeHoyGuardado(db, hoy) {
  try {
    const { rows } = await db.query("SELECT 1 FROM cierres_caja WHERE fecha = $1", [hoy]);
    return rows.length > 0;
  } catch (error) {
    if (error.code === "42P01") return false;
    throw error;
  }
}

module.exports = function rutasResumen(db, { lector = null } = {}) {
  const router = express.Router();

  router.get(
    "/api/resumen/hoy",
    ruta(async (req, res) => {
      const ahora = ahoraBogota();
      const hoy = ahora.fecha;
      // Antes de preguntarle a la base, no despues: si el pago se guarda
      // mientras ella contesta, aqui sigue estando y no parpadea en la pantalla.
      const porGuardar = req.query.porGuardar === "1" && lector ? lector.porGuardar() : [];

      const [deHoy, deAyer, ultimos, config, cierreGuardado] = await Promise.all([
        db.query(
          `SELECT ${COLUMNAS}
             FROM v_pagos
            WHERE ${APROBADA} AND fecha_hora >= $1::date AND fecha_hora < $1::date + 1
            ORDER BY fecha_hora DESC, id DESC`,
          [hoy]
        ),
        db.query(
          `SELECT monto, fecha_hora
             FROM v_pagos
            WHERE ${APROBADA} AND fecha_hora >= $1::date AND fecha_hora < $1::date + 1`,
          [sumarDias(hoy, -1)]
        ),
        db.query(
          `SELECT ${COLUMNAS}
             FROM v_pagos WHERE ${APROBADA}
            ORDER BY fecha_hora DESC, id DESC LIMIT ${CUANTOS_ULTIMOS}`
        ),
        leerConfiguracion(db),
        cierreDeHoyGuardado(db, hoy),
      ]);

      const cuentas = calcularResumen({
        ahora,
        deHoy: deHoy.rows,
        deAyer: deAyer.rows,
        ultimos: ultimos.rows,
        porGuardar,
      });
      res.json({
        fecha: hoy,
        hora: ahora.hora,
        ...cuentas,
        masAlto: cuentas.masAlto && filaPago(cuentas.masAlto),
        ultimos: cuentas.ultimos.map(filaPago),
        meta: Number(config.meta_diaria) || 0,
        cierreGuardado,
      });
    })
  );

  return router;
};
