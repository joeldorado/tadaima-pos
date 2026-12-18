/**
 * Stock en vivo (Supabase Realtime, 2026-12-03): aplica al caché los avisos de
 * stock que manda la base (trigger en `inventory`, ver backend
 * `App\Support\Realtime\StockBroadcastSql`).
 *
 * El aviso trae el total ABSOLUTO de Exhibición y Bodega del producto en la
 * tienda, así que aquí se asigna (no se resta): repetir o reordenar avisos no
 * descuadra nada. Caja no vuelve a consultar al servidor: N cajas × N ventas
 * pegarían contra el pool de conexiones (AGENTS.md, regla 13). Las pantallas
 * de existencias abiertas sí se vuelven a pedir, con tope de tiempo
 * (`lib/stockLiveRefresh.ts`).
 */
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { queryKeys } from "@/lib/queryKeys";

export interface StockEvent {
  product_id: number;
  store_id: number;
  exhibicion: number;
  bodega: number;
}

/** Valida el mensaje que llega por el socket (dato externo: no se confía). */
export function parseStockEvent(payload: unknown): StockEvent | null {
  if (!payload || typeof payload !== "object") return null;
  const raw = payload as Record<string, unknown>;
  const event = {
    product_id: Number(raw.product_id),
    store_id: Number(raw.store_id),
    exhibicion: Number(raw.exhibicion),
    bodega: Number(raw.bodega ?? 0),
  };
  const valid =
    Number.isInteger(event.product_id) && event.product_id > 0 &&
    Number.isInteger(event.store_id) && event.store_id > 0 &&
    Number.isFinite(event.exhibicion) && Number.isFinite(event.bodega);
  return valid ? event : null;
}

/** Deja el último aviso de cada producto de la tienda (los de otra tienda se descartan). */
export function latestByProduct(events: readonly StockEvent[], storeId: number): Map<number, StockEvent> {
  const latest = new Map<number, StockEvent>();
  for (const event of events) {
    if (event.store_id === storeId) latest.set(event.product_id, event);
  }
  return latest;
}

/** ¿La llave de la consulta es de esta tienda? (`storeId` suelto o `{ store_id }`). */
export function keyIsForStore(key: QueryKey, storeId: number): boolean {
  return key.some(part => {
    if (typeof part === "number") return part === storeId;
    if (part && typeof part === "object" && "store_id" in part) {
      return Number((part as { store_id?: unknown }).store_id) === storeId;
    }
    return false;
  });
}

export interface ApplyStockResult {
  /** Productos del aviso que SÍ estaban en la lista vendible de Caja. */
  inCajaList: Set<number>;
  /** Consultas parchadas. */
  patched: number;
}

/**
 * Marca como viejas las consultas de existencias que NO se parchan con el
 * aviso (Productos, Tomos, Existencias): se vuelven a pedir cuando el usuario
 * entra a esa pantalla o, si ya la tiene abierta, con `useStockLiveRefresh`.
 * Aquí no se pide nada al servidor.
 *
 * `patchedStoreId` es la tienda activa, cuyas consultas ligeras se parchan y
 * por eso no se marcan. Con `null` (administrador sin sucursal elegida) nada
 * se parcha y se marca todo.
 */
export function markStockQueriesStale(queryClient: QueryClient, patchedStoreId: number | null): void {
  void queryClient.invalidateQueries({
    refetchType: "none",
    predicate: query => {
      const key = query.queryKey;
      if (query.state.isInvalidated) return false;
      if (key[0] === "products") {
        return !(key[1] === "light" && patchedStoreId !== null && keyIsForStore(key, patchedStoreId));
      }
      return key[0] === "mangas" || key[0] === "inventory";
    },
  });
}

/**
 * Tiendas cuyo canal se escucha: la activa y todas las que el usuario puede
 * ver. Un cajero o gerente solo ve la suya. Un administrador ve todas, así el
 * stock en vivo le funciona desde que entra, sin elegir sucursal, y Productos,
 * Tomos y Existencias (que le muestran todas las tiendas) se ponen al día con
 * la venta de cualquiera (2026-12-18).
 */
export function stockChannelStoreIds(activeStoreId: number | null, visibleStoreIds: readonly number[]): number[] {
  const ids = new Set(visibleStoreIds);
  if (activeStoreId !== null) ids.add(activeStoreId);
  return [...ids].sort((a, b) => a - b);
}

/**
 * Estado de UN canal de tienda. `rejoining`: estaba en vivo y se cayó (Realtime
 * lo vuelve a intentar solo). `down`: no entró, o no volvió al reintentar.
 */
export type StockChannelState = "joining" | "joined" | "rejoining" | "down";

/** Estado de un canal después de un aviso de Realtime (`subscribed` = quedó suscrito). */
export function nextChannelState(previous: StockChannelState, subscribed: boolean): StockChannelState {
  if (subscribed) return "joined";
  return previous === "joined" ? "rejoining" : "down";
}

/** Estado del indicador con varios canales: «en vivo» solo si todos quedaron suscritos. */
export function combineChannelStates(states: readonly StockChannelState[]): "connecting" | "live" | "offline" {
  if (states.some(state => state === "down" || state === "rejoining")) return "offline";
  return states.every(state => state === "joined") ? "live" : "connecting";
}

/**
 * ¿Ya se puede poner al día lo que cambió sin canal? Sí cuando ningún canal
 * está por entrar o por volver y al menos uno quedó en vivo. Un canal que no
 * entra (`down`) no detiene a los demás.
 */
export function channelsSettled(states: readonly StockChannelState[]): boolean {
  const waiting = states.some(state => state === "joining" || state === "rejoining");
  return !waiting && states.some(state => state === "joined");
}

