/**
 * Consultas compartidas entre pantallas (TanStack Query).
 *
 * TanStack Query guarda cada respuesta bajo una clave (['resumen','hoy'],
 * ['cierre', fecha]...). Dos componentes que piden la misma clave comparten
 * una sola peticion, y al guardar un cierre basta con "invalidar" sus claves
 * para que todas las pantallas que lo muestran se pongan al dia solas.
 */

import { QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { pedir, query } from "./api.js";
import { conCambios, losDe } from "./configuracion.js";
import { sumarDias } from "./fechas.js";

export const clienteConsultas = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20000,
      retry: (intentos, error) => error?.estado !== 400 && error?.estado !== 503 && intentos < 2,
      // Por defecto, sin internet TanStack Query deja las peticiones "en
      // pausa": las consultas se quedarian cargando para siempre y un cierre
      // guardado sin señal se mandaria solo mas tarde, sin que Gloria lo sepa.
      // Con "always" fallan de una vez y la pantalla lo dice.
      networkMode: "always",
      refetchOnReconnect: true,
    },
    mutations: { networkMode: "always" },
  },
});

/**
 * Respaldo cada 60 s. Lo normal es enterarse al instante por la conexion en
 * vivo (hooks/useEnVivo.js); esto cubre cuando esa conexion falla. No desvela a
 * la base: si nada ha cambiado, el servidor contesta de memoria (lib/memoria.js).
 */
export const REFRESCO_MS = 60000;

export function useResumenHoy() {
  return useQuery({
    queryKey: ["resumen", "hoy"],
    // porGuardar: tambien los pagos que acaban de llegar y aun no estan en la base.
    queryFn: ({ signal }) => pedir("/api/resumen/hoy?porGuardar=1", { signal }),
    refetchInterval: REFRESCO_MS,
  });
}

/** Los pagos de hoy, para "¿Ya llegó el pago?" (se filtra en el navegador, al instante). */
export function usePagosDeHoy() {
  return useQuery({
    queryKey: ["pagos", "hoy", "busqueda"],
    queryFn: ({ signal }) => pedir("/api/pagos?periodo=hoy&limite=200", { signal }),
    refetchInterval: REFRESCO_MS,
  });
}

/** Los de ayer, para cuando no esta entre los de hoy. Solo se piden si hace falta. */
export function usePagosDeAyer(hoy, hacenFalta) {
  return useQuery({
    queryKey: ["pagos", "ayer", "busqueda", hoy],
    queryFn: ({ signal }) => pedir("/api/pagos?periodo=ayer&limite=200", { signal }),
    enabled: hacenFalta,
  });
}

/**
 * Los 30 dias antes de hoy, el mas reciente primero: cuales quedaron sin
 * cerrar, cuanto se vendio ayer y que montos son normales en la caja.
 */
const DIAS_RECIENTES = 30;
export function useCierresRecientes(hoy) {
  const rango = { desde: sumarDias(hoy, -DIAS_RECIENTES), hasta: sumarDias(hoy, -1) };
  return useQuery({
    queryKey: ["cierres", rango.desde, rango.hasta],
    queryFn: ({ signal }) => pedir(`/api/cierres${query(rango)}`, { signal }),
  });
}

export function useConfiguracion() {
  return useQuery({
    queryKey: ["configuracion"],
    queryFn: ({ signal }) => pedir("/api/configuracion", { signal }),
    staleTime: 5 * 60000,
  });
}

/**
 * `alInstante`: el cambio se pinta antes de que conteste el servidor (un interruptor
 * que tarda un segundo en moverse parece dañado) y se deshace si falla. Lo que
 * se escribe y se guarda con un boton espera la respuesta: asi no se pierde.
 */
export function useGuardarConfiguracion({ alInstante = true } = {}) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (cambios) => pedir("/api/configuracion", { metodo: "PUT", cuerpo: cambios }),
    onMutate: async (cambios) => {
      await cliente.cancelQueries({ queryKey: ["configuracion"] });
      const anterior = cliente.getQueryData(["configuracion"]);
      if (anterior && alInstante) cliente.setQueryData(["configuracion"], conCambios(anterior, cambios));
      return { anterior };
    },
    onError: (_error, cambios, contexto) => {
      if (contexto?.anterior) cliente.setQueryData(["configuracion"], (actual) => conCambios(actual, losDe(contexto.anterior, cambios)));
      cliente.invalidateQueries({ queryKey: ["configuracion"] });
    },
    onSuccess: (datos, cambios) => {
      cliente.setQueryData(["configuracion"], (actual) => (actual ? conCambios(actual, losDe(datos, cambios)) : datos));
      cliente.invalidateQueries({ queryKey: ["resumen"] });
    },
  });
}

/**
 * Fiados: totales y todas las personas. La comparten la pantalla de Fiados, el
 * formulario (para sugerir nombres) y la tarjeta "Te deben" del Resumen.
 */
export function useFiados() {
  return useQuery({
    queryKey: ["fiados", "lista"],
    queryFn: ({ signal }) => pedir("/api/fiados", { signal }),
  });
}

export function useFichaDeudor(id) {
  return useQuery({
    queryKey: ["fiados", "deudor", id],
    queryFn: ({ signal }) => pedir(`/api/fiados/deudores/${id}`, { signal }),
    enabled: Boolean(id),
  });
}

/**
 * Las tres escrituras de fiados responden con la ficha completa de la
 * persona, ya recalculada: se guarda tal cual y se refresca lo que depende de
 * ella (la lista, el Resumen y el cierre del dia, que muestra los abonos).
 */
function useEscrituraFiados(mutationFn) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (ficha) => {
      cliente.setQueryData(["fiados", "deudor", ficha.deudor.id], ficha);
      cliente.invalidateQueries({ queryKey: ["fiados", "lista"] });
      cliente.invalidateQueries({ queryKey: ["cierre"] });
    },
  });
}

export function useAnotarMovimiento() {
  return useEscrituraFiados((cuerpo) => pedir("/api/fiados/movimientos", { metodo: "POST", cuerpo }));
}

export function useAnularMovimiento() {
  return useEscrituraFiados(({ id, motivo }) =>
    pedir(`/api/fiados/movimientos/${id}/anular`, { metodo: "POST", cuerpo: { motivo } })
  );
}

export function useEditarDeudor() {
  return useEscrituraFiados(({ id, ...datos }) =>
    pedir(`/api/fiados/deudores/${id}`, { metodo: "PUT", cuerpo: datos })
  );
}

export function useFaltantes() {
  return useQuery({
    queryKey: ["faltantes"],
    queryFn: ({ signal }) => pedir("/api/faltantes", { signal }),
  });
}

/** Cualquier cambio en faltantes: al terminar se vuelve a pedir la lista. */
export function useEscrituraFaltantes(mutationFn) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (datos) => {
      // Mover de estado ya devuelve la lista entera: se pinta sin esperar.
      if (datos?.pendientes) cliente.setQueryData(["faltantes"], datos);
      else cliente.invalidateQueries({ queryKey: ["faltantes"] });
    },
  });
}

export function useCaptura() {
  return useQuery({
    queryKey: ["captura"],
    queryFn: ({ signal }) => pedir("/api/captura", { signal }),
    refetchInterval: REFRESCO_MS,
  });
}
