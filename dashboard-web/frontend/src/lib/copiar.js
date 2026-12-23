/** Copia un texto al portapapeles. Devuelve si se pudo. */
export async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Sin permiso de portapapeles (http o navegador viejo): el metodo antiguo, que
    // necesita llevarse el foco un momento.
    const conFoco = document.activeElement;
    const area = document.createElement("textarea");
    area.value = texto;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    conFoco?.focus();
    return ok;
  }
}
