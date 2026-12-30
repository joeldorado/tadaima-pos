import type { QueryClient } from "@tanstack/react-query";
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";

/**
 * El caché de React Query (memoria y copia en el navegador) es de UNA cuenta.
 * Las PCs de las tiendas se comparten: lo que cargó una persona no lo hereda la
 * siguiente. Lógica pura, con test al lado; la conexión real vive en `lib/queryClient.ts`.
 *
 * - Sin sesión no se guarda nada.
 * - Al terminar la sesión se borra todo; al empezar otra, también lo que haya quedado.
 * - La copia guardada lleva la cuenta que la hizo (`owner`): si no es la que está
 *   entrando, no se lee y se borra. Con la misma cuenta, recargar arranca con ella.
 */

/** Copia guardada + la cuenta que cargó esos datos. */
interface OwnedClient extends PersistedClient {
  owner?: number;
}

export interface SessionCacheOptions {
  queryClient: QueryClient;
  /** Persister nuevo sobre el mismo almacén. `canWrite` se pregunta justo antes de escribir. */
  createPersister: (canWrite: () => boolean) => Persister;
  /** Comparte los cambios con las otras pestañas de esa cuenta. Regresa cómo dejar de hacerlo. */
  shareWithTabs: (userId: number) => () => void;
}

export interface SessionCache {
  /** El que usan `PersistQueryClientProvider` y la pantalla de error. */
  persister: Persister;
  /** Entró esta cuenta. Llamar antes de pintar su primera pantalla. */
  start: (userId: number) => void;
  /** Se cerró la sesión. Llamar antes de pintar la entrada. */
  end: () => void;
}

interface LiveSession {
  userId: number;
  persister: Persister;
  stop: () => void;
}

export function createSessionCache({ queryClient, createPersister, shareWithTabs }: SessionCacheOptions): SessionCache {
  // Este solo lee y borra; quien escribe es el persister de cada sesión.
  const savedCopy = createPersister(() => false);

  let session: LiveSession | null = null;
  // De quién es lo que hay en memoria (undefined = no se sabe).
  let memoryOwner: number | undefined;
  // Antes del primer start/end aún no se sabe quién está: la copia se lee en paralelo.
  let isSessionKnown = false;
  let isCopyRead = false;

  const deleteSavedCopy = async (): Promise<void> => {
    try {
      await savedCopy.removeClient();
    } catch (error: unknown) {
      console.warn("No se pudo borrar el caché guardado", error);
    }
  };

  // Compartir es una comodidad: si el navegador no deja, la persona entra igual.
  const openSharing = (userId: number): (() => void) => {
    try {
      return shareWithTabs(userId);
    } catch (error: unknown) {
      console.warn("No se pudo compartir el caché entre pestañas", error);
      return () => {};
    }
  };

  const openSession = (userId: number): LiveSession => {
    // El persister escribe con retraso y no se puede cancelar. Uno por sesión, con su
    // propio permiso: lo que quedó en espera al salir ya no se escribe.
    let isLive = true;
    const persister = createPersister(() => isLive);
    const stopSharing = openSharing(userId);
    return { userId, persister, stop: () => { isLive = false; stopSharing(); } };
  };

  const start = (userId: number): void => {
    if (session?.userId === userId) return;
    session?.stop();
    isSessionKnown = true;
    if (memoryOwner !== userId) {
      queryClient.clear();
      // Si la copia aún se está leyendo, `restoreClient` decide al terminar.
      if (isCopyRead) void deleteSavedCopy();
    }
    memoryOwner = userId;
    session = openSession(userId);
  };

  const end = (): void => {
    // Primero se deja de compartir y de guardar: `clear()` no debe avisar ni escribir.
    session?.stop();
    session = null;
    isSessionKnown = true;
    memoryOwner = undefined;
    queryClient.clear();
    void deleteSavedCopy();
  };

  const restoreClient = async (): Promise<PersistedClient | undefined> => {
    let copy: OwnedClient | undefined;
    try {
      copy = await savedCopy.restoreClient();
    } finally {
      isCopyRead = true;
    }
    if (!copy) return undefined;
    if (!isSessionKnown) {
      // Provisional: `start` la conserva o la tira cuando se sepa quién entra.
      memoryOwner = copy.owner;
      return copy;
    }
    if (session !== null && copy.owner === session.userId) return copy;
    await deleteSavedCopy();
    return undefined;
  };

  return {
    persister: {
      persistClient: client => {
        if (session === null) return;
        const owned: OwnedClient = { ...client, owner: session.userId };
        return session.persister.persistClient(owned);
      },
      restoreClient,
      removeClient: () => savedCopy.removeClient(),
    },
    start,
    end,
  };
}
