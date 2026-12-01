import type { BundleKind, ProductLight } from "@tadaima/api";
import { filterProductsByText } from "@/lib/promoProductPicker";

/**
 * Filtro de la tabla de productos del asistente de Paquetes (paso 1): texto,
 * categoría y orden. Puro, sin React: el pool ya viene cargado del server.
 */

export type PickerCategoryFilter = number | "none" | null;

export interface PickerFilter {
  query: string;
  /** null = todas; "none" = sin categoría. */
  categoryId: PickerCategoryFilter;
  /** Con tienda elegida el stock que se ve es el de esa tienda (Exh + Bod). */
  hasStore: boolean;
  /** Tipo del paquete que se arma (2026-11-30): solo tomos o solo productos. Omitido = productos. */
  kind?: BundleKind;
}

export interface VisibleStock {
  exh: number;
  bod: number;
  total: number;
  /** false = el producto no tiene inventario en esta tienda ("No asignado"). */
  assigned: boolean;
}

/** Stock que se muestra en la tabla: con tienda Exh/Bod de esa tienda; sin tienda, el global. */
export function visibleStock(p: Pick<ProductLight, "stock_total" | "stock_bodega" | "is_assigned">, hasStore: boolean): VisibleStock {
  const exh = Math.max(0, p.stock_total ?? 0);
  const bod = hasStore ? Math.max(0, p.stock_bodega ?? 0) : 0;
  return { exh, bod, total: exh + bod, assigned: p.is_assigned !== false };
}

function inCategory(p: Pick<ProductLight, "category_id" | "category_ids">, categoryId: PickerCategoryFilter): boolean {
  if (categoryId === null) return true;
  const ids = p.category_ids && p.category_ids.length > 0 ? p.category_ids : p.category_id != null ? [p.category_id] : [];
  if (categoryId === "none") return ids.length === 0;
  return ids.includes(categoryId);
}

/**
 * Lo que se puede meter a un paquete: activo, nunca otro paquete, y del tipo
 * del paquete (2026-11-30: tomos y productos no se revuelven). Mismo criterio
 * que `App\Support\BundleKind::componentError` en el backend.
 */
export function isPickable(p: Pick<ProductLight, "product_type" | "active">, kind: BundleKind = "product"): boolean {
  if (!p.active || p.product_type === "bundle") return false;
  const isTomo = p.product_type === "manga";
  return kind === "manga" ? isTomo : !isTomo;
}

/**
 * Filtra y ordena el pool para la tabla: texto (nombre/código, sin acentos),
 * categoría; A-Z con los que no tienen stock al final.
 */
export function filterPickerPool(pool: readonly ProductLight[], filter: PickerFilter): ProductLight[] {
  const kind = filter.kind ?? "product";
  const byText = filterProductsByText(pool.filter(p => isPickable(p, kind)), filter.query);
  return byText
    .filter(p => inCategory(p, filter.categoryId))
    .sort((a, b) => {
      const sa = visibleStock(a, filter.hasStore).total > 0 ? 0 : 1;
      const sb = visibleStock(b, filter.hasStore).total > 0 ? 0 : 1;
      if (sa !== sb) return sa - sb;
      return a.name.localeCompare(b.name, "es");
    });
}

/** "Figura Goku Vol. 3" como se ve en Caja (los tomos llevan su número). */
export function pickerDisplayName(p: Pick<ProductLight, "name" | "volume_number">): string {
  return p.volume_number != null ? `${p.name} Vol. ${p.volume_number}` : p.name;
}

/** Textos del asistente que cambian con el tipo de paquete (2026-11-30). */
export interface KindCopy {
  /** "producto" / "tomo" */
  one: string;
  /** "productos" / "tomos" */
  many: string;
}

export function kindCopy(kind: BundleKind = "product"): KindCopy {
  return kind === "manga" ? { one: "tomo", many: "tomos" } : { one: "producto", many: "productos" };
}

/**
 * Por qué no entra un artículo escaneado/buscado al paquete por su tipo, o null
 * si el problema no es el tipo. Mismo texto que el backend (`BundleKind`).
 */
export function wrongKindMessage(p: Pick<ProductLight, "name" | "product_type" | "active">, kind: BundleKind = "product"): string | null {
  if (!p.active || p.product_type === "bundle") return null;
  const isTomo = p.product_type === "manga";
  if (kind === "manga" && !isTomo) return `«${p.name}» no es un tomo: un paquete de tomos lleva solo tomos.`;
  if (kind !== "manga" && isTomo) return `«${p.name}» es un tomo: va en un paquete de tomos (pestaña Tomos).`;
  return null;
}
