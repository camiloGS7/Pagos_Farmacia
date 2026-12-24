/**
 * GET /api/captura   Estado de la captura de pagos: cuando llego el ultimo.
 *
 * Los pagos los registran solos escuchar_pagos.py y procesar_pagos.py desde
 * el correo; el tablero solo los muestra.
 */

const express = require("express");

const { ahoraBogota, minutosDesde } = require("../lib/fechas");
const { ruta } = require("../lib/http");
const { APROBADA } = require("../lib/ventas");

module.exports = function rutasCaptura(db) {
  const router = express.Router();

  router.get(
    "/api/captura",
    ruta(async (_req, res) => {
      const { rows } = await db.query(`SELECT MAX(fecha_hora) AS fecha_hora FROM transacciones WHERE ${APROBADA}`);
      const ultimo = rows[0].fecha_hora;
      res.json({ ultimoPago: ultimo ? { fechaHora: ultimo, minutos: minutosDesde(ultimo, ahoraBogota()) } : null });
    })
  );

  return router;
};
