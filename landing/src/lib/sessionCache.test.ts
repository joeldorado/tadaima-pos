import appSource from "../App.tsx?raw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { persistQueryClientRestore, persistQueryClientSubscribe } from "@tanstack/react-query-persist-client";
import { buildPersistOptions } from "./queryPersist";
import { createSessionCache } from "./sessionCache";

const ADMIN = 1;
const GERENTE = 2;
const BUILD = "build-b";
const THROTTLE_MS = 1000;
const CACHE_KEY = "cache";
const REPORT_KEY = ["reports", "sales"];

/** Almacén asíncrono en memoria: hace de IndexedDB y se puede atorar la lectura. */
function memoryStorage(initial?: string) {
  const state: { value: string | undefined; removals: number; readGate: Promise<void> } = {
    value: initial,
    removals: 0,
    readGate: Promise.resolve(),
  };
  return {
    state,
    getItem: async () => {
      const value = state.value;
      await state.readGate;
      return value ?? null;
    },
    setItem: (_key: string, value: string): Promise<void> => { state.value = value; return Promise.resolve(); },
    removeItem: (): Promise<void> => { state.value = undefined; state.removals += 1; return Promise.resolve(); },
  };
}

/** Una pestaña del POS: caché en memoria + copia guardada + aviso a las otras pestañas. */
function openTab(storage = memoryStorage(), { canShare = true } = {}) {
  const queryClient = new QueryClient();
  const channels: string[] = [];
  const sessionCache = createSessionCache({
    queryClient,
    createPersister: canWrite => createAsyncStoragePersister({
      storage: { ...storage, setItem: async (key, value) => { if (canWrite()) await storage.setItem(key, value); } },
      key: CACHE_KEY,
      throttleTime: THROTTLE_MS,
    }),
    shareWithTabs: userId => {
      if (!canShare) throw new Error("BroadcastChannel bloqueado");
      channels.push(`abre ${userId}`);
      const unsubscribe = queryClient.getQueryCache().subscribe(event => {
        if (event.type === "removed") channels.push(`avisa ${userId}`);
      });
      return () => { unsubscribe(); channels.push(`cierra ${userId}`); };
    },
  });
  const options = { queryClient, ...buildPersistOptions(sessionCache.persister, BUILD) };
  return {
    queryClient,
    channels,
    storage,
    sessionCache,
    /** Lo que hace `PersistQueryClientProvider`: restaura una vez y luego guarda cada cambio. */
    restore: async () => { await persistQueryClientRestore(options); persistQueryClientSubscribe(options); },
  };
}

/** Deja en el almacén lo que guardó una sesión de esa cuenta. */
async function savedBy(userId: number): Promise<string> {
  const tab = openTab();
  await tab.restore();
  tab.sessionCache.start(userId);
  tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });
  await vi.advanceTimersByTimeAsync(THROTTLE_MS);
  const saved = tab.storage.state.value;
  if (saved === undefined) throw new Error("la sesión no guardó nada");
  return saved;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("al cerrar sesión", () => {
  it("quita los datos de la memoria y del navegador", async () => {
    const tab = openTab();
    await tab.restore();
    tab.sessionCache.start(ADMIN);
    tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });
    await vi.advanceTimersByTimeAsync(THROTTLE_MS);
    expect(tab.storage.state.value).toContain("reports");

    tab.sessionCache.end();

    expect(tab.queryClient.getQueryData(REPORT_KEY)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(0);
    expect(tab.storage.state.value).toBeUndefined();
  });

  it("una escritura que estaba en espera no regresa lo que se acaba de borrar", async () => {
    const tab = openTab();
    await tab.restore();
    tab.sessionCache.start(ADMIN);
    tab.queryClient.setQueryData(["stores"], [{ id: 1 }]);
    await vi.advanceTimersByTimeAsync(0);
    tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });

    tab.sessionCache.end();
    await vi.advanceTimersByTimeAsync(THROTTLE_MS * 5);

    expect(tab.storage.state.value).toBeUndefined();
  });

  it("no guarda nada mientras no haya sesión", async () => {
    const tab = openTab();
    await tab.restore();
    tab.sessionCache.start(ADMIN);
    tab.sessionCache.end();

    tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });
    await vi.advanceTimersByTimeAsync(THROTTLE_MS * 5);

    expect(tab.storage.state.value).toBeUndefined();
  });

  it("deja de compartir con las otras pestañas antes de limpiar", async () => {
    const tab = openTab();
    await tab.restore();
    tab.sessionCache.start(ADMIN);
    tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });

    tab.sessionCache.end();

    expect(tab.channels).toEqual([`abre ${ADMIN}`, `cierra ${ADMIN}`]);
  });

  it("limpia la memoria aunque el navegador no deje borrar la copia", async () => {
    const storage = memoryStorage();
    storage.removeItem = () => Promise.reject(new Error("IndexedDB bloqueado"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const tab = openTab(storage);
    await tab.restore();
    tab.sessionCache.start(ADMIN);
    tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });

    tab.sessionCache.end();
    await vi.advanceTimersByTimeAsync(0);

    expect(tab.queryClient.getQueryData(REPORT_KEY)).toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});

