/**
 * Las cuentas del Resumen, a partir de los pagos de hoy y de ayer.
 *
 * Antes las hacia la base (SUM, COUNT, GROUP BY). Se hacen aqui por dos razones:
 *   - "Ayer a esta hora" cambia cada segundo: con los pagos en la mano se
 *     vuelve a calcular sin despertar a la base.
 *   - Un pago que el lector acaba de leer entra a la cuenta antes de quedar
 *     guardado. Como se compara por numero de transaccion, el mismo pago nunca
 *     se suma dos veces, este en la base, en camino o en las dos partes.
 */

const { minutosDesde, sumarDias } = require("./fechas");

/** Los que muestra el Resumen debajo del total. */
const CUANTOS_ULTIMOS = 5;

/**
 * Variacion relativa como fraccion (0.12 = +12 %). null cuando no hay contra
 * que comparar: un "+100 %" frente a cero no significa nada.
 */
function variacion(actual, anterior) {
  if (!anterior) return null;
  return (actual - anterior) / anterior;
}

/** Junta listas de pagos, cada uno una vez, el mas reciente primero (el que aun no tiene id es el mas nuevo). */
function juntar(...listas) {
  const porNumero = new Map();
  for (const f of listas.flat()) if (!porNumero.has(f.numero_transaccion)) porNumero.set(f.numero_transaccion, f);
  const id = (f) => f.id ?? Number.MAX_SAFE_INTEGER;
  return [...porNumero.values()].sort((a, b) =>
    a.fecha_hora === b.fecha_hora ? id(b) - id(a) : a.fecha_hora < b.fecha_hora ? 1 : -1
  );
}

function porBanco(pagos) {
  const bancos = new Map();
  for (const { banco, monto } of pagos) {
    const b = bancos.get(banco || "") || { banco: banco || "", total: 0, pagos: 0 };
    bancos.set(b.banco, { ...b, total: b.total + monto, pagos: b.pagos + 1 });
  }
  return [...bancos.values()].sort((a, b) => b.total - a.total);
}

const sumar = (pagos) => pagos.reduce((total, p) => total + p.monto, 0);
const promediar = (total, cuantos) => (cuantos ? Math.round(total / cuantos) : 0);

/**
 *   ahora       { fecha, hora } de Bogota
 *   deHoy       los aprobados de hoy (filas de v_pagos)
 *   deAyer      los aprobados de ayer: basta { monto, fecha_hora }
 *   ultimos     los mas recientes sean del dia que sean: a primera hora, los de ayer
 *   porGuardar  los que el lector leyo y todavia no estan en la base (lib/lector.js)
 *
 * masAlto y ultimos salen como filas; la ruta les da el formato de la API.
 */
function calcularResumen({ ahora, deHoy, deAyer, ultimos, porGuardar = [] }) {
  const enCamino = porGuardar.filter((p) => p.estado === "Aprobada");
  const pagosHoy = juntar(deHoy, enCamino.filter((p) => p.fecha_hora.startsWith(ahora.fecha)));
  const recientes = juntar(ultimos, deHoy, enCamino).slice(0, CUANTOS_ULTIMOS);

  // "Ayer a esta hora": de la medianoche de ayer hasta la misma hora de hoy.
  // Comparar contra el dia completo de ayer haria ver mal cualquier mañana.
  const corte = `${sumarDias(ahora.fecha, -1)} ${ahora.hora}`;
  const ayerALaHora = deAyer.filter((p) => p.fecha_hora <= corte);

  const [total, totalAyer] = [sumar(pagosHoy), sumar(ayerALaHora)];
  const [cuantos, cuantosAyer] = [pagosHoy.length, ayerALaHora.length];
  const [promedio, promedioAyer] = [promediar(total, cuantos), promediar(totalAyer, cuantosAyer)];

  return {
    total,
    pagos: cuantos,
    promedio,
    // Entre dos del mismo monto, el mas reciente: por eso solo cambia si es mayor.
    masAlto: pagosHoy.reduce((mayor, p) => (!mayor || p.monto > mayor.monto ? p : mayor), null),
    ayerALaHora: { total: totalAyer, pagos: cuantosAyer, promedio: promedioAyer },
    variacion: {
      total: variacion(total, totalAyer),
      pagos: variacion(cuantos, cuantosAyer),
      promedio: variacion(promedio, promedioAyer),
    },
    porBanco: porBanco(pagosHoy),
    ultimos: recientes,
    ultimoPago: recientes.length
      ? { fechaHora: recientes[0].fecha_hora, minutos: minutosDesde(recientes[0].fecha_hora, ahora) }
      : null,
  };
}

module.exports = { calcularResumen, CUANTOS_ULTIMOS };
