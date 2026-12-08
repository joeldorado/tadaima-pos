/**
 * Traslado «en tránsito» (2026-12-07, pedido de la tienda).
 *
 * Al CREAR el traslado las piezas salen de la tienda origen y ya no se venden
 * ahí; entran al destino al dar «Recibir». Cancelar las regresa al origen.
 * Solo salen al crear si lo crea el admin o el gerente de la tienda origen: una
 * solicitud hecha desde otra tienda (`in_transit` false) queda como antes, con
 * el stock en el origen hasta que se reciba. Igual los pendientes anteriores.
 *
 * Aquí va solo la lógica pura de la pantalla: etiqueta, quién cancela y textos.
 * Las reglas las aplica el servidor (`TransferService`, `TransferController`).
 */

/** Lo que esta lógica necesita de un traslado. */
export interface TransitTransfer {
  id: number;
  status: "pending" | "completed" | "cancelled";
  in_transit?: boolean;
  user_id: number;
  from_warehouse?: { name?: string; store_id?: number } | null;
  to_warehouse?: { name?: string; store_id?: number } | null;
}

/** Quién está viendo la pantalla. */
export interface TransferActor {
  isAdmin: boolean;
  isManager: boolean;
  userId: number | null;
  storeId: number | null;
}

const ORIGIN_FALLBACK = "la tienda origen";

/** Pendiente y sus piezas ya salieron de la tienda origen. */
export function isInTransit(transfer: TransitTransfer): boolean {
  return transfer.status === "pending" && transfer.in_transit === true;
}

/** Etiqueta de un traslado pendiente. */
export function pendingLabel(transfer: TransitTransfer): "En tránsito" | "Pendiente" {
  return isInTransit(transfer) ? "En tránsito" : "Pendiente";
}

/**
 * Cancela el admin, el gerente que lo creó y el gerente de la tienda ORIGEN
 * (son sus piezas las que quedaron apartadas). Espejo de `TransferController::cancel`.
 */
export function canCancelTransfer(transfer: TransitTransfer, actor: TransferActor): boolean {
  if (actor.isAdmin) return true;
  if (!actor.isManager) return false;
  if (actor.userId !== null && transfer.user_id === actor.userId) return true;
  return actor.storeId !== null && transfer.from_warehouse?.store_id === actor.storeId;
}

function originName(transfer: TransitTransfer): string {
  return transfer.from_warehouse?.name || ORIGIN_FALLBACK;
}

/**
 * ¿Las piezas saldrán del origen al crear? Solo si crea el admin o el gerente de
 * la tienda origen. Espejo de `TransferController::store`.
 */
export function willLeaveOriginOnCreate(actor: TransferActor, originStoreId: number | null | undefined): boolean {
  if (actor.isAdmin) return true;
  return actor.isManager && actor.storeId !== null && originStoreId != null && actor.storeId === originStoreId;
}

/** Aviso al crear el traslado (`transfer` es lo que respondió el servidor). */
export function createdMessage(transfer: TransitTransfer): string {
  return isInTransit(transfer)
    ? `Traslado creado: las piezas salieron de ${originName(transfer)} y van en tránsito`
    : `Solicitud creada: las piezas siguen en ${originName(transfer)} hasta que se reciba`;
}

/** Pregunta antes de cancelar. */
export function cancelConfirmMessage(transfer: TransitTransfer): string {
  const base = `¿Cancelar el traslado #${transfer.id}?`;
  return isInTransit(transfer)
    ? `${base}\nLas piezas regresan al inventario de ${originName(transfer)}.`
    : base;
}

/** Aviso después de cancelar. `transfer` es el traslado ANTES de cancelarlo. */
export function cancelledMessage(transfer: TransitTransfer): string {
  return isInTransit(transfer)
    ? `Traslado cancelado: las piezas regresaron a ${originName(transfer)}`
    : "Traslado cancelado";
}