describe("al entrar con otra cuenta", () => {
  it("tira lo de la cuenta anterior antes de regresar, aunque no se haya cerrado sesión", async () => {
    const tab = openTab();
    await tab.restore();
    tab.sessionCache.start(ADMIN);
    tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });
    await vi.advanceTimersByTimeAsync(THROTTLE_MS);

    tab.sessionCache.start(GERENTE);

    expect(tab.queryClient.getQueryData(REPORT_KEY)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(THROTTLE_MS * 5);
    expect(tab.storage.state.value ?? "").not.toContain("reports");
    expect(tab.channels).toEqual([`abre ${ADMIN}`, `cierra ${ADMIN}`, `abre ${GERENTE}`]);
  });

  it("una escritura en espera de la cuenta anterior no entra en la sesión nueva", async () => {
    const tab = openTab();
    await tab.restore();
    tab.sessionCache.start(ADMIN);
    tab.queryClient.setQueryData(["stores"], [{ id: 1 }]);
    await vi.advanceTimersByTimeAsync(0);
    tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });

    tab.sessionCache.start(GERENTE);
    tab.queryClient.setQueryData(["products"], [{ id: 9 }]);
    await vi.advanceTimersByTimeAsync(THROTTLE_MS * 5);

    expect(tab.storage.state.value).toContain("products");
    expect(tab.storage.state.value).not.toContain("reports");
  });

  it("no hereda lo que una respuesta tardía dejó en memoria después de cerrar sesión", async () => {
    const tab = openTab();
    await tab.restore();
    tab.sessionCache.start(ADMIN);
    tab.sessionCache.end();
    tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });

    tab.sessionCache.start(GERENTE);

    expect(tab.queryClient.getQueryData(REPORT_KEY)).toBeUndefined();
  });

  it("no enseña ni conserva la copia que guardó otra cuenta (la copia se lee antes de saber quién entra)", async () => {
    const tab = openTab(memoryStorage(await savedBy(ADMIN)));
    await tab.restore();

    tab.sessionCache.start(GERENTE);

    expect(tab.queryClient.getQueryData(REPORT_KEY)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(0);
    expect(tab.storage.state.value).toBeUndefined();
  });

  it("no enseña ni conserva la copia que guardó otra cuenta (la copia termina de leerse después)", async () => {
    const storage = memoryStorage(await savedBy(ADMIN));
    let finishReading = (): void => {};
    storage.state.readGate = new Promise(resolve => { finishReading = resolve; });
    const tab = openTab(storage);
    const restoring = tab.restore();

    tab.sessionCache.start(GERENTE);
    finishReading();
    await restoring;

    expect(tab.queryClient.getQueryData(REPORT_KEY)).toBeUndefined();
    expect(tab.storage.state.value).toBeUndefined();
  });

  it("si la sesión se cierra mientras se lee la copia, la copia no se usa", async () => {
    const storage = memoryStorage(await savedBy(ADMIN));
    let finishReading = (): void => {};
    storage.state.readGate = new Promise(resolve => { finishReading = resolve; });
    const tab = openTab(storage);
    const restoring = tab.restore();

    tab.sessionCache.end();
    finishReading();
    await restoring;

    expect(tab.queryClient.getQueryData(REPORT_KEY)).toBeUndefined();
    expect(tab.storage.state.value).toBeUndefined();
  });

  it("descarta una copia que no dice de quién es", async () => {
    const anonymous = { ...(JSON.parse(await savedBy(ADMIN)) as object), owner: undefined };
    const tab = openTab(memoryStorage(JSON.stringify(anonymous)));
    await tab.restore();

    tab.sessionCache.start(ADMIN);

    expect(tab.queryClient.getQueryData(REPORT_KEY)).toBeUndefined();
  });
});