/**
 * Parcha las consultas LIGERAS de productos de la tienda (lista de Caja,
 * búsqueda, carrito, paquetes) con el stock del aviso. Las demás consultas de
 * existencias solo se marcan como viejas (`markStockQueriesStale`).
 */
export function applyStockEvents(
  queryClient: QueryClient,
  storeId: number,
  events: readonly StockEvent[],
): ApplyStockResult {
  const latest = latestByProduct(events, storeId);
  const inCajaList = new Set<number>();
  if (latest.size === 0) return { inCajaList, patched: 0 };

  let patched = 0;
  const cache = queryClient.getQueryCache();
  for (const query of cache.findAll({ queryKey: queryKeys.products.all })) {
    const key = query.queryKey;
    if (key[1] !== "light" || !keyIsForStore(key, storeId)) continue;
    const cached = query.state.data;
    if (!cached) continue;
    const found = key[2] === "top" ? inCajaList : undefined;
    const next = assignDeep(cached, latest, found);
    if (next !== cached) {
      queryClient.setQueryData(key, next);
      patched++;
    }
  }

  markStockQueriesStale(queryClient, storeId);

  return { inCajaList, patched };
}

interface BundlePieceStock {
  product_id: number;
  quantity: number;
  stock: number;
}

/**
 * Paquetes virtuales (2026-12-09): el paquete no recibe avisos propios (no tiene
 * fila de inventario). Si llega el de una de sus piezas, se pone al día la pieza
 * y el paquete queda en lo que alcanzan sus piezas: min(floor(stock / piezas)).
 */
function refreshBundle(obj: Record<string, unknown>, latest: ReadonlyMap<number, StockEvent>): Record<string, unknown> {
  if (obj.product_type !== "bundle" || !Array.isArray(obj.bundle_components)) return obj;
  const pieces = obj.bundle_components as BundlePieceStock[];
  if (!pieces.some(piece => latest.has(piece.product_id))) return obj;
  const nextPieces = pieces.map(piece => {
    const event = latest.get(piece.product_id);
    return event && event.exhibicion !== piece.stock ? { ...piece, stock: event.exhibicion } : piece;
  });
  if (nextPieces.every((piece, i) => piece === pieces[i])) return obj;
  const sellable = nextPieces.length === 0 ? 0 : Math.min(
    ...nextPieces.map(piece => (piece.quantity > 0 ? Math.max(Math.floor(piece.stock / piece.quantity), 0) : 0)),
  );
  return { ...obj, bundle_components: nextPieces, ...(typeof obj.stock_total === "number" ? { stock_total: sellable } : {}) };
}

/** Contenedores que vale la pena recorrer dentro de los caches de productos. */
const WALK_KEYS = ["data", "pages", "items"] as const;

function assignDeep(value: unknown, latest: ReadonlyMap<number, StockEvent>, found?: Set<number>): unknown {
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map(item => {
      const result = assignDeep(item, latest, found);
      if (result !== item) changed = true;
      return result;
    });
    return changed ? next : value;
  }
  if (!value || typeof value !== "object") return value;

  const obj = value as Record<string, unknown>;
  let result = obj;

  const event = typeof obj.id === "number" ? latest.get(obj.id) : undefined;
  if (event && typeof obj.stock_total === "number") {
    found?.add(event.product_id);
    const bodegaChanged = typeof obj.stock_bodega === "number" && obj.stock_bodega !== event.bodega;
    if (obj.stock_total !== event.exhibicion || bodegaChanged) {
      result = { ...obj, stock_total: event.exhibicion };
      if (typeof obj.stock_bodega === "number") result.stock_bodega = event.bodega;
    }
  }

  const bundle = refreshBundle(result, latest);
  if (bundle !== result) result = bundle;

  for (const walkKey of WALK_KEYS) {
    const child = obj[walkKey];
    if (child && typeof child === "object") {
      const next = assignDeep(child, latest, found);
      if (next !== child) {
        if (result === obj) result = { ...obj };
        result[walkKey] = next;
      }
    }
  }
  return result;
}

export interface HandleStockEventsResult {
  /** Volvió a haber stock de algo que no estaba en la lista de Caja: hay que pedirla. */
  cajaListNeedsRefetch: boolean;
}

/**
 * Lo que hace la web con un lote de avisos. Los de la tienda activa parchan
 * Caja. Los de otra tienda (solo le llegan a un administrador) no se parchan:
 * dejan marcadas como viejas las consultas de existencias. Sin tienda activa
 * todos los avisos son «de otra tienda».
 */
export function handleStockEvents(
  queryClient: QueryClient,
  activeStoreId: number | null,
  events: readonly StockEvent[],
): HandleStockEventsResult {
  let cajaListNeedsRefetch = false;
  if (activeStoreId !== null) {
    const { inCajaList } = applyStockEvents(queryClient, activeStoreId, events);
    // Un producto que volvió a tener stock y no estaba en la lista (solo baja
    // lo vendible) no se puede parchar: se pide la lista.
    cajaListNeedsRefetch = restockedOutsideList(events, activeStoreId, inCajaList).length > 0;
  }
  if (events.some(event => event.store_id !== activeStoreId)) {
    markStockQueriesStale(queryClient, activeStoreId);
  }
  return { cajaListNeedsRefetch };
}

/** Productos que volvieron a tener stock y NO estaban en la lista de Caja (hay que pedirla). */
export function restockedOutsideList(
  events: readonly StockEvent[],
  storeId: number,
  inCajaList: ReadonlySet<number>,
): number[] {
  return [...latestByProduct(events, storeId).values()]
    .filter(event => event.exhibicion > 0 && !inCajaList.has(event.product_id))
    .map(event => event.product_id);
}
