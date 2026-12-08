/**
 * Avisos contra el doble conteo de un traslado (2026-12-07, reporte de Tadaima
 * Macro).
 *
 * Un traslado mueve stock hasta que la tienda destino da «Recibir». Si la
 * mercancía llega, alguien la suma a mano y luego se recibe el traslado, las
 * piezas quedan contadas dos veces y nada falla. Dos avisos, ninguno bloquea
 * (a veces sí llega mercancía aparte del traslado):
 *
 *  - Al SUBIR stock a mano de un producto que tiene un traslado pendiente
 *    hacia esa tienda (`incomingHitBySave`).
 *  - Al dar «Recibir», si a algún producto del traslado ya le sumaron stock a
 *    mano en la tienda destino (`receiveConfirmMessage`).
 *
 * Los datos salen de `GET /products/{id}/incoming-transfers` y
 * `GET /transfers/{id}/receive-preview`. Aquí solo va la lógica pura.
 */

/** Lo que esta lógica necesita de un traslado pendiente hacia una tienda. */
export interface IncomingTransferInfo {
  transfer_id: number;
  reference: string;
  quantity: number;
  to_store_id: number | null;
  to_store_name: string | null;
  from_store_name: string | null;
}

/** Un cambio de stock que se va a guardar (misma forma que `StockEdit`). */
export interface StockChange {
  warehouseId: number;
  quantity: number;
  expected: number;
}

/** Producto del traslado al que ya le sumaron stock a mano en el destino. */
export interface ManualIncreaseInfo {
  product_name: string;
  added: number;
  transfer_quantity: number;
}

/** Productos que se nombran en el aviso de «Recibir»; el resto se resume. */
const MAX_LISTED = 8;

const pieces = (n: number): string => `${n} ${n === 1 ? "pieza" : "piezas"}`;

/** Traslados pendientes hacia una tienda (`null` = todas). */
export function incomingForStore<T extends IncomingTransferInfo>(incoming: readonly T[], storeId: number | null): T[] {
  return storeId === null ? [...incoming] : incoming.filter(t => t.to_store_id === storeId);
}

/** «TRASLADO-48: 2 piezas desde Macro». */
export function incomingLine(transfer: IncomingTransferInfo): string {
  const from = transfer.from_store_name ? ` desde ${transfer.from_store_name}` : "";
  return `${transfer.reference}: ${pieces(transfer.quantity)}${from}`;
}

/**
 * Traslados pendientes que chocan con lo que se va a guardar: los que van
 * hacia una tienda donde el stock, en neto, SUBE. Pasar piezas de Bodega a
 * Piso en la misma tienda da 0 y no avisa.
 */
export function incomingHitBySave<T extends IncomingTransferInfo>(
  incoming: readonly T[],
  edits: readonly StockChange[],
  storeOfWarehouse: (warehouseId: number) => number | null | undefined,
): T[] {
  if (incoming.length === 0 || edits.length === 0) return [];

  const netByStore = new Map<number, number>();
  for (const edit of edits) {
    const storeId = storeOfWarehouse(edit.warehouseId);
    if (storeId == null) continue;
    netByStore.set(storeId, (netByStore.get(storeId) ?? 0) + (edit.quantity - edit.expected));
  }

  return incoming.filter(t => t.to_store_id !== null && (netByStore.get(t.to_store_id) ?? 0) > 0);
}

/** Pregunta antes de guardar un stock que sube con un traslado en camino. */
export function stockRaiseConfirmMessage(productName: string, hits: readonly IncomingTransferInfo[]): string {
  const stores = [...new Set(hits.map(t => t.to_store_name).filter((n): n is string => !!n))];
  const where = stores.length > 0 ? ` hacia ${stores.join(" y ")}` : "";
  const several = hits.length > 1;

  return [
    `«${productName}» tiene ${several ? "traslados" : "un traslado"} en camino${where}:`,
    ...hits.map(t => `• ${incomingLine(t)}`),
    "",
    `Si lo que llegó es de ${several ? "esos traslados" : "ese traslado"}, NO lo sumes aquí: da «Recibir» en Traslados. Si lo sumas y luego lo reciben, queda contado dos veces.`,
    "",
    "Aceptar = guardar el stock de todos modos.",
    "Cancelar = no guardar.",
  ].join("\n");
}

/**
 * Pregunta de «Recibir». Sin stock sumado a mano es la de siempre; con él,
 * lista los productos y advierte el doble conteo.
 */
export function receiveConfirmMessage(args: {
  transferId: number;
  destinationName: string;
  increases: readonly ManualIncreaseInfo[];
}): string {
  const base = `¿Ya llegó la mercancía del traslado #${args.transferId}?\nSe sumará al inventario de ${args.destinationName}.`;
  if (args.increases.length === 0) return base;

  const listed = args.increases.slice(0, MAX_LISTED);
  const rest = args.increases.length - listed.length;
  const several = args.increases.length > 1;

  return [
    base,
    "",
    `OJO: a ${several ? "estos productos" : "este producto"} ya le${several ? "s" : ""} sumaron stock a mano en esta tienda desde que se pidió el traslado:`,
    ...listed.map(i => `• ${i.product_name}: +${i.added} a mano (el traslado trae ${i.transfer_quantity})`),
    ...(rest > 0 ? [`…y ${rest} más.`] : []),
    "",
    "Si esas piezas son las de este traslado, quedarán contadas dos veces.",
    "",
    "Aceptar = recibir de todos modos.",
    "Cancelar = no recibir, para corregir primero ese stock.",
  ].join("\n");
}
