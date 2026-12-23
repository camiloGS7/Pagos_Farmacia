import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Al terminar el build escribe dist/sw.js con la lista de archivos de la
 * aplicacion y una version sacada de su contenido: si nada cambio, la version
 * es la misma y los celulares no vuelven a descargar nada.
 */
function serviceWorker() {
  let raiz;
  let salida;
  let construye = false;
  return {
    name: "glosar-service-worker",
    configResolved(config) {
      raiz = config.root;
      salida = join(config.root, config.build.outDir);
      construye = config.command === "build";
    },
    closeBundle() {
      if (!construye) return;
      const plantilla = readFileSync(join(raiz, "pwa", "sw.plantilla.js"), "utf8");
      const huella = createHash("sha256").update(plantilla);
      const archivos = readdirSync(salida, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== "sw.js" && !f.name.endsWith(".woff"))
        .map((f) => join(f.parentPath ?? f.path, f.name))
        .sort()
        .map((ruta) => {
          huella.update(readFileSync(ruta));
          const url = "/" + relative(salida, ruta).split(sep).join("/");
          return url === "/index.html" ? "/" : url;
        });
      writeFileSync(
        join(salida, "sw.js"),
        plantilla
          .replace("__VERSION__", huella.digest("hex").slice(0, 12))
          .replace("__ARCHIVOS__", JSON.stringify(archivos, null, 2))
      );
    },
  };
}

// El proxy hace que /api/... del frontend salga hacia el backend de Express.
// Gracias a eso el navegador ve todo en el mismo origen y no hay lios de CORS.
export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
});
