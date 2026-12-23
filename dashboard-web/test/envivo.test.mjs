import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const express = require("express");
const rutasEnVivo = require("../rutas/envivo");

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function montar(db) {
  const app = express();
  app.use(rutasEnVivo(db, { cadaMs: 10, latidoMs: 30 }));
  const servidor = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const abrir = async () => {
    const control = new AbortController();
    const res = await fetch(`http://localhost:${servidor.address().port}/api/en-vivo`, { signal: control.signal });
    const c = { texto: "", tipo: res.headers.get("content-type"), cerrar: () => control.abort() };
    (async () => { try { for await (const t of res.body) c.texto += Buffer.from(t); } catch { /* cerrada */ } })();
    return c;
  };
  return { abrir, cerrar: () => { servidor.closeAllConnections(); servidor.close(); } };
}

test("en vivo: avisa a todos cuando cambia la marca y deja de consultar sin nadie conectado", async () => {
  const db = { marca: "1-1-1", consultas: 0, async query() { this.consultas++; return { rows: [{ marca: this.marca }] }; } };
  const s = await montar(db);
  await espera(40);
  assert.equal(db.consultas, 0, "sin equipos conectados no se consulta");

  const a = await s.abrir();
  const b = await s.abrir();
  await espera(60);
  assert.equal(a.tipo, "text/event-stream");
  db.marca = "2-1-1";
  await espera(60);
  for (const c of [a, b]) {
    assert.deepEqual([...c.texto.matchAll(/event: marca\ndata: (.*)/g)].map((m) => m[1]), ["1-1-1", "2-1-1"]);
    assert.match(c.texto, /event: latido/);
  }

  a.cerrar(); b.cerrar();
  await espera(60);
  const quietas = db.consultas;
  await espera(60);
  assert.equal(db.consultas, quietas, "al irse todos se deja de consultar");

  // Vuelve a arrancar con el siguiente que llegue.
  const c = await s.abrir();
  await espera(60);
  assert.match(c.texto, /data: 2-1-1/);
  c.cerrar(); s.cerrar();
});

test("en vivo: sobrevive a una caida de la base", async () => {
  const db = { falla: true, async query() { if (this.falla) throw new Error("caida de prueba"); return { rows: [{ marca: "5-5-5" }] }; } };
  const s = await montar(db);
  const a = await s.abrir();
  await espera(50);
  db.falla = false;
  await espera(200);
  assert.match(a.texto, /data: 5-5-5/);
  a.cerrar(); s.cerrar();
});
