/**
 * Stock en vivo en las pantallas de existencias (2026-12-17, pedido de Joel:
 * «pasar el en vivo a todo para que esté al día»).
 *
 * Caja se pone al día parchando su caché con el aviso (`lib/stockRealtime.ts`).
 * Productos, Tomos y Existencias muestran filtros, orden, contadores y el stock
 * de otras tiendas, y eso no viene en el aviso: esas pantallas vuelven a pedir
 * sus consultas. Para no pegarle al pool de conexiones (AGENTS.md, regla 13)
 * solo pide la pantalla que está abierta y a la vista, como mucho una vez cada
 * `STOCK_SCREEN_REFRESH_MIN_MS`, y repartido en el tiempo para que todas las
 * PCs de la tienda no pidan en el mismo instante.
 */
import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** Una pantalla de existencias se vuelve a pedir como mucho cada 10 s por avisos en vivo. */
export const STOCK_SCREEN_REFRESH_MIN_MS = 10_000;
/**
 * El aviso llega a todas las PCs de la tienda a la vez: cada pantalla espera un
 * rato al azar dentro de este margen para no pedir todas en el mismo instante.
 */
export const STOCK_SCREEN_REFRESH_SPREAD_MS = 1_000;

type StockChangedListener = () => void;

const listeners = new Set<StockChangedListener>();

/** Una pantalla abierta se apunta para saber que cambió el stock de la tienda. */
export function subscribeStockChanged(listener: StockChangedListener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Lo llama `useStockRealtime` al aplicar avisos de la tienda o al (re)conectar el canal. */
export function notifyStockChanged(): void {
  [...listeners].forEach(listener => listener());
}

export interface StockScreenRefresher {
  /** Llegó un aviso de stock de la tienda. */
  stockChanged: () => void;
  /** La pestaña del navegador volvió a estar a la vista. */
  becameVisible: () => void;
  /** La pantalla se cerró: no queda nada pendiente. */
  cancel: () => void;
}

export interface StockScreenRefresherOptions {
  /** Vuelve a pedir las consultas de la pantalla. */
  run: () => void;
  /** ¿La pestaña del navegador está escondida? Escondida no se pide nada. */
  isHidden: () => boolean;
  minMs?: number;
  spreadMs?: number;
  now?: () => number;
  /** Número en [0, 1) para repartir las peticiones (inyectable en pruebas). */
  random?: () => number;
}

/**
 * Junta los avisos de una pantalla: el primero pide casi de inmediato (dentro
 * de `spreadMs`) y los que lleguen antes de `minMs` se resuelven con UNA
 * petición al cumplirse el plazo (así siempre queda el dato del último aviso).
 * Con la pestaña escondida no pide: lo anota y pide una vez cuando el usuario
 * regresa.
 */
export function createStockScreenRefresher(options: StockScreenRefresherOptions): StockScreenRefresher {
  const {
    run,
    isHidden,
    minMs = STOCK_SCREEN_REFRESH_MIN_MS,
    spreadMs = STOCK_SCREEN_REFRESH_SPREAD_MS,
    now = Date.now,
    random = Math.random,
  } = options;
  let lastRun = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let missedWhileHidden = false;

  const request = (): void => {
    if (timer) return;
    const wait = Math.max(random() * spreadMs, lastRun + minMs - now());
    timer = setTimeout(() => {
      timer = null;
      // La pestaña se escondió mientras esperaba: se pide al regresar.
      if (isHidden()) {
        missedWhileHidden = true;
        return;
      }
      lastRun = now();
      run();
    }, wait);
  };

  return {
    stockChanged: () => {
      if (isHidden()) {
        missedWhileHidden = true;
        return;
      }
      request();
    },
    becameVisible: () => {
      if (isHidden() || !missedWhileHidden) return;
      missedWhileHidden = false;
      request();
    },
    cancel: () => {
      if (timer) clearTimeout(timer);
      timer = null;
      missedWhileHidden = false;
    },
  };
}

/**
 * Consultas que una pantalla de existencias abierta vuelve a pedir con los
 * avisos: las listas y contadores de Productos y Tomos, y la lista y el
 * desglose por tienda de Existencias. Quedan fuera las ligeras de Caja (se
 * parchan, no se piden) y el historial de un artículo (baja hasta 5,000
 * renglones: se pide al abrirlo y con «Actualizar»).
 */
export function isStockScreenQuery(key: QueryKey): boolean {
  switch (key[0]) {
    case "mangas":
      return true;
    case "products":
      return key[1] === "list" || key[1] === "stats";
    case "inventory":
      return key[1] === "products-stock" || key[1] === "by-product";
    default:
      return false;
  }
}

/** Lista que se ve en la pantalla Productos: pestaña Productos o pestaña Tomos. */
export type StockScreenList = "products" | "mangas";

/**
 * Productos tiene montadas las dos listas (la otra pestaña se precarga) y solo
 * una se ve. La escondida no se pide con los avisos: se queda marcada como
 * vieja y se pide al cambiar de pestaña. Los contadores sí se ven siempre.
 */
export function isHiddenStockList(key: QueryKey, visibleList: StockScreenList | undefined): boolean {
  if (visibleList === "products") return key[0] === "mangas";
  if (visibleList === "mangas") return key[0] === "products" && key[1] === "list";
  return false;
}

export interface RefetchStockScreensOptions {
  /** En la pantalla Productos, cuál de las dos listas está a la vista. */
  visibleList?: StockScreenList | undefined;
  /**
   * Solo lo que un aviso dejó marcado como viejo, sin cortar una carga que ya
   * va en camino. Es para el cambio de pestaña, no para los avisos.
   */
  onlyStale?: boolean;
}

/**
 * Vuelve a pedir las consultas de existencias que están EN PANTALLA. Las que
 * nadie está viendo se quedan marcadas como viejas (`markStockQueriesStale`) y
 * se piden al entrar a su pantalla, como antes.
 *
 * Con un aviso NO se filtra por la marca de «vieja»: una carga que ya iba en
 * camino cuando llegó el aviso quita la marca al terminar aunque traiga el dato
 * de antes, y el aviso se perdería. Por eso esa carga se corta y se pide otra.
 */
export function refetchOpenStockScreens(
  queryClient: QueryClient,
  options: RefetchStockScreensOptions = {},
): Promise<void> {
  const { visibleList, onlyStale = false } = options;
  return queryClient.refetchQueries(
    {
      type: "active",
      predicate: query =>
        isStockScreenQuery(query.queryKey) &&
        !isHiddenStockList(query.queryKey, visibleList) &&
        (!onlyStale || query.state.isInvalidated),
    },
    { cancelRefetch: !onlyStale },
  );
}
