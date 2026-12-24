import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const { crearMemoria } = createRequire(import.meta.url)("../lib/memoria");

const UNA = "SELECT total FROM pagos WHERE dia = $1";

/** Una base de mentira que cuenta las consultas y contesta lo que valga `total` en ese momento. */
function montar(opciones = {}) {
  const base = {
    total: 1,
    vistas: [],
    async query(sql, valores) {
      base.vistas.push([sql, valores]);
      const { total } = base; // la foto se toma al preguntar, como en Postgres
      await base.espera;
      if (base.falla) throw new Error("caida de prueba");
      return { rows: [{ total, extra: { n: 1 } }], rowCount: 1 };
    },
  };
  const reloj = { ms: 0 };
  const db = crearMemoria(base, { ahora: () => reloj.ms, ...opciones });
  const total = async (dia = "hoy") => (await db.query(UNA, [dia])).rows[0].total;
  return { base, db, reloj, total };
}

test("memoria: la misma pregunta solo llega una vez a la base", async () => {
  const { base, db, total } = montar();
  assert.deepEqual(await Promise.all([total(), total(), total()]), [1, 1, 1], "tres pantallas a la vez");
  base.total = 2;
  assert.equal(await total(), 1);
  assert.equal(base.vistas.length, 1);
  await total("ayer");
  await db.query("SELECT otra cosa");
  assert.equal(base.vistas.length, 3, "otro dia u otra consulta si se preguntan");
});

test("memoria: cualquier escritura borra todo lo recordado, aunque falle", async () => {
  for (const sql of ["INSERT INTO t VALUES (1)", "  update t set a = 1", "DELETE FROM t", "WITH x AS (DELETE FROM t RETURNING *) SELECT * FROM x", "SELECT * FROM t FOR UPDATE"]) {
    const { base, db, total } = montar();
    await total();
    base.total = 2;
    await db.query(sql);
    assert.equal(await total(), 2, sql);
  }
  const { base, db, total } = montar();
  await total();
  base.falla = true;
  await assert.rejects(db.query("UPDATE t SET a = 1"));
  Object.assign(base, { falla: false, total: 2 });
  assert.equal(await total(), 2, "una escritura que fallo pudo alcanzar a guardarse");
});

test("memoria: una respuesta que venia en camino cuando algo cambio no se recuerda", async () => {
  const { base, db, total } = montar();
  let soltar;
  base.espera = new Promise((r) => { soltar = r; });
  const vieja = total();
  base.total = 2;
  db.olvidar(); // entro un pago mientras la base contestaba
  const nueva = total();
  soltar();
  assert.deepEqual([await vieja, await nueva, await total()], [1, 2, 2]);
});

test("memoria: a la media hora se vuelve a preguntar, todo junto", async () => {
  const { base, reloj, total } = montar({ vigenciaMs: 1000 });
  await total("hoy");
  reloj.ms = 900;
  await total("ayer");
  reloj.ms = 999;
  await total("hoy");
  assert.equal(base.vistas.length, 2);
  reloj.ms = 1000;
  await total("hoy");
  await total("ayer");
  assert.equal(base.vistas.length, 4, "la de ayer tambien, para despertar la base una sola vez");
  await total("hoy");
  assert.equal(base.vistas.length, 4);
});

test("memoria: si no se puede confiar, cada consulta va a la base", async () => {
  let vivo = false;
  const { base, total } = montar({ confiar: () => vivo });
  await total();
  await total();
  assert.equal(base.vistas.length, 2);
  vivo = true;
  base.total = 2;
  assert.equal(await total(), 2, "lo de antes no se recordo");
});

test("memoria: un error no se recuerda", async () => {
  const { base, total } = montar();
  base.falla = true;
  await assert.rejects(total(), /caida de prueba/);
  base.falla = false;
  assert.equal(await total(), 1);
});

test("memoria: cambiar las filas recibidas no cambia el recuerdo", async () => {
  const { db, total } = montar();
  const { rows } = await db.query(UNA, ["hoy"]);
  rows[0].total = 99;
  rows[0].extra.n = 99;
  rows.pop();
  assert.equal(await total(), 1);
  assert.deepEqual((await db.query(UNA, ["hoy"])).rows, [{ total: 1, extra: { n: 1 } }]);
});

test("memoria: no crece sin limite ni guarda listados enormes", async () => {
  const { base, total } = montar();
  for (let i = 0; i < 450; i += 1) await total(`dia ${i}`);
  assert.equal(base.vistas.length, 450);
  await total("dia 449");
  assert.equal(base.vistas.length, 450, "lo ultimo si esta");
  await total("dia 0");
  assert.equal(base.vistas.length, 451, "lo primero ya se solto");

  const grande = { veces: 0, async query() { this.veces += 1; return { rows: Array(1001).fill({}), rowCount: 1001 }; } };
  const db = crearMemoria(grande);
  await db.query("SELECT 1");
  await db.query("SELECT 1");
  assert.equal(grande.veces, 2);
});
