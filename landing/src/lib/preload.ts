/**
 * Precargado rápido (2026-12-04, pedido de Pier).
 *
 * El admin da de alta un producto o tomo con lo mínimo (nombre y precio o
 * costo; sin stock) y la tienda lo completa cuando llega la mercancía. Aquí
 * viven las reglas de los formularios y de Caja, sin React, para probarlas
 * solas. El servidor tiene su mitad en `App\Support\PreloadedProduct`.
 *
 *  - Solo el admin precarga: los demás roles dan de alta como siempre.
 *  - Un alta cuenta como precargada cuando queda sin stock o sin precio.
 *  - Un producto sin precio no se vende (Caja y `CheckoutService`).
 */

/** Lo que el formulario de producto tiene capturado. */
export interface ProductFormState {
  isAdmin: boolean;
  /** Edición de un producto que ya existe (el stock no se exige). */
  isEdit: boolean;
  name: string | null | undefined;
  /** Precio Normal (nivel A). */
  price: number | null | undefined;
  cost: number | null | undefined;
  /** Almacenes con existencia capturada (aunque sea 0). */
  locationsCount: number;
}

export interface ProductFormRequirements {
  nameOk: boolean;
  /** Precio Normal > 0; el admin también cumple con solo costo. */
  priceOk: boolean;
  /** El admin puede dejar el alta sin ninguna ubicación. */
  inventoryOk: boolean;
  canSave: boolean;
}

const positive = (n: number | null | undefined): boolean => typeof n === "number" && Number.isFinite(n) && n > 0;

/** ¿Qué le falta al formulario de producto para poder guardarse? */
export function productFormRequirements(form: ProductFormState): ProductFormRequirements {
  const nameOk = !!form.name?.trim();
  const priceOk = positive(form.price) || (form.isAdmin && positive(form.cost));
  const inventoryOk = form.isEdit || form.isAdmin || form.locationsCount > 0;
  return { nameOk, priceOk, inventoryOk, canSave: nameOk && priceOk && inventoryOk };
}

/** Mensaje del requisito de precio según quién captura. */
export function priceRequirementMessage(isAdmin: boolean): string {
  return isAdmin ? "Captura el Precio Normal o el costo" : "Precio Normal es requerido";
}

/**
 * ¿El alta queda marcada como precargada? Solo la del admin, y solo si le
 * falta algo que la tienda tiene que completar: stock o precio.
 */
export function isPreloadCreate(form: { isAdmin: boolean; price: number | null | undefined; totalStock: number }): boolean {
  if (!form.isAdmin) return false;
  return form.totalStock <= 0 || !positive(form.price);
}

/** Aviso junto a Guardar para que el admin sepa qué va a pasar; null = alta normal. */
export function preloadNotice(form: { isAdmin: boolean; price: number | null | undefined; totalStock: number }): string | null {
  if (!isPreloadCreate(form)) return null;
  const sinStock = form.totalStock <= 0;
  const sinPrecio = !positive(form.price);
  if (sinStock && sinPrecio) return "Se guardará como precargado: sin stock y sin precio. La tienda lo completa cuando llegue.";
  if (sinPrecio) return "Se guardará como precargado: sin precio. No se podrá vender hasta que lo tenga.";
  return "Se guardará como precargado: sin stock. La tienda le pone existencias cuando llegue.";
}

// ─── Alta de tomos por lote ──────────────────────────────────────────────────

/** Piezas totales capturadas para cada tomo pendiente de registrar. */
export interface TomoStock {
  id: string;
  totalStock: number;
}

/** Tomos del lote que se registrarían sin ninguna pieza. */
export function tomosWithoutStock(tomos: readonly TomoStock[]): TomoStock[] {
  return tomos.filter(t => t.totalStock <= 0);
}

/**
 * ¿El lote cumple con el stock? Los demás roles necesitan piezas en cada tomo
 * (candado del 2026-06-11); el admin puede registrar tomos en 0 (precargados).
 */
export function batchStockOk(isAdmin: boolean, hasWarehouseGroup: boolean, tomos: readonly TomoStock[]): boolean {
  if (isAdmin) return true;
  return hasWarehouseGroup && tomosWithoutStock(tomos).length === 0;
}

/** Texto de la confirmación antes de registrar tomos sin stock; null = no hace falta. */
export function batchPreloadConfirm(isAdmin: boolean, tomos: readonly TomoStock[]): string | null {
  if (!isAdmin) return null;
  const n = tomosWithoutStock(tomos).length;
  if (n === 0) return null;
  return n === 1
    ? "1 tomo va sin stock. ¿Registrarlo como precargado?"
    : `${n} tomos van sin stock. ¿Registrarlos como precargados?`;
}

// ─── Lista y Caja ────────────────────────────────────────────────────────────

/** Etiqueta del renglón: «Precargado» o «Precargado · por Pier». */
export function preloadedLabel(item: { preloaded_at?: string | null; preloaded_by_name?: string | null }): string | null {
  if (!item.preloaded_at) return null;
  const who = item.preloaded_by_name?.trim();
  return who ? `Precargado · por ${who}` : "Precargado";
}

/** Niveles de precio como los tiene un producto en Caja. */
export interface SalePrices {
  price_a?: number | null;
  price_b?: number | null;
  price_c?: number | null;
  price_d?: number | null;
  price_e?: number | null;
}

/** ¿El producto tiene algún precio con el que se pueda vender? */
export function hasSalePrice(product: SalePrices): boolean {
  return [product.price_a, product.price_b, product.price_c, product.price_d, product.price_e].some(positive);
}

export const NO_SALE_PRICE_MESSAGE = "Sin precio. Complétalo en Productos antes de venderlo.";
