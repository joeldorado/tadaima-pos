import type { Bundle, BundleStoreAvailability } from "@tadaima/api";

/**
 * Aritmética pura de Paquetes: cuántos se pueden vender con las piezas que hay,
 * qué pieza limita, precio sugerido y ahorro. Sin React ni API — se usa en el
 * asistente (vista previa local mientras llega la del server) y en la lista.
 * Paquetes virtuales (2026-12-09): el paquete no tiene stock propio; vender uno
 * saca sus piezas de Exhibición. El server SIEMPRE recalcula al cobrar.
 */

export interface BundleLine {
  productId: number;
  /** Piezas de este producto por paquete. */
  quantity: number;
}

/** Stock de un producto por id (Exhibición, Bodega o la suma — según el caso). */
export type StockByProduct = ReadonlyMap<number, number>;

export type AvailabilityTone = "green" | "amber" | "red";

/** Hasta aquí (inclusive) la disponibilidad se pinta en ámbar: "quedan pocos". */
export const LOW_SELLABLE = 2;

/** Paquetes que alcanza UNA pieza con su stock; cantidad inválida = 0. */
function lineSellable(line: BundleLine, stock: StockByProduct): number {
  if (line.quantity <= 0) return 0;
  const available = stock.get(line.productId) ?? 0;
  return Math.max(Math.floor(available / line.quantity), 0);
}

/**
 * Paquetes que se pueden vender = el mínimo entre piezas de
 * floor(stock / piezas por paquete). Sin piezas, sin stock o con una
 * cantidad ≤ 0 → 0. Un stock negativo cuenta como 0.
 */
export function maxSellable(lines: readonly BundleLine[], stock: StockByProduct): number {
  if (lines.length === 0) return 0;
  return lines.reduce((min, line) => Math.min(min, lineSellable(line, stock)), Number.POSITIVE_INFINITY);
}

/** Ids de las piezas que limitan (su tope = el máximo global). */
export function limitingComponents(lines: readonly BundleLine[], stock: StockByProduct): number[] {
  if (lines.length === 0) return [];
  const max = maxSellable(lines, stock);
  return lines
    .filter((line) => lineSellable(line, stock) === max)
    .map((line) => line.productId);
}

/** Suma de precio × piezas de los componentes (2 decimales). Sin precio = $0. */
export function priceSum(lines: readonly BundleLine[], priceByProduct: ReadonlyMap<number, number>): number {
  const total = lines.reduce((acc, line) => acc + (priceByProduct.get(line.productId) ?? 0) * line.quantity, 0);
  return Math.round(total * 100) / 100;
}

/**
 * Porcentaje de ahorro del paquete frente a comprar las piezas sueltas.
 * null si no hay suma de referencia; negativo si el paquete cuesta MÁS.
 */
export function savingsPct(bundlePrice: number, sum: number): number | null {
  if (sum <= 0) return null;
  return Math.round((1 - bundlePrice / sum) * 100);
}

/** Semáforo de disponibilidad: 0 → rojo; 1..LOW_SELLABLE → ámbar; más → verde. */
export function availabilityTone(max: number): AvailabilityTone {
  if (max <= 0) return "red";
  if (max <= LOW_SELLABLE) return "amber";
  return "green";
}

/** Disponibilidad de UNA tienda (null = tienda no elegida o sin inventario ahí). */
export function availabilityFor(
  bundle: Pick<Bundle, "availability">,
  storeId: number | null,
): BundleStoreAvailability | null {
  if (storeId == null) return null;
  return bundle.availability.find((entry) => entry.store_id === storeId) ?? null;
}

/** "Macro: se pueden vender 3 · Centro: 1" — resumen de una línea. */
export function sellableSummary(availability: readonly BundleStoreAvailability[]): string {
  if (availability.length === 0) return "Sin tiendas";
  return availability
    .map((entry, i) => (i === 0
      ? `${entry.store_name}: se pueden vender ${entry.sellable}`
      : `${entry.store_name}: ${entry.sellable}`))
    .join(" · ");
}

/**
 * Qué falta para vender uno más en esa tienda: las piezas que no alcanzan en
 * Exhibición, con lo que hay en bodega ("Falta «Vegeta»: hay 1 de 2, 3 en bodega").
 * Lista vacía si sí alcanza.
 */
export function missingPieces(row: Pick<BundleStoreAvailability, "sellable" | "components">): string[] {
  const next = Math.max(row.sellable, 0) + 1;
  return row.components
    .filter((c) => Math.max(c.stock_exhibicion, 0) < c.quantity * next && c.limiting)
    .map((c) => {
      const exh = Math.max(c.stock_exhibicion, 0);
      const bod = Math.max(c.stock_bodega, 0);
      const bodega = bod > 0 ? `, ${bod.toLocaleString("es-MX")} en bodega` : "";
      return `Falta «${c.name}»: hay ${exh.toLocaleString("es-MX")} de ${(c.quantity * next).toLocaleString("es-MX")}${bodega}`;
    });
}

/** Piezas totales por paquete (las cantidades ≤ 0 no cuentan). */
export function totalPieces(lines: readonly BundleLine[]): number {
  return lines.reduce((acc, line) => acc + Math.max(line.quantity, 0), 0);
}
