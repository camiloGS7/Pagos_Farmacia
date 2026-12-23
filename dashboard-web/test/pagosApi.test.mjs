import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const express = require("express");
const rutasPagos = require("../rutas/pagos");

/** Una base de mentira con lo justo que pregunta GET /api/pagos. */
function baseDe(filas) {
  return {
    async query(sql, valores) {
      if (sql.includes("SUM(monto)")) return { rows: [{ pagos: filas.length, total: filas.reduce((s, f) => s + f.monto, 0) }] };
      if (sql.includes("GROUP BY")) return { rows: [] };
      const limite = valores.at(-1);
      let lista = filas;
      if (sql.includes("(fecha_hora, id) <")) {
        const [fecha, id] = valores.slice(-3);
        lista = filas.filter((f) => f.fecha_hora < fecha || (f.fecha_hora === fecha && f.id < id));
      }
      return { rows: lista.slice(0, limite) };
    },
  };
}

async function montar(filas) {
  const app = express();
  app.use(rutasPagos(baseDe(filas)));
  app.use((error, _req, res, _next) => res.status(error.estado || error.status || 500).json({ error: error.message }));
  const servidor = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  return {
    pedir: async (cursor) => {
      const res = await fetch(`http://localhost:${servidor.address().port}/api/pagos?periodo=ayer&limite=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      return { estado: res.status, ...(await res.json()) };
    },
    cerrar: () => { servidor.closeAllConnections(); servidor.close(); },
  };
}

const fila = (id, hora) => ({ id, origen: id < 0 ? "datafono" : "breb", numero_transaccion: `T${id}`, monto: 1000, fecha_hora: `2026-12-21 ${hora}` });

test("ver mas pagos: llegan todos aunque una tanda acabe en una venta del datafono (id negativo)", async () => {
  // De a dos: la primera tanda termina en -7 y la segunda en -9.
  const filas = [fila(12, "18:00:00"), fila(-7, "17:00:00"), fila(11, "16:00:00"), fila(-9, "15:00:00"), fila(10, "14:00:00")];
  const s = await montar(filas);
  try {
    const vistos = [];
    let cursor;
    do {
      const tanda = await s.pedir(cursor);
      assert.equal(tanda.estado, 200, tanda.error);
      vistos.push(...tanda.pagos.map((p) => p.id));
      cursor = tanda.siguiente;
    } while (cursor);
    assert.deepEqual(vistos, filas.map((f) => f.id));
  } finally {
    s.cerrar();
  }
});

test("ver mas pagos: un cursor que no es nuestro se rechaza", async () => {
  const s = await montar([fila(1, "18:00:00")]);
  try {
    for (const malo of ["2026-12-21 17:00:00|1; DROP TABLE x", "2026-12-21 17:00:00|--5", "ayer|5"]) {
      assert.notEqual((await s.pedir(Buffer.from(malo).toString("base64url"))).estado, 200, malo);
    }
  } finally {
    s.cerrar();
  }
});
