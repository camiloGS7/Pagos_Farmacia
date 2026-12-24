/**
 * POST /api/aviso   Por aqui el lector de correos cuenta en que va, para que un
 *                   pago salga en pantalla sin esperar a la base (lib/lector.js).
 *
 * No la usa la app: solo el lector, y cada aviso viene firmado (lib/firma.js).
 */

const express = require("express");

const { firmaValida } = require("../lib/firma");

module.exports = function rutasAviso(lector, { clave }) {
  const router = express.Router();

  router.post(
    "/api/aviso",
    // Como texto y no como JSON: la firma es de las letras exactas que llegaron.
    express.text({ type: "application/json", limit: "64kb" }),
    (req, res) => {
      if (!firmaValida(clave, req.get("X-Firma"), req.body)) {
        res.status(401).json({ error: "Firma invalida." });
        return;
      }
      let mensaje = null;
      try {
        mensaje = JSON.parse(req.body);
      } catch {
        /* se contesta abajo */
      }
      if (!lector.recibir(mensaje)) {
        res.status(400).json({ error: "Aviso mal formado." });
        return;
      }
      res.status(204).end();
    }
  );

  return router;
};
