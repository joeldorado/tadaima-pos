import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryObserver, dehydrate } from "@tanstack/react-query";
import {
  persistQueryClientRestore,
  persistQueryClientSave,
  type PersistedClient,
  type Persister,
} from "@tanstack/react-query-persist-client";
import { queryKeys } from "./queryKeys";
import { PERSIST_MAX_AGE_MS, buildPersistOptions, dropPersistedCache } from "./queryPersist";

const BUNDLES_KEY = ["bundles", "list"];

/** Persister en memoria: guarda lo que le den y avisa cuando lo borran. */
function memoryPersister(initial?: PersistedClient): Persister & { removed: number; stored: PersistedClient | undefined } {
  const state = { stored: initial, removed: 0 };
  return {
    get stored() { return state.stored; },
    get removed() { return state.removed; },
    persistClient: (client: PersistedClient) => { state.stored = client; return Promise.resolve(); },
    restoreClient: () => Promise.resolve(state.stored),
    removeClient: () => { state.stored = undefined; state.removed += 1; return Promise.resolve(); },
  };
}

/** Lo que dejó guardado una versión: la lista de paquetes sin el campo `sellable`. */
function cacheSavedBy(buildId: string): PersistedClient {
  const client = new QueryClient();
  client.setQueryData(BUNDLES_KEY, { data: [{ id: 1, availability: [{ store_id: 1, max_buildable: 3 }] }] });
  return { timestamp: Date.now(), buster: buildId, clientState: dehydrate(client) };
}

describe("buildPersistOptions", () => {
  it("lleva la versión del build como buster y conserva 24 h de vigencia", () => {
    const persister = memoryPersister();

    const options = buildPersistOptions(persister, "build-b");

    expect(options).toMatchObject({ persister, maxAge: PERSIST_MAX_AGE_MS, buster: "build-b" });
    expect(PERSIST_MAX_AGE_MS).toBe(24 * 60 * 60_000);
  });

  it("no restaura y borra el caché que guardó otra versión", async () => {
    const persister = memoryPersister(cacheSavedBy("build-a"));
    const queryClient = new QueryClient();

    await persistQueryClientRestore({ queryClient, ...buildPersistOptions(persister, "build-b") });

    expect(queryClient.getQueryData(BUNDLES_KEY)).toBeUndefined();
    expect(persister.removed).toBe(1);
    expect(persister.stored).toBeUndefined();
  });

  it("restaura el caché que guardó la misma versión", async () => {
    const persister = memoryPersister(cacheSavedBy("build-b"));
    const queryClient = new QueryClient();

    await persistQueryClientRestore({ queryClient, ...buildPersistOptions(persister, "build-b") });

    expect(queryClient.getQueryData(BUNDLES_KEY)).toBeDefined();
    expect(persister.removed).toBe(0);
  });

  it("no restaura el caché guardado antes de que existiera el buster", async () => {
    const legacy = cacheSavedBy("");
    const persister = memoryPersister(legacy);
    const queryClient = new QueryClient();

    await persistQueryClientRestore({ queryClient, ...buildPersistOptions(persister, "build-b") });

    expect(queryClient.getQueryData(BUNDLES_KEY)).toBeUndefined();
    expect(persister.removed).toBe(1);
  });

  it("nunca guarda las consultas de usuarios; siguen en memoria mientras dura la sesión", async () => {
    const persister = memoryPersister();
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.users.list(), [{ id: 1, password_plain: "dato-privado" }]);
    queryClient.setQueryData([...queryKeys.users.list(), {}], [{ id: 1, password_plain: "dato-privado" }]);
    queryClient.setQueryData(BUNDLES_KEY, { data: [] });

    await persistQueryClientSave({ queryClient, ...buildPersistOptions(persister, "build-b") });

    const saved = JSON.stringify(persister.stored);
    expect(saved).not.toContain("dato-privado");
    expect(persister.stored?.clientState.queries.map(query => query.queryKey)).toEqual([BUNDLES_KEY]);
    expect(queryClient.getQueryData(queryKeys.users.list())).toBeDefined();
  });

  it("sigue sin guardar las consultas que fallaron o no han terminado", async () => {
    const persister = memoryPersister();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(BUNDLES_KEY, { data: [] });
    await queryClient.prefetchQuery({ queryKey: ["stores"], queryFn: () => Promise.reject(new Error("sin red")) });

    await persistQueryClientSave({ queryClient, ...buildPersistOptions(persister, "build-b") });

    expect(persister.stored?.clientState.queries.map(query => query.queryKey)).toEqual([BUNDLES_KEY]);
  });
});

describe("dropPersistedCache", () => {
  it("quita las consultas que nadie lee y borra la copia guardada", async () => {
    const persister = memoryPersister(cacheSavedBy("build-b"));
    const queryClient = new QueryClient();
    queryClient.setQueryData(BUNDLES_KEY, { data: [] });

    await dropPersistedCache(queryClient, persister);

    expect(queryClient.getQueryData(BUNDLES_KEY)).toBeUndefined();
    expect(persister.stored).toBeUndefined();
  });

  it("deja las consultas que una pantalla sigue leyendo (no se las quita a otras pestañas)", async () => {
    const persister = memoryPersister();
    const queryClient = new QueryClient();
    const storesKey = ["stores"];
    queryClient.setQueryData(storesKey, [{ id: 1 }]);
    queryClient.setQueryData(BUNDLES_KEY, { data: [] });
    const observer = new QueryObserver(queryClient, { queryKey: storesKey, staleTime: Infinity });
    const unsubscribe = observer.subscribe(() => {});

    await dropPersistedCache(queryClient, persister);

    expect(queryClient.getQueryData(storesKey)).toEqual([{ id: 1 }]);
    expect(queryClient.getQueryData(BUNDLES_KEY)).toBeUndefined();
    unsubscribe();
  });

  it("resuelve aunque el borrado falle, para no dejar al usuario sin recargar", async () => {
    const persister: Persister = {
      persistClient: () => Promise.resolve(),
      restoreClient: () => Promise.resolve(undefined),
      removeClient: () => Promise.reject(new Error("IndexedDB bloqueado")),
    };
    const queryClient = new QueryClient();
    queryClient.setQueryData(BUNDLES_KEY, { data: [] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(dropPersistedCache(queryClient, persister)).resolves.toBeUndefined();

    expect(queryClient.getQueryData(BUNDLES_KEY)).toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
