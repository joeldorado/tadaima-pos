<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Product;
use App\Support\TomoCost;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Resource de compatibilidad. Toma un Product con product_type='manga' y
 * devuelve el JSON shape que el frontend (MangaEditModal, ProductsPage tab
 * "Tomos", etc.) esperaba del legacy MangaResource.
 *
 * Una vez migrado el frontend para consumir ProductResource directo este
 * resource puede eliminarse.
 */
class MangaCompatResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var Product $product */
        $product = $this->resource;

        $user = $request->user();
        // admin/master siempre; no-admin solo si tiene el flag delegado (ver ProductResource).
        $canViewCost = ($user?->hasRole(['admin', 'super_admin', 'owner', 'dueño']) ?? false)
            || ($user?->can_view_cost ?? false);

        $details = $product->relationLoaded('mangaDetails') ? $product->mangaDetails : null;
        $price   = $product->relationLoaded('price') ? $product->price : null;
        $firstImg = $product->relationLoaded('images') ? $product->images->first() : null;

        // public_price legacy = price_1 si existe, fallback a 0.
        $publicPrice = (float) ($price?->price_1 ?? 0);

        // profit_margin_percent: ya no se almacena, lo derivamos de cost vs price
        // si ambos existen. Sin costo va null (antes salía 100 y el modal
        // mostraba "Margen 100% / Costo real $0.00").
        $cost = (float) ($product->cost ?? 0);
        $vigente = TomoCost::margenVigente($product->cost !== null ? $cost : null, $publicPrice);
        $margin = $vigente !== null ? round($vigente, 2) : null;

        return [
            'id'                    => $product->id,
            'name'                  => $product->name,
            // Categorías múltiples (2026-08-17); category_id = caché compat.
            'category_id'           => $product->category_id,
            'categories'            => $product->relationLoaded('categories')
                ? $product->categories->map(fn ($c) => ['id' => $c->id, 'name' => $c->name])->values()
                : [],
            'volume_number'         => $details?->volume_number,
            'editorial'             => $details?->editorial,
            'code'                  => $product->barcode ?: $product->sku,
            'genre'                 => $details?->genre,
            'public_price'          => $publicPrice,
            'profit_margin_percent' => $this->when($canViewCost, $margin),
            'cost'                  => $this->when($canViewCost, $cost),
            'active'                => (bool) $product->active,
            'price_1'               => $price?->price_1,
            'price_2'               => $price?->price_2,
            'price_3'               => $price?->price_3,
            'price_4'               => $price?->price_4,
            'price_5'               => $price?->price_5,
            'stock'                 => (float) ($product->inventory_sum_quantity ?? 0),
            // Solo al listar por tienda (?store_id). false = sin inventario en
            // esta tienda ("No asignado" → la sucursal le agrega stock).
            'is_assigned'           => $this->when(isset($product->is_assigned), fn () => (bool) $product->is_assigned),
            'image_url'             => $firstImg?->url ?: null,
            // Precargado rápido (2026-12-04): ver ProductResource.
            'preloaded_at'          => $product->preloaded_at?->toISOString(),
            'preloaded_by_name'     => $product->preloaded_at !== null && $product->relationLoaded('preloadedBy')
                ? $product->preloadedBy?->name
                : null,
            'created_at'            => $product->created_at?->toISOString(),
            'updated_at'            => $product->updated_at?->toISOString(),
        ];
    }
}
