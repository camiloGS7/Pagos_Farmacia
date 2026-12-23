/**
 * Lo que la app necesita por estar instalada: registrar el service worker,
 * avisar cuando hay version nueva y saber si corre como app en un iPhone.
 */

const REVISAR_CADA_MS = 30 * 60000;

/**
 * Instalada en iPhone o iPad. `navigator.standalone` solo existe en Safari de
 * iOS, que es justo donde las descargas normales no sirven (ver descargar).
 */
export const esAppDeIphone = () => navigator.standalone === true;

const codigoActual = () => document.querySelector('script[type="module"][src]')?.getAttribute("src");

/** ¿El servidor ya sirve un codigo distinto al que esta corriendo aqui? */
async function hayCodigoNuevo() {
  try {
    const respuesta = await fetch("/", { cache: "no-store" });
    const actual = codigoActual();
    return respuesta.ok && Boolean(actual) && !(await respuesta.text()).includes(actual);
  } catch {
    return false;
  }
}

/**
 * Llama a `alHaberVersion` cuando se desplego algo nuevo mientras la app
 * estaba abierta. No recarga sola: Gloria puede estar escribiendo el cierre.
 */
export function registrarApp(alHaberVersion) {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return undefined;
  let registro = null;
  let ultima = Date.now();
  let avisado = false;

  const alCambiar = async () => {
    if (avisado || !(await hayCodigoNuevo())) return;
    avisado = true;
    alHaberVersion();
  };
  // La app instalada puede pasar dias abierta: se revisa al volver a ella y
  // cada media hora.
  const revisar = () => {
    if (document.hidden || Date.now() - ultima < 60000) return;
    ultima = Date.now();
    registro?.update().catch(() => {});
  };

  navigator.serviceWorker.addEventListener("controllerchange", alCambiar);
  document.addEventListener("visibilitychange", revisar);
  const reloj = setInterval(revisar, REVISAR_CADA_MS);
  navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .then((r) => { registro = r; })
    .catch(() => { /* sin service worker la app funciona igual, solo que con internet */ });

  return () => {
    navigator.serviceWorker.removeEventListener("controllerchange", alCambiar);
    document.removeEventListener("visibilitychange", revisar);
    clearInterval(reloj);
  };
}
