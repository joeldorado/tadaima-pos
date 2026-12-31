import type { PreSaleCatalog } from "@tadaima/api";

/**
 * Costo en el modal de catálogo de preventa.
 *
 * El servidor manda `cost: null` a quien no tiene permiso de ver costos, así que
 * un campo vacío al editar no significa «sin costo». Bug 2026-12-30: el modal
 * regresaba ese vacío al guardar cualquier otro cambio, borraba el costo y Caja
 * ya no dejaba cobrar los folios. Al editar, el costo solo viaja si se tocó.
 */
type CatalogCost = Pick<PreSaleCatalog, "cost">;

/** Texto con el que arranca el campo: vacío si no hay costo o no se puede ver. */
export function initialCostInput(catalog: CatalogCost | undefined): string {
  return catalog?.cost != null ? String(catalog.cost) : "";
}

/**
 * Parte del payload que lleva el costo.
 * @param raw     lo que tiene el campo al guardar
 * @param initial con qué arrancó al editar; `null` en un alta (siempre viaja)
 */
export function costPayload(raw: string, initial: string | null): { cost?: number | null } {
  if (initial !== null && raw === initial) return {};
  return { cost: raw ? Number(raw) : null };
}

export function costFieldPlaceholder(
  catalog: (CatalogCost & Pick<PreSaleCatalog, "has_real_cost">) | undefined,
): string {
  const isHidden = catalog != null && catalog.has_real_cost && catalog.cost == null;
  return isHidden ? "Ya capturado. Vacío no lo cambia" : "Costo real del producto";
}
