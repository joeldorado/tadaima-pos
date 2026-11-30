import type { BundleKind } from "@tadaima/api";

/**
 * Tomos vs productos (2026-11-30). Un paquete de tomos (`product_type='bundle'`
 * + `bundle_kind='manga'`) cuenta como tomo en todo corte «Manga Nacional vs
 * resto»: Reportes, Excel, PDF y orden del reporte. Un paquete de productos (o
 * uno viejo sin `bundle_kind`) sigue del lado productos.
 */
export interface KindedLine {
  /** ProductType ('product' | 'manga' | 'bundle'); string porque los reportes lo traen sin tipar. */
  product_type?: string | null;
  /** BundleKind ('product' | 'manga'), solo en paquetes. */
  bundle_kind?: string | null;
}

export function isMangaBundle(line: KindedLine): boolean {
  return line.product_type === "bundle" && line.bundle_kind === "manga";
}

/** Tomo o paquete de tomos: va en Manga Nacional. */
export function isTomoLine(line: KindedLine): boolean {
  return line.product_type === "manga" || isMangaBundle(line);
}

/** NULL / desconocido = paquete de productos (los paquetes anteriores al 2026-11-30). */
export function normalizeBundleKind(kind: string | null | undefined): BundleKind {
  return kind === "manga" ? "manga" : "product";
}
