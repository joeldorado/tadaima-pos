<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SaleItemResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        // admin O can_view_cost (el admin activa la visibilidad por usuario en
        // Permisos; los gerentes ya NO la traen por default desde 2026-06-24).
        $isAdmin = $request->user()?->canViewCost() ?? false;

        // Imagen de la línea (2026-10-10): mismo espíritu que product_name/
        // product_sku — `product_image` (path crudo) se congela al checkout y
        // es la verdad histórica; si el producto cambia de foto o se borra
        // después, la línea conserva la que se vendió. Fallback a la imagen
        // ACTUAL del catálogo solo para líneas pre-migración sin snapshot.
        $image = $this->product_image
            ? \App\Models\ProductImage::resolveUrl($this->product_image)
            : (($this->relationLoaded('product') && $this->product?->relationLoaded('images'))
                ? $this->product->images->first(fn ($img) => $img->url !== '')?->url
                : null);

        return [
            'id'         => $this->id,
            'product_id' => $this->product_id,
            // Snapshot de identidad al momento del checkout (2026-08-18): la
            // verdad histórica de la línea. Si el producto se ELIMINA después,
            // `product` desaparece pero estos campos siguen — el historial,
            // los reportes y el ticket pintan de aquí primero.
            'product_name' => $this->product_name
                ?? ($this->relationLoaded('product') ? $this->product?->name : null),
            'product_sku' => $this->product_sku
                ?? ($this->relationLoaded('product') ? $this->product?->sku : null),
            'product_image' => $image ?: null,
            // Flag "producto eliminado": la línea vendió un producto que ya no
            // existe en el catálogo (nullOnDelete). Las líneas legacy de mangas
            // (manga_id) no cuentan.
            'product_deleted' => $this->product_id === null && $this->manga_id === null,
            'quantity'   => $this->quantity,
            'price'      => $this->price,
            'total'      => $this->total,

            // Descuentos v2 — beneficio por línea. NULL/0 en ventas legacy.
            // El ticket/historial branchean por forma de datos: si algún item
            // trae benefit_type → render v2; si no y sales.discount > 0 → legacy.
            'benefit_type'    => $this->benefit_type,
            'discount_kind'   => $this->discount_kind,
            'discount_basis'  => $this->discount_basis,
            'discount_value'  => $this->discount_value !== null ? (float) $this->discount_value : null,
            'discount_amount' => (float) ($this->discount_amount ?? 0),
            'discount_reason' => $this->discount_reason,
            'discount_note'   => $this->discount_note,
            'promo_name'      => $this->promo_name,
            'promo_free_qty'  => $this->promo_free_qty,
            'promo_amount'    => $this->promo_amount !== null ? (float) $this->promo_amount : null,

            // Aumento de precio por línea (2026-09-29). Neto de la línea =
            // total − discount_amount + surcharge_amount.
            'surcharge_kind'   => $this->surcharge_kind,
            'surcharge_basis'  => $this->surcharge_basis,
            'surcharge_value'  => $this->surcharge_value !== null ? (float) $this->surcharge_value : null,
            'surcharge_amount' => (float) ($this->surcharge_amount ?? 0),
            'surcharge_reason' => $this->surcharge_reason,
            'surcharge_note'   => $this->surcharge_note,

            // Comentario corto del cajero en la línea (2026-10-03). Recordatorio
            // interno: se ve en Caja y en Ventas, NO se imprime en el ticket.
            'comment' => $this->comment,

            // Regalo (2026-10-31): la línea va en price/total/cost = 0 y el
            // detalle vive en sale_gifts. `list_price` = precio de catálogo
            // regalado; `unit_cost` (costo real) solo con canViewCost.
            'is_gift' => $this->gift !== null,
            'gift'    => $this->gift ? [
                'list_price' => (float) $this->gift->list_price,
                'unit_cost'  => $isAdmin && $this->gift->unit_cost !== null ? (float) $this->gift->unit_cost : null,
                'note'       => $this->gift->note,
                // Quién lo marcó (2026-11-02): visible para quien ve la venta.
                'given_by'   => $this->gift->authorizer?->name,
            ] : null,

            // `cost` snapshot al momento del INSERT (lo que se vendió a ese costo).
            // Solo se expone a admins — gerente/cajero no ven margen. Esta es la
            // verdad histórica; `product.cost` puede mutar después, pero esta
            // columna queda inmutable después del checkout.
            'cost' => $isAdmin && $this->cost !== null ? (float) $this->cost : null,

            'product' => $this->when(
                $this->relationLoaded('product') && $this->product,
                fn () => array_merge(
                    [
                        'id'   => $this->product->id,
                        'name' => $this->product->name,
                        'sku'  => $this->product->sku,
                        'product_type' => $this->product->product_type,
                        // 2026-11-30: paquete de tomos ('manga') vs de productos; null si no es paquete.
                        'bundle_kind' => $this->product->product_type === \App\Models\Product::TYPE_BUNDLE
                            ? \App\Support\BundleKind::normalize($this->product->bundle_kind)
                            : null,
                        // Mismo valor que `product_image` arriba (snapshot
                        // congelado, con fallback a la imagen actual del
                        // catálogo) — se repite aquí para no romper a quien
                        // ya consume `item.product.image`.
                        'image' => $image ?: null,
                    ],
                    // Legacy fallback: `product.cost` actual del producto.
                    // El frontend prefiere `sale_items.cost` (snapshot histórico);
                    // este campo queda para ventas anteriores a la migración de
                    // cost_at_sale que no tengan snapshot.
                    $isAdmin
                        ? ['cost' => $this->product->cost !== null ? (float) $this->product->cost : null]
                        : [],
                    // Nombres de sus categorías en el orden del pivote (solo en el
                    // listado de ventas, que es lo que usan los reportes).
                    $this->product->relationLoaded('categories')
                        ? ['categories' => $this->product->categories->pluck('name')->values()->all()]
                        : [],
                ),
            ),

            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
