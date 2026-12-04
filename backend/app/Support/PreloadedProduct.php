<?php

declare(strict_types=1);

namespace App\Support;

use App\Models\Product;
use App\Models\SystemLog;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Precargado rápido (2026-12-04, pedido de Pier).
 *
 * El admin da de alta un producto o tomo con lo mínimo (sin stock, a veces sin
 * precio) y la tienda lo completa cuando llega la mercancía. La marca vive en
 * `products.preloaded_at` / `preloaded_by` (NULL = producto normal).
 *
 * Reglas, en un solo lugar:
 *  - Solo el admin precarga: `preloaded` de otro rol se ignora.
 *  - La marca se quita SOLA cuando el producto ya tiene stock en alguna tienda
 *    y precio Normal (`settle`). Sin precio se queda marcado aunque tenga stock.
 */
final class PreloadedProduct
{
    /** ¿Este alta debe quedar marcada como precargada? */
    public static function requested(Request $request): bool
    {
        $user = $request->user();

        return $request->boolean('preloaded') && $user instanceof User && $user->isAdminRole();
    }

    /** Marca el producto recién creado. Fuera de `$fillable` a propósito. */
    public static function mark(Product $product, User $user): void
    {
        $product->forceFill([
            'preloaded_at' => now(),
            'preloaded_by' => $user->id,
        ])->save();
    }

    /**
     * Quita la marca si el producto ya está completo: stock > 0 en algún
     * almacén y precio Normal > 0. Un solo UPDATE condicionado (un viaje a la
     * base); quien llama evita el viaje cuando ya sabe que no está marcado.
     *
     * @return bool true si se quitó la marca
     */
    public static function settle(int $productId, ?string $productName = null): bool
    {
        $cleared = DB::table('products')
            ->where('id', $productId)
            ->whereNotNull('preloaded_at')
            ->whereExists(fn ($q) => $q->selectRaw('1')
                ->from('inventory')
                ->whereColumn('inventory.product_id', 'products.id')
                ->where('inventory.quantity', '>', 0))
            ->whereExists(fn ($q) => $q->selectRaw('1')
                ->from('product_prices')
                ->whereColumn('product_prices.product_id', 'products.id')
                ->where('product_prices.price_1', '>', 0))
            ->update(['preloaded_at' => null, 'preloaded_by' => null]);

        if ($cleared === 0) {
            return false;
        }

        $label = $productName ?? "Producto #{$productId}";
        SystemLog::write(
            action: 'product.preload_completed',
            description: "Precargado completado: {$label} (ya tiene stock y precio)",
            entityType: 'product',
            entityId: $productId,
        );

        return true;
    }
}
