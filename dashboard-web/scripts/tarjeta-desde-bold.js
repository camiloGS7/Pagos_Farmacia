/**
 * Pone en los cierres ya guardados la tarjeta que dice Bold.
 *
 * Antes de la migracion 003, Gloria escribia la tarjeta a mano y solia
 * redondearla ($104.000 cuando Bold decia $104.200). Desde la 003 la pantalla
 * y los reportes ya leen la tarjeta en vivo de Bold (v_ventas_diarias), asi que
 * esto solo deja el numero guardado igual al que se ve. No toca:
 *   * los cierres que Gloria corrigio a mano (tarjeta_editada = true);
 *   * los dias en que Bold no tiene nada (se queda lo que ella escribio).
 *
 * Tampoco sube la version del cierre: no es una edicion de Gloria, y subirla
 * haria aparecer "Editado" en todos esos dias.
 *
 *     node scripts/tarjeta-desde-bold.js            -> muestra que cambiaria
 *     node scripts/tarjeta-desde-bold.js --aplicar  -> lo cambia
 *     (con --prueba usa la base de prueba, igual que migrar.js)
 */

const { pool, enTransaccion, NOMBRE_VARIABLE } = require("../lib/db");

const APLICAR = process.argv.includes("--aplicar");

async function main() {
  console.log(`Base de datos: ${NOMBRE_VARIABLE}${APLICAR ? "" : "  (solo mirar; usa --aplicar para cambiar)"}`);

  const { rows } = await pool.query(
    `SELECT c.fecha, c.tarjeta_total AS antes, t.total AS bold
       FROM cierres_caja c
       JOIN v_tarjeta_diaria t ON t.fecha = c.fecha
      WHERE NOT c.tarjeta_editada AND c.tarjeta_total <> t.total
      ORDER BY c.fecha`
  );
  for (const f of rows) {
    console.log(`  ${f.fecha}  ${String(f.antes).padStart(9)}  ->  ${String(f.bold).padStart(9)}  (${f.bold - f.antes >= 0 ? "+" : ""}${f.bold - f.antes})`);
  }
  if (!rows.length) {
    console.log("Nada que cambiar.");
    return;
  }
  if (!APLICAR) {
    console.log(`${rows.length} cierre(s) cambiarian.`);
    return;
  }
  await enTransaccion(async (cliente) => {
    await cliente.query(
      `UPDATE cierres_caja c
          SET tarjeta_total = t.total
         FROM v_tarjeta_diaria t
        WHERE t.fecha = c.fecha AND NOT c.tarjeta_editada AND c.tarjeta_total <> t.total`
    );
  });
  console.log(`Listo: ${rows.length} cierre(s) con la tarjeta de Bold.`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
