/**
 * Todo lo que habla con la API.
 *
 * Las rutas son relativas (`/api/...`): en desarrollo el proxy de Vite las
 * reenvia al backend, y en produccion Express sirve la pagina y la API desde
 * el mismo dominio.
 */

import { anotarConexion } from "./conexion.js";
import { esAppDeIphone } from "./pwa.js";

export class ErrorApi extends Error {
  constructor(estado, cuerpo) {
    super(cuerpo?.error || `Error ${estado}`);
    this.estado = estado;
    this.codigo = cuerpo?.codigo || null;
    this.cuerpo = cuerpo || {};
  }
}

/**
 * fetch con JSON a la ida y a la vuelta. Si la red falla, lanza un ErrorApi
 * con estado 0 para que la pantalla diga "Revisa tu conexion".
 */
export async function pedir(ruta, { metodo = "GET", cuerpo, signal } = {}) {
  let respuesta;
  try {
    respuesta = await fetch(ruta, {
      method: metodo,
      signal,
      headers: cuerpo !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    anotarConexion(false);
    throw new ErrorApi(0, { error: "Sin conexión" });
  }
  anotarConexion(true);
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, datos);
  return datos;
}

/**
 * En la app instalada del iPhone un PDF se abre a pantalla completa y sin
 * boton para volver. Alli se usa la hoja de compartir del sistema, que deja
 * guardarlo en Archivos, imprimirlo o mandarlo por WhatsApp.
 *
 * iOS solo la abre como respuesta a un toque reciente. Si el archivo se demoro
 * y ese toque ya caduco, sale un aviso con el boton "Abrir".
 */
async function compartirArchivo(archivo, mostrar) {
  try {
    await navigator.share({ files: [archivo] });
  } catch (error) {
    if (error.name === "AbortError") return; // Gloria cerro la hoja
    mostrar({
      titulo: "Tu archivo está listo",
      texto: archivo.name,
      clave: "archivo",
      duracion: 30000,
      accion: { texto: "Abrir", alTocar: () => navigator.share({ files: [archivo] }).catch(() => {}) },
    });
  }
}

/**
 * Descarga un archivo de la API (PDF o CSV): fetch -> blob -> enlace temporal.
 * Devuelve el nombre con que se guardo, para el aviso de confirmacion, o null
 * si se entrego por la hoja de compartir (que ya es su propia confirmacion).
 */
export async function descargar(ruta, nombrePorDefecto, mostrar) {
  let respuesta;
  try {
    respuesta = await fetch(ruta);
  } catch {
    throw new ErrorApi(0, { error: "Sin conexión" });
  }
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, await respuesta.json().catch(() => ({})));

  const disposicion = respuesta.headers.get("Content-Disposition") || "";
  const nombre =
    respuesta.headers.get("X-Nombre-Archivo") ||
    /filename="([^"]+)"/.exec(disposicion)?.[1] ||
    nombrePorDefecto;

  const blob = await respuesta.blob();
  if (esAppDeIphone()) {
    const archivo = new File([blob], nombre, { type: blob.type.split(";")[0] });
    if (navigator.canShare?.({ files: [archivo] })) {
      await compartirArchivo(archivo, mostrar);
      return null;
    }
  }

  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  // Safari necesita que el blob siga vivo un momento despues del clic.
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return nombre;
}

/** Arma un query string ignorando lo vacio. Los arreglos se repiten (banco=a&banco=b). */
export function query(parametros) {
  const p = new URLSearchParams();
  for (const [clave, valor] of Object.entries(parametros)) {
    if (valor === undefined || valor === null || valor === "") continue;
    for (const v of [].concat(valor)) p.append(clave, v);
  }
  const texto = p.toString();
  return texto ? `?${texto}` : "";
}

/**
 * Abre un PDF de la API en una pestaña nueva, en el visor del navegador, que
 * es desde donde se imprime (en el celular, desde "Compartir > Imprimir").
 * En la app del iPhone va directo a la hoja de compartir, que trae Imprimir.
 */
export function verPdf(ruta, nombrePorDefecto, mostrar) {
  if (esAppDeIphone()) {
    descargar(ruta, nombrePorDefecto, mostrar).catch((e) => mostrar(avisoDeError(e, "descargar")));
    return;
  }
  window.open(`${ruta}${ruta.includes("?") ? "&" : "?"}ver=1`, "_blank", "noopener");
}

/**
 * Para los formularios: si el servidor rechazo lo escrito (400) se muestra su
 * explicacion, que ya viene en palabras de Gloria; si no, el mensaje general.
 */
export function mensajeDeGuardado(error) {
  if (error?.estado === 400 && error.cuerpo?.errores?.length) return error.cuerpo.errores[0];
  if (error?.estado === 400 || error?.estado === 409 || error?.estado === 404) return error.message;
  return mensajeDeError(error, "guardar");
}

const QUE_PASO = {
  cargar: "No pudimos cargar los datos.",
  guardar: "No pudimos guardar.",
  descargar: "No pudimos descargar el archivo.",
};

/** Que paso y que puede hacer Gloria, segun el tipo de error. */
function explicar(error, accion) {
  if (error?.codigo === "sin-migrar") {
    return { titulo: "Esta parte todavía no está lista.", texto: "Avísale a quien te ayuda con el sistema." };
  }
  const sinRed = error?.estado === 0;
  return {
    titulo: QUE_PASO[accion],
    // Al cargar, el boton "Intentar de nuevo" ya va al lado del mensaje.
    texto: !sinRed ? "Intenta de nuevo en un momento." : accion === "cargar" ? "Revisa tu conexión." : "Revisa tu conexión e intenta de nuevo.",
  };
}

/** En una sola frase, para los avisos en banda y los formularios. */
export function mensajeDeError(error, accion = "cargar") {
  const { titulo, texto } = explicar(error, accion);
  return `${titulo} ${texto}`;
}

/** Para mostrar(...): el aviso rojo, que no se va solo. */
export function avisoDeError(error, accion = "guardar") {
  if ([400, 404, 409].includes(error?.estado)) return { tipo: "error", titulo: mensajeDeGuardado(error) };
  return { tipo: "error", ...explicar(error, accion) };
}
