import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const express = require("express");
const { ahoraBogota, minutosDesde } = require("../lib/fechas");
const { crearLector } = require("../lib/lector");
const { calcularResumen } = require("../lib/resumen");
const rutasResumen = require("../rutas/resumen");

const fila = (id, numero, monto, fecha_hora, banco = "Nequi") => ({
  id, origen: id < 0 ? "datafono" : "breb", numero_transaccion: numero, monto, estado: "Aprobada", fecha_hora, pagador: `Cliente ${numero}`, banco, referencia: null, tarjeta: null,
});
const enCamino = (numero, monto, fecha_hora, banco) => ({ ...fila(null, numero, monto, fecha_hora, banco), origen: "breb" });

const ahora = { fecha: "2026-12-24", hora: "12:30:00" };
const deHoy = [
  fila(12, "M12", 5000, "2026-12-24 12:10:00"),
  fila(-3, "B3", 30000, "2026-12-24 11:00:00", "Datáfono"),
  fila(11, "M11", 30000, "2026-12-24 09:00:00", "Bancolombia"),
];
const deAyer = [
  { monto: 1000, fecha_hora: "2026-12-23 12:30:00" },
  { monto: 3000, fecha_hora: "2026-12-23 08:00:00" },
  { monto: 90000, fecha_hora: "2026-12-23 12:30:01" },
];
const ultimos = [...deHoy, fila(9, "M9", 90000, "2026-12-23 12:30:01"), fila(8, "M8", 1000, "2026-12-23 12:30:00")];
const base = { ahora, deHoy, deAyer, ultimos };

test("resumen: las cuentas del dia", () => {
  const r = calcularResumen(base);
  assert.deepEqual([r.total, r.pagos, r.promedio], [65000, 3, 21667]);
  assert.equal(r.masAlto.numero_transaccion, "B3", "entre dos iguales, el mas reciente");
  assert.deepEqual(r.ayerALaHora, { total: 4000, pagos: 2, promedio: 2000 }, "hasta esta misma hora, el segundo exacto incluido");
  assert.deepEqual([r.variacion.total, r.variacion.pagos], [15.25, 0.5]);
  assert.deepEqual(r.porBanco, [
    { banco: "Datáfono", total: 30000, pagos: 1 }, { banco: "Bancolombia", total: 30000, pagos: 1 }, { banco: "Nequi", total: 5000, pagos: 1 },
  ]);
  assert.deepEqual(r.ultimos.map((p) => p.numero_transaccion), ["M12", "B3", "M11", "M9", "M8"]);
  assert.deepEqual(r.ultimoPago, { fechaHora: "2026-12-24 12:10:00", minutos: 20 });
});

test("resumen: el pago en camino cuenta una sola vez, este o no en la base", () => {
  const nuevo = enCamino("M13", 48500, "2026-12-24 12:29:40");
  const antes = calcularResumen({ ...base, porGuardar: [nuevo] });
  assert.deepEqual([antes.total, antes.pagos, antes.masAlto.numero_transaccion], [113500, 4, "M13"]);
  assert.deepEqual(antes.porBanco[0], { banco: "Nequi", total: 53500, pagos: 2 });
  assert.deepEqual(antes.ultimos.map((p) => p.numero_transaccion), ["M13", "M12", "B3", "M11", "M9"]);
  assert.equal(antes.ultimoPago.minutos, 0);

  // Ya se guardo y el lector todavia no alcanza a contarlo: mismas cuentas, ahora con su id.
  const guardado = { ...nuevo, id: 13 };
  const despues = calcularResumen({ ...base, deHoy: [guardado, ...deHoy], ultimos: [guardado, ...ultimos].slice(0, 5), porGuardar: [nuevo] });
  assert.equal(despues.ultimos[0].id, 13);
  const sinId = (r) => JSON.stringify(r).replace(/"id":(null|13)/g, "");
  assert.equal(sinId(despues), sinId(antes));
});

test("resumen: en camino, pero de ayer o rechazado", () => {
  const deAnoche = enCamino("M10", 7000, "2026-12-23 23:59:59");
  const r = calcularResumen({ ...base, porGuardar: [deAnoche, { ...enCamino("M14", 99000, "2026-12-24 12:29:00"), estado: "Rechazada" }] });
  assert.deepEqual([r.total, r.pagos], [65000, 3]);
  assert.deepEqual(r.ultimos.map((p) => p.numero_transaccion), ["M12", "B3", "M11", "M10", "M9"]);
});

test("resumen: sin pagos no se inventa nada", () => {
  const r = calcularResumen({ ahora, deHoy: [], deAyer: [], ultimos: [] });
  assert.deepEqual(r, {
    total: 0, pagos: 0, promedio: 0, masAlto: null, ayerALaHora: { total: 0, pagos: 0, promedio: 0 },
    variacion: { total: null, pagos: null, promedio: null }, porBanco: [], ultimos: [], ultimoPago: null,
  });
});

test("minutosDesde: minutos completos, nunca negativos", () => {
  const casos = [["2026-12-24 12:29:01", 0], ["2026-12-24 12:29:00", 1], ["2026-12-23 12:30:00", 1440], ["2026-12-24 12:31:00", 0]];
  for (const [desde, minutos] of casos) assert.equal(minutosDesde(desde, ahora), minutos, desde);
});

test("GET /api/resumen/hoy: lo que esta por guardar solo sale si se pide", async () => {
  const hoy = ahoraBogota().fecha;
  const db = { async query(sql) {
    if (sql.includes("configuracion")) return { rows: [{ clave: "meta_diaria", valor: 200000 }] };
    if (sql.includes("cierres_caja")) return { rows: [] };
    return { rows: [] };
  } };
  const lector = crearLector();
  lector.recibir({ arranque: 1, turno: 1, guardados: 0, porGuardar: [{ numero: "M1", monto: 48500, estado: "Aprobada", fechaHora: `${hoy} 00:00:00`, pagador: "Cliente", banco: "Nequi" }] });
  const app = express();
  app.use(rutasResumen(db, { lector }));
  const servidor = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const pedir = async (extra) => (await fetch(`http://localhost:${servidor.address().port}/api/resumen/hoy${extra}`)).json();
  try {
    const normal = await pedir("");
    assert.deepEqual([normal.total, normal.ultimos.length, normal.masAlto, normal.ultimoPago], [0, 0, null, null]);
    const directo = await pedir("?porGuardar=1");
    assert.deepEqual([directo.fecha, directo.total, directo.meta, directo.cierreGuardado], [hoy, 48500, 200000, false]);
    assert.deepEqual(directo.ultimos, [{ id: null, origen: "breb", numero: "M1", monto: 48500, fechaHora: `${hoy} 00:00:00`, pagador: "Cliente", banco: "Nequi", referencia: "", tarjeta: null }]);
    assert.deepEqual(directo.masAlto, directo.ultimos[0]);
  } finally {
    servidor.closeAllConnections();
    servidor.close();
  }
});
