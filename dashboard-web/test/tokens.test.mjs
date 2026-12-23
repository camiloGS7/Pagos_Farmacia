/**
 * Pruebas de los tokens de estilos.css: que los colores se lean y que nadie
 * vuelva a escribir tamaños de letra sueltos.
 *
 *     npm test
 *
 * El contraste se calcula con la formula de WCAG 2.1: 4.5 a 1 para textos y
 * 3 a 1 para lo que hay que distinguir sin leer (bordes de campos, barras,
 * interruptores apagados).
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../frontend/src/estilos.css", import.meta.url), "utf8");

function tokens(selector) {
  const inicio = css.indexOf(`\n${selector} {`);
  assert.notEqual(inicio, -1, `falta ${selector} en estilos.css`);
  const cuerpo = css.slice(inicio, css.indexOf("\n}", inicio));
  return Object.fromEntries([...cuerpo.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function color(texto) {
  if (texto.startsWith("#")) return [1, 3, 5].map((i) => parseInt(texto.slice(i, i + 2), 16)).concat(1);
  const n = texto.match(/rgba?\(([^)]+)\)/)[1].split(",").map(Number);
  return [n[0], n[1], n[2], n[3] ?? 1];
}

/** Un color con transparencia puesto encima de otro opaco. */
const encima = (arriba, abajo) => [0, 1, 2].map((i) => arriba[i] * arriba[3] + abajo[i] * (1 - arriba[3])).concat(1);

function luminancia(c) {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(frente, fondo) {
  const [a, b] = [luminancia(encima(frente, fondo)), luminancia(fondo)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// [frente, fondo, minimo]. "tint>surface" es el tinte puesto sobre la tarjeta.
const PARES = [
  ...["bg", "surface", "raised"].flatMap((f) => ["text", "text-2", "muted", "subtle", "brand", "bad-fg"].map((t) => [t, f, 4.5])),
  ["muted", "seg", 4.5], ["text", "seg-on", 4.5],
  ["btn-text", "btn", 4.5], ["btn-text", "btn-hover", 4.5], ["btn-text", "btn-active", 4.5],
  ["surface", "bad-fg", 4.5], ["surface", "bad-hover", 4.5], ["surface", "bad-active", 4.5],
  ["brand", "brand-tint>surface", 4.5], ["ok-fg", "ok-bg>surface", 4.5], ["info-fg", "info-bg>surface", 4.5],
  ["warn-fg", "warn-bg>surface", 4.5], ["warn-fg", "warn-bg>bg", 4.5], ["bad-fg", "bad-bg>surface", 4.5],
  ...["hero-text", "hero-label", "hero-muted", "hero-accent", "hero-accent-text", "hero-bad", "hero-warn"].flatMap((t) => [[t, "hero", 4.5], [t, "seg-dark>hero", 4.5]]),
  ["toast-fg", "toast", 4.5], ["toast-muted", "toast", 4.5], ["tip-fg", "tip-bg", 4.5], ["tip-muted", "tip-bg", 4.5],
  ["side-text", "side", 4.5], ["side-muted", "side-card", 4.5], ["side-active", "side-active-bg>side", 4.5],
  // Lo que se distingue sin leer.
  ["campo", "surface", 3], ["campo", "raised", 3], ["campo", "bg", 3], ["switch-off", "surface", 3], ["btn", "surface", 3],
  ["hero-campo", "hero", 3],
];

for (const modo of [".t-claro", ".t-oscuro"]) {
  test(`${modo}: los colores alcanzan el contraste`, () => {
    const t = tokens(modo);
    const malos = [];
    for (const [frente, fondo, minimo] of PARES) {
      const capas = fondo.split(">").map((n) => color(t[n]));
      const base = capas.reduceRight((abajo, arriba) => (abajo ? encima(arriba, abajo) : arriba), null);
      const c = contraste(color(t[frente]), base);
      if (c < minimo) malos.push(`${frente} sobre ${fondo}: ${c.toFixed(2)} de ${minimo}`);
    }
    assert.deepEqual(malos, []);
  });

  test(`${modo}: las barras de dias pasados se distinguen (55 % de opacidad)`, () => {
    const t = tokens(modo);
    const [r, g, b] = color(t["hero-accent"]);
    assert.ok(contraste([r, g, b, 0.55], color(t.hero)) >= 3);
  });
}

test("los dos modos definen exactamente los mismos colores", () => {
  assert.deepEqual(Object.keys(tokens(".t-claro")).sort(), Object.keys(tokens(".t-oscuro")).sort());
});

test("todo tamaño de letra sale de la escala", () => {
  const sueltos = [...css.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]).filter((v) => !v.startsWith("var(--"));
  assert.deepEqual(sueltos, []);
});

test("el fondo de la primera pintada es el mismo del tema", () => {
  // index.html y useTema.js lo repiten porque corren antes que la hoja de estilos.
  const [claro, oscuro] = [tokens(".t-claro").bg, tokens(".t-oscuro").bg];
  for (const archivo of ["../frontend/index.html", "../frontend/src/hooks/useTema.js"]) {
    const texto = readFileSync(new URL(archivo, import.meta.url), "utf8");
    assert.ok(texto.includes(claro) && texto.includes(oscuro), `${archivo} no usa ${claro} y ${oscuro}`);
  }
});
