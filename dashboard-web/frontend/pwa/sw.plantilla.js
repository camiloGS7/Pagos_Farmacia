/**
 * Service worker de Farmacia Glosar. Vite llena VERSION y ARCHIVOS al
 * construir (ver vite.config.js) y lo deja en dist/sw.js.
 *
 * Guarda SOLO la aplicacion (pagina, codigo, letras, iconos) para que abra
 * rapido y tambien sin internet. Nunca guarda nada de /api: un monto viejo
 * que parezca de hoy es peor que un aviso de "sin internet".
 */
const VERSION = "__VERSION__";
const ARCHIVOS = __ARCHIVOS__;
const PREFIJO = "glosar-";
const CACHE = PREFIJO + VERSION;
const ESPERA_RED_MS = 3000;

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(ARCHIVOS.map((ruta) => new Request(ruta, { cache: "reload" }))))
      // Se activa enseguida: la pagina abierta ya tiene todo su codigo en
      // memoria, asi que cambiar de version por debajo no la daña.
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((claves) => Promise.all(claves.filter((k) => k.startsWith(PREFIJO) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/**
 * La pagina se pide primero a la red, para que un despliegue se vea al abrir.
 * Si la red falla, tarda mas de 3 s o el servidor contesta mal (por ejemplo,
 * mientras Railway despliega), sale la copia guardada.
 */
async function pagina(peticion) {
  const guardada = await caches.match("/", { cacheName: CACHE });
  const red = fetch(peticion);
  if (!guardada) return red;
  const deLaRed = red.then((r) => (r.ok ? r : guardada)).catch(() => guardada);
  const alCansarse = new Promise((listo) => setTimeout(() => listo(guardada), ESPERA_RED_MS));
  return Promise.race([deLaRed, alCansarse]);
}

self.addEventListener("fetch", (evento) => {
  const { request } = evento;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api")) return;

  if (request.mode === "navigate") {
    if (url.pathname === "/") evento.respondWith(pagina(request));
    return;
  }
  if (ARCHIVOS.includes(url.pathname)) {
    evento.respondWith(caches.match(url.pathname, { cacheName: CACHE }).then((r) => r || fetch(request)));
  }
});