describe("si el navegador no deja compartir entre pestañas", () => {
  it("la sesión empieza, guarda y se limpia igual", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const tab = openTab(memoryStorage(), { canShare: false });
    await tab.restore();

    tab.sessionCache.start(ADMIN);
    tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });
    await vi.advanceTimersByTimeAsync(THROTTLE_MS);
    expect(tab.storage.state.value).toContain("reports");
    expect(warn).toHaveBeenCalled();

    tab.sessionCache.end();
    await vi.advanceTimersByTimeAsync(THROTTLE_MS * 5);

    expect(tab.queryClient.getQueryData(REPORT_KEY)).toBeUndefined();
    expect(tab.storage.state.value).toBeUndefined();
  });
});

describe("con la misma cuenta", () => {
  it("al recargar, arranca con lo guardado", async () => {
    const tab = openTab(memoryStorage(await savedBy(ADMIN)));
    await tab.restore();

    tab.sessionCache.start(ADMIN);

    expect(tab.queryClient.getQueryData(REPORT_KEY)).toEqual({ cost: 70 });
    expect(tab.storage.state.removals).toBe(0);
  });

  it("al recargar, arranca con lo guardado aunque la copia termine de leerse después", async () => {
    const storage = memoryStorage(await savedBy(ADMIN));
    let finishReading = (): void => {};
    storage.state.readGate = new Promise(resolve => { finishReading = resolve; });
    const tab = openTab(storage);
    const restoring = tab.restore();

    tab.sessionCache.start(ADMIN);
    finishReading();
    await restoring;

    expect(tab.queryClient.getQueryData(REPORT_KEY)).toEqual({ cost: 70 });
    expect(tab.storage.state.removals).toBe(0);
  });

  it("volver a entrar sin haber cerrado sesión conserva las consultas en uso", async () => {
    const tab = openTab();
    await tab.restore();
    tab.sessionCache.start(ADMIN);
    tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });
    const observer = new QueryObserver(tab.queryClient, { queryKey: REPORT_KEY, staleTime: Infinity });
    const unsubscribe = observer.subscribe(() => {});

    tab.sessionCache.start(ADMIN);

    expect(observer.getCurrentResult().data).toEqual({ cost: 70 });
    expect(tab.channels).toEqual([`abre ${ADMIN}`]);
    unsubscribe();
  });

  it("después de cerrar sesión, lo nuevo se vuelve a guardar", async () => {
    const tab = openTab();
    await tab.restore();
    tab.sessionCache.start(ADMIN);
    tab.sessionCache.end();

    tab.sessionCache.start(ADMIN);
    tab.queryClient.setQueryData(REPORT_KEY, { cost: 70 });
    await vi.advanceTimersByTimeAsync(THROTTLE_MS);

    expect(tab.storage.state.value).toContain("reports");
  });
});

describe("conexión en App.tsx", () => {
  // Estas pruebas no pintan pantallas: se revisa el código para que un merge en ese archivo
  // no la quite sin que nadie lo note.
  it("el caché se entera de cada sesión y se guarda con las reglas de queryPersist", () => {
    expect(appSource).toContain("onSessionStart={user => { sessionCache.start(user.id) }}");
    expect(appSource).toContain("onSessionEnd={sessionCache.end}");
    expect(appSource).toContain("persistOptions={PERSIST_OPTIONS}");
    expect(appSource).toContain("PERSIST_OPTIONS = buildPersistOptions(");
  });
});
