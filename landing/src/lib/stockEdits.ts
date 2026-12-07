/**
 * Guardado seguro de stock desde un formulario (2026-12-07, reporte de Tadaima
 * Macro: «el stock se regresa»).
 *
 * Los modales de editar producto y editar tomo mandaban el stock de TODOS los
 * almacenes en cada guardado, con el número que había al abrir. Cambiar solo
 * el precio pisaba una venta o un traslado recibido mientras el modal estaba
 * abierto. Regla nueva, en un solo lugar:
 *
 *  - Solo viaja el almacén que el usuario cambió.
 *  - Cada cambio lleva `expected` (lo que la pantalla veía). Si el stock real
 *    ya es otro, el servidor responde 422 `STOCK_CHANGED` y no pisa nada
 *    (`StockAdjustmentService::setAbsolute`).
 */

/** Un cambio de stock listo para mandar al servidor. */
export interface StockEdit {
  warehouseId: number;
  /** Cantidad final que el usuario quiere dejar. */
  quantity: number;
  /** Cantidad que la pantalla mostraba cuando cargó el inventario. */
  expected: number;
}

/** Renglón de stock de un formulario (puede venir incompleto). */
export interface StockFormEntry {
  warehouseId?: number | undefined;
  quantity?: number | null | undefined;
}

const validQty = (q: number | null | undefined): q is number =>
  typeof q === "number" && Number.isFinite(q) && q >= 0;

/**
 * De lo que había al abrir (`original`) y lo que hay en el formulario
 * (`entries`), devuelve solo los almacenes que cambiaron. Un almacén sin
 * existencia guardada cuenta como 0.
 */
export function changedStockEdits(
  original: ReadonlyMap<number, number>,
  entries: readonly StockFormEntry[],
): StockEdit[] {
  const latest = new Map<number, number>();
  for (const entry of entries) {
    const id = entry.warehouseId;
    if (id === undefined || id <= 0 || !validQty(entry.quantity)) continue;
    latest.set(id, entry.quantity);
  }

  const edits: StockEdit[] = [];
  for (const [warehouseId, quantity] of latest) {
    const expected = original.get(warehouseId) ?? 0;
    if (quantity !== expected) edits.push({ warehouseId, quantity, expected });
  }
  return edits;
}

const toQty = (raw: string | undefined): number => Math.max(0, parseInt(raw ?? "", 10) || 0);

/**
 * Igual que `changedStockEdits`, para formularios que guardan el stock como
 * texto por almacén (`{ [warehouseId]: "3" }`), como el modal de tomos.
 */
export function stockEditsFromRecord(
  initial: Readonly<Record<number, string>>,
  current: Readonly<Record<number, string>>,
): StockEdit[] {
  const original = new Map<number, number>(
    Object.entries(initial).map(([id, qty]) => [Number(id), toQty(qty)]),
  );
  const entries = Object.entries(current).map(([id, qty]) => ({ warehouseId: Number(id), quantity: toQty(qty) }));
  return changedStockEdits(original, entries);
}

/** Código con el que el servidor rechaza un stock que ya cambió. */
export const STOCK_CHANGED_CODE = "STOCK_CHANGED";

/**
 * ¿El error es el rechazo «el stock cambió mientras lo editabas»? Devuelve el
 * stock actual que reporta el servidor (null si no viene), o null si es otro
 * error.
 */
export function stockChangedInfo(err: unknown): { current: number | null } | null {
  if (typeof err !== "object" || err === null) return null;
  const errors = (err as { errors?: unknown }).errors;
  if (typeof errors !== "object" || errors === null) return null;
  const { code, current } = errors as { code?: unknown; current?: unknown };
  if (!Array.isArray(code) || code[0] !== STOCK_CHANGED_CODE) return null;
  const value = Array.isArray(current) ? Number(current[0]) : Number.NaN;
  return { current: Number.isFinite(value) ? value : null };
}
