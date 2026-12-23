/**
 * Los ajustes se pintan apenas se tocan, antes de que conteste el servidor. Cuando
 * contesta, o cuando falla, se toca solo el ajuste de esa respuesta: si entre
 * tanto movieron otro, ese se queda como lo dejaron.
 */

export const conCambios = (config, cambios) => ({
  ...config,
  ...cambios,
  avisos: { ...config.avisos, ...cambios.avisos },
});

const tomar = (de, claves) => Object.fromEntries(Object.keys(claves).map((k) => [k, de[k]]));

/** Los mismos ajustes de `cambios`, con el valor que tienen en `config`. */
export const losDe = (config, { avisos = {}, ...otros }) => ({
  ...tomar(config, otros),
  avisos: tomar(config.avisos, avisos),
});
