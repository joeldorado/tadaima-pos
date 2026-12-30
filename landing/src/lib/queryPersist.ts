import { defaultShouldDehydrateQuery, type Query, type QueryClient } from "@tanstack/react-query";
import type { Persister } from "@tanstack/react-query-persist-client";
import { queryKeys } from "./queryKeys";

/**
 * Reglas del caché de React Query que se guarda en el navegador (IndexedDB).
 * Lógica pura, con test al lado; la conexión real vive en `lib/queryClient.ts`.
 *
 * Caso de origen (2026-12-11, Paquetes en Caja Centro): un deploy agregó el campo
 * `availability[].sellable`. Las PCs con la lista de paquetes guardada desde antes
 * pintaban esa copia sin el campo, tronaban al pintar y, como la consulta nunca
 * llegaba a pedir datos nuevos, recargar no lo arreglaba. Por eso el caché guardado
 * es POR VERSIÓN: lo que guardó un build no lo lee otro.
 */

/** Vigencia del caché guardado. `gcTime` del QueryClient debe ser igual o mayor. */
export const PERSIST_MAX_AGE_MS = 24 * 60 * 60_000;

/** Versión en `npm run dev` y en los tests: ahí el caché sobrevive a las recargas. */
export const DEV_BUILD_ID = "dev";

export interface PersistOptions {
  persister: Persister;
  maxAge: number;
  /** Versión del build: si la guardada es otra, React Query descarta el caché. */
  buster: string;
  dehydrateOptions: { shouldDehydrateQuery: (query: Query) => boolean };
}

/**
 * Consultas que viven solo en memoria, por la raíz de su llave. `users` trae datos de
 * las cuentas que solo ve el admin y no deben quedar escritos en una PC compartida.
 * Una consulta nueva que traiga usuarios debe colgar de esa misma raíz.
 */
const MEMORY_ONLY_ROOTS: ReadonlySet<unknown> = new Set([queryKeys.users.all[0]]);

function shouldSaveQuery(query: Query): boolean {
  return defaultShouldDehydrateQuery(query) && !MEMORY_ONLY_ROOTS.has(query.queryKey[0]);
}

/** Id del build que corre (lo inyecta `vite.config.ts`; sin él, el de desarrollo). */
export function currentBuildId(): string {
  return typeof __APP_BUILD__ === "string" && __APP_BUILD__ !== "" ? __APP_BUILD__ : DEV_BUILD_ID;
}

/** Opciones de `PersistQueryClientProvider`: caché de 24 h, válido solo para este build. */
export function buildPersistOptions(persister: Persister, buildId: string): PersistOptions {
  return {
    persister,
    maxAge: PERSIST_MAX_AGE_MS,
    buster: buildId,
    dehydrateOptions: { shouldDehydrateQuery: shouldSaveQuery },
  };
}

/**
 * Tira el caché que nadie está usando: las consultas sin pantalla que las lea y la
 * copia guardada. Lo usa la pantalla de error para que «Recargar» arranque con datos
 * frescos: la consulta que hizo tronar una pantalla nunca tiene quien la lea (la
 * pantalla murió antes de suscribirse).
 *
 * No usa `queryClient.clear()` a propósito: quitar una consulta que sí tiene lector
 * se avisa por BroadcastChannel a las otras pestañas y se las quitaría también a
 * una Caja sana. Nunca rechaza: si el borrado falla, el usuario igual debe poder
 * recargar.
 */
export async function dropPersistedCache(queryClient: QueryClient, persister: Persister): Promise<void> {
  try {
    queryClient.removeQueries({ predicate: query => query.getObserversCount() === 0 });
    await persister.removeClient();
  } catch (error: unknown) {
    console.warn("No se pudo limpiar el caché guardado", error);
  }
}
