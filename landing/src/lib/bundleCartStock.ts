/**
 * Paquetes virtuales en Caja (2026-12-09, decisión de Joel).
 *
 * Un paquete no tiene stock propio: venderlo saca sus piezas de Exhibición.
 * Así que una pieza suelta y la misma pieza dentro de un paquete compiten por
 * el mismo stock, también entre mesas. Este módulo cuenta, para las piezas que
 * toca un producto, cuánto pide TODO lo que hay en las mesas y avisa si ya no
 * alcanza. Es solo el aviso de Caja: el candado real es el servidor
 * (`CheckoutService::reserveStock`), que detiene el cobro con el nombre de la
 * pieza que falta.
 */

/** Una pieza del paquete con su stock en Exhibición (viene en `?light=1&store_id`). */
export interface BundlePiece {
  product_id: number;
  name: string;
  /** Piezas por paquete. */
  quantity: number;
  /** Stock de la pieza en Exhibición de la tienda. */
  stock: number;
}

interface ProductLike {
  id: string;
  name: string;
  product_type?: string;
  bundle_components?: readonly BundlePiece[];
  stock_details?: { tienda: number };
}

interface LineLike {
  product: ProductLike;
  quantity: number;
  sellingCatalogId?: number | null;
  isFromPreSale?: boolean;
}

interface MesaLike {
  id: string;
  items: readonly LineLike[];
}

export interface PieceShortage {
  pieceId: string;
  pieceName: string;
  /** Stock de la pieza en Exhibición. */
  stock: number;
  /** Lo que piden todas las mesas (sueltas + dentro de paquetes). */
  needed: number;
}

/** Solo las líneas de venta normal mueven Exhibición (no preventa ni folios). */
const movesStock = (line: LineLike): boolean => line.sellingCatalogId == null && !line.isFromPreSale;

export const isBundle = (product: Pick<ProductLike, "product_type">): boolean => product.product_type === "bundle";

/**
 * Piezas que toca un producto: las suyas si es paquete, o él mismo si es una
 * pieza suelta. Sin `bundle_components` (consulta sin tienda) no hay piezas.
 */
function piecesOf(product: ProductLike): string[] {
  if (isBundle(product)) return (product.bundle_components ?? []).map((c) => String(c.product_id));
  return [product.id];
}

/**
 * ¿Alcanza si `product` queda con `newQty` piezas en la mesa `mesaId`?
 * Devuelve la primera pieza que no alcanza, o null.
 *
 * Solo opina de piezas cuyo stock conoce (de algún paquete del carrito o de la
 * pieza suelta); si no lo sabe, no estorba. Con varios datos del mismo stock
 * toma el menor (el más prudente).
 */
export function pieceShortage(
  mesas: readonly MesaLike[],
  mesaId: string,
  product: ProductLike,
  newQty: number,
): PieceShortage | null {
  const demand = new Map<string, number>();
  const stock = new Map<string, number>();
  const names = new Map<string, string>();
  const knowStock = (id: string, name: string, value: number) => {
    names.set(id, name);
    stock.set(id, Math.min(stock.get(id) ?? Number.POSITIVE_INFINITY, Math.max(value, 0)));
  };
  const add = (line: { product: ProductLike; quantity: number }) => {
    const { product: p, quantity } = line;
    if (isBundle(p)) {
      for (const piece of p.bundle_components ?? []) {
        const id = String(piece.product_id);
        demand.set(id, (demand.get(id) ?? 0) + quantity * piece.quantity);
        knowStock(id, piece.name, piece.stock);
      }
      return;
    }
    demand.set(p.id, (demand.get(p.id) ?? 0) + quantity);
    names.set(p.id, p.name);
    if (p.stock_details) knowStock(p.id, p.name, p.stock_details.tienda);
  };

  for (const mesa of mesas) {
    for (const line of mesa.items) {
      if (!movesStock(line)) continue;
      if (mesa.id === mesaId && line.product.id === product.id) continue; // se cuenta abajo con newQty
      add(line);
    }
  }
  add({ product, quantity: newQty });

  for (const id of piecesOf(product)) {
    const available = stock.get(id);
    const needed = demand.get(id) ?? 0;
    if (available !== undefined && needed > available) {
      return { pieceId: id, pieceName: names.get(id) ?? id, stock: available, needed };
    }
  }
  return null;
}

/** Un paquete con sus piezas conocidas: su stock lo decide `pieceShortage`, no el número del paquete. */
export function hasKnownPieces(product: Pick<ProductLike, "product_type" | "bundle_components">): boolean {
  return isBundle(product) && (product.bundle_components?.length ?? 0) > 0;
}

/** Primera pieza que no alcanza para UN paquete con el stock de Exhibición (para la etiqueta «Agotado · falta X»). */
export function missingPieceName(product: Pick<ProductLike, "product_type" | "bundle_components">): string | null {
  if (!isBundle(product)) return null;
  const piece = (product.bundle_components ?? []).find((c) => c.stock < c.quantity);
  return piece ? piece.name : null;
}

/** "Falta «Vegeta»: hay 3 en Exhibición y la venta pide 4 (sueltas y en paquetes)." */
export function pieceShortageMessage(shortage: PieceShortage): string {
  const hay = shortage.stock.toLocaleString("es-MX");
  const pide = shortage.needed.toLocaleString("es-MX");
  return `Falta «${shortage.pieceName}»: hay ${hay} en Exhibición y la venta pide ${pide} (sueltas y en paquetes).`;
}
