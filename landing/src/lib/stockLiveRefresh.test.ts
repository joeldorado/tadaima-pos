import { QueryClient, QueryObserver, type QueryKey } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  STOCK_SCREEN_REFRESH_MIN_MS,
  createStockScreenRefresher,
  isHiddenStockList,
  isStockScreenQuery,
  notifyStockChanged,
  refetchOpenStockScreens,
  subscribeStockChanged,
} from "./stockLiveRefresh";

describe("subscribeStockChanged / notifyStockChanged", () => {
  test("avisa a las pantallas apuntadas y deja de avisar a la que se cerró", () => {
    const open = vi.fn();
    const closed = vi.fn();
    const stopOpen = subscribeStockChanged(open);
    const stopClosed = subscribeStockChanged(closed);
    stopClosed();

    notifyStockChanged();

    expect(open).toHaveBeenCalledTimes(1);
    expect(closed).not.toHaveBeenCalled();
    stopOpen();
  });
});

describe("createStockScreenRefresher", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const setup = (hidden = false, spread: { spreadMs: number; random?: () => number } = { spreadMs: 0 }) => {
    const state = { hidden };
    const run = vi.fn();
    const refresher = createStockScreenRefresher({ run, isHidden: () => state.hidden, ...spread });
    return { state, run, refresher };
  };

  test("el primer aviso pide de inmediato", () => {
    const { run, refresher } = setup();

    refresher.stockChanged();
    vi.advanceTimersByTime(0);

    expect(run).toHaveBeenCalledTimes(1);
  });

  test("cada pantalla espera un rato al azar para no pedir todas en el mismo instante", () => {
    const { run, refresher } = setup(false, { spreadMs: 1_000, random: () => 0.5 });

    refresher.stockChanged();
    vi.advanceTimersByTime(499);
    expect(run).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  test("una ráfaga dentro del plazo se resuelve con UNA petición al cumplirse", () => {
    const { run, refresher } = setup();
    refresher.stockChanged();
    vi.advanceTimersByTime(0);

    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(1_000);
      refresher.stockChanged();
    }
    vi.advanceTimersByTime(STOCK_SCREEN_REFRESH_MIN_MS - 5_000 - 1);
    expect(run).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(2);
  });

  test("pasado el plazo, el siguiente aviso vuelve a pedir de inmediato", () => {
    const { run, refresher } = setup();
    refresher.stockChanged();
    vi.advanceTimersByTime(STOCK_SCREEN_REFRESH_MIN_MS + 1);

    refresher.stockChanged();
    vi.advanceTimersByTime(0);

    expect(run).toHaveBeenCalledTimes(2);
  });

  test("con la pestaña escondida no pide; al regresar pide una sola vez", () => {
    const { state, run, refresher } = setup(true);

    refresher.stockChanged();
    refresher.stockChanged();
    vi.advanceTimersByTime(60_000);
    expect(run).not.toHaveBeenCalled();

    state.hidden = false;
    refresher.becameVisible();
    refresher.becameVisible();
    vi.advanceTimersByTime(0);
    expect(run).toHaveBeenCalledTimes(1);
  });

  test("si la pestaña se esconde mientras espera el plazo, pide hasta que regresa", () => {
    const { state, run, refresher } = setup();
    refresher.stockChanged();
    vi.advanceTimersByTime(0);
    refresher.stockChanged();

    state.hidden = true;
    vi.advanceTimersByTime(STOCK_SCREEN_REFRESH_MIN_MS);
    expect(run).toHaveBeenCalledTimes(1);

    state.hidden = false;
    refresher.becameVisible();
    vi.advanceTimersByTime(0);
    expect(run).toHaveBeenCalledTimes(2);
  });

  test("regresar a la pestaña sin avisos pendientes no pide nada", () => {
    const { run, refresher } = setup();

    refresher.becameVisible();
    vi.advanceTimersByTime(60_000);

    expect(run).not.toHaveBeenCalled();
  });

  test("al cerrar la pantalla se cancela lo pendiente", () => {
    const { run, refresher } = setup();
    refresher.stockChanged();
    vi.advanceTimersByTime(0);
    refresher.stockChanged();

    refresher.cancel();
    vi.advanceTimersByTime(60_000);

    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("isStockScreenQuery", () => {
  test("listas y contadores de Productos y Tomos, lista y desglose de Existencias", () => {
    expect(isStockScreenQuery(["products", "list", { page: 1 }])).toBe(true);
    expect(isStockScreenQuery(["products", "stats", { store_id: 3 }])).toBe(true);
    expect(isStockScreenQuery(["mangas", "page", { page: 1 }])).toBe(true);
    expect(isStockScreenQuery(["inventory", "products-stock", { page: 1 }])).toBe(true);
    expect(isStockScreenQuery(["inventory", "by-product", 7])).toBe(true);
  });

  test("fuera: lo ligero de Caja, el historial de un artículo y lo que no es stock", () => {
    expect(isStockScreenQuery(["products", "light", "top", { store_id: 3 }])).toBe(false);
    expect(isStockScreenQuery(["products", "detail", 7])).toBe(false);
    expect(isStockScreenQuery(["inventory", "stock-history", { productId: 7 }])).toBe(false);
    expect(isStockScreenQuery(["sales", "list", {}])).toBe(false);
  });
});

describe("isHiddenStockList", () => {
  test("en la pestaña Productos la lista escondida es la de Tomos, y al revés", () => {
    expect(isHiddenStockList(["mangas", "page", {}], "products")).toBe(true);
    expect(isHiddenStockList(["products", "list", {}], "products")).toBe(false);
    expect(isHiddenStockList(["products", "list", {}], "mangas")).toBe(true);
    expect(isHiddenStockList(["mangas", "page", {}], "mangas")).toBe(false);
  });

  test("los contadores y Existencias nunca cuentan como escondidos", () => {
    expect(isHiddenStockList(["products", "stats", { type: "manga" }], "mangas")).toBe(false);
    expect(isHiddenStockList(["inventory", "by-product", 7], "products")).toBe(false);
    expect(isHiddenStockList(["mangas", "page", {}], undefined)).toBe(false);
  });
});

describe("refetchOpenStockScreens", () => {
  const KEYS = {
    productos: ["products", "list", { page: 1 }],
    contadores: ["products", "stats", { type: "product" }],
    tomos: ["mangas", "page", { page: 1 }],
    historial: ["inventory", "stock-history", { productId: 7 }],
    ventas: ["sales", "list", {}],
  } satisfies Record<string, QueryKey>;
  const CLOSED_KEY: QueryKey = ["inventory", "products-stock", { page: 1 }];

  /** Deja abiertas (con alguien viéndolas) todas las de KEYS y una más en caché sin nadie. */
  const openScreens = async () => {
    const queryClient = new QueryClient();
    const fetched: string[] = [];
    const closeAll = Object.entries(KEYS).map(([name, queryKey]) =>
      new QueryObserver(queryClient, {
        queryKey,
        queryFn: () => { fetched.push(name); return Promise.resolve({ data: [] }); },
        staleTime: Infinity,
      }).subscribe(() => undefined),
    );
    queryClient.setQueryData(CLOSED_KEY, { data: [] });
    // Primera carga terminada: una carga en curso, al llegar, quita la marca de «vieja».
    await vi.waitFor(() => {
      expect(fetched).toHaveLength(Object.keys(KEYS).length);
      expect(queryClient.isFetching()).toBe(0);
    });
    fetched.length = 0;
    return { queryClient, fetched, close: () => closeAll.forEach(close => close()) };
  };

  test("con un aviso pide lo de existencias que está en pantalla, tenga o no la marca de vieja", async () => {
    const { queryClient, fetched, close } = await openScreens();

    await refetchOpenStockScreens(queryClient);

    expect([...fetched].sort()).toEqual(["contadores", "productos", "tomos"]);
    expect(queryClient.getQueryState(CLOSED_KEY)?.dataUpdateCount).toBe(1);
    close();
  });

  test("en Productos no pide la lista de la pestaña que no se ve", async () => {
    const { queryClient, fetched, close } = await openScreens();

    await refetchOpenStockScreens(queryClient, { visibleList: "products" });
    expect([...fetched].sort()).toEqual(["contadores", "productos"]);

    fetched.length = 0;
    await refetchOpenStockScreens(queryClient, { visibleList: "mangas" });
    expect([...fetched].sort()).toEqual(["contadores", "tomos"]);
    close();
  });

  test("al cambiar de pestaña solo pide lo que un aviso dejó marcado como viejo", async () => {
    const { queryClient, fetched, close } = await openScreens();

    await refetchOpenStockScreens(queryClient, { visibleList: "mangas", onlyStale: true });
    expect(fetched).toEqual([]);

    await queryClient.invalidateQueries({ queryKey: KEYS.tomos, refetchType: "none" });
    await queryClient.invalidateQueries({ queryKey: KEYS.productos, refetchType: "none" });
    await refetchOpenStockScreens(queryClient, { visibleList: "mangas", onlyStale: true });

    expect(fetched).toEqual(["tomos"]);
    close();
  });
});
