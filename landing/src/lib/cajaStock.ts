/**
 * Stock de Exhibición más reciente que Caja conoce.
 *
 * Caja tiene tres consultas con el mismo producto: la lista vendible (5 min de
 * vigencia), la búsqueda y la de los productos del carrito (`?ids=`). Antes
 * mandaba siempre la lista: si otra caja vendía la última pieza, buscar el
 * producto traía stock 0 del servidor y la pantalla seguía mostrando el dato
 * viejo (tiendas Macro y Centro, 2026-12-03). Aquí gana la consulta MÁS NUEVA.
 */

export interface StockSourceItem {
  id: number | string;
  stock_total?: number | null;
  stock_bodega?: number | null;
}

export interface StockSource {
  /** `dataUpdatedAt` de la consulta (ms). 0 = todavía sin datos. */
  updatedAt: number;
  items: readonly StockSourceItem[];
}

export interface FreshStock {
  tienda: number;
  bodega: number;
}

interface StockDetails {
  tienda: number;
  bodega: number;
  preventa: number;
  dañado: number;
}

interface StockedProduct {
  id: string;
  name: string;
  stock?: number;
  stock_details?: StockDetails;
}

/** Índice id → stock; entre varias consultas gana la de `updatedAt` mayor. */
export function buildStockIndex(sources: readonly StockSource[]): Map<string, FreshStock> {
  const index = new Map<string, FreshStock>();
  const oldestFirst = [...sources].sort((a, b) => a.updatedAt - b.updatedAt);
  for (const source of oldestFirst) {
    for (const item of source.items) {
      // Sin stock_total la respuesta no trae existencias (API vieja): no opina.
      if (item.stock_total == null) continue;
      index.set(String(item.id), {
        tienda: Number(item.stock_total) || 0,
        bodega: Number(item.stock_bodega ?? 0) || 0,
      });
    }
  }
  return index;
}

function withFreshStock<P extends StockedProduct>(product: P, fresh: FreshStock | undefined): P {
  if (!fresh || product.stock_details === undefined) return product;
  if (product.stock_details.tienda === fresh.tienda && product.stock_details.bodega === fresh.bodega) {
    return product;
  }
  return {
    ...product,
    stock: fresh.tienda,
    stock_details: { ...product.stock_details, tienda: fresh.tienda, bodega: fresh.bodega },
  };
}

/** Devuelve la lista con el stock al día (misma referencia si nada cambió). */
export function applyFreshStock<P extends StockedProduct>(
  products: readonly P[],
  index: ReadonlyMap<string, FreshStock>,
): readonly P[] {
  if (index.size === 0) return products;
  let changed = false;
  const next = products.map(product => {
    const updated = withFreshStock(product, index.get(product.id));
    if (updated !== product) changed = true;
    return updated;
  });
  return changed ? next : products;
}

interface StockLine {
  lineId: string;
  quantity: number;
  product: StockedProduct;
  sellingCatalogId?: unknown;
  isFromPreSale?: boolean;
}

interface StockMesa<L extends StockLine> {
  items: readonly L[];
}

export interface ShortLine {
  lineId: string;
  productName: string;
  available: number;
  quantity: number;
}

export interface CartStockSync<M> {
  changed: boolean;
  mesas: readonly M[];
  /** Líneas cuyo stock CAMBIÓ y ya no alcanza para lo que llevan. */
  short: readonly ShortLine[];
}

/**
 * Pone al día el stock congelado en cada línea del carrito (el botón «+» y el
 * candado de stock leen de ahí). Las preventas no usan el stock de Exhibición.
 */
export function syncCartStock<L extends StockLine, M extends StockMesa<L>>(
  mesas: readonly M[],
  index: ReadonlyMap<string, FreshStock>,
): CartStockSync<M> {
  const short: ShortLine[] = [];
  let anyChanged = false;

  const nextMesas = mesas.map(mesa => {
    let mesaChanged = false;
    const items = mesa.items.map(line => {
      if (line.sellingCatalogId != null || line.isFromPreSale === true) return line;
      const fresh = index.get(line.product.id);
      const product = withFreshStock(line.product, fresh);
      if (product === line.product) return line;
      mesaChanged = true;
      if (fresh && fresh.tienda < line.quantity) {
        short.push({
          lineId: line.lineId,
          productName: line.product.name,
          available: fresh.tienda,
          quantity: line.quantity,
        });
      }
      return { ...line, product };
    });
    if (!mesaChanged) return mesa;
    anyChanged = true;
    return { ...mesa, items };
  });

  return { changed: anyChanged, mesas: anyChanged ? nextMesas : mesas, short };
}
