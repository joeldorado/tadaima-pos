<?php

declare(strict_types=1);

namespace App\Support;

use App\Models\Product;

/**
 * Tipo de paquete (2026-11-30): de productos o de tomos. No se revuelven:
 * un paquete de tomos lleva solo tomos y uno de productos no lleva tomos.
 * Un solo lugar para la regla (la usan el FormRequest y BundleService).
 */
final class BundleKind
{
    public const PRODUCT = 'product';

    public const MANGA = 'manga';

    public const ALL = [self::PRODUCT, self::MANGA];

    /** NULL (paquetes anteriores al 2026-11-30) cuenta como paquete de productos. */
    public static function normalize(?string $kind): string
    {
        return $kind === self::MANGA ? self::MANGA : self::PRODUCT;
    }

    public static function of(Product $bundle): string
    {
        return self::normalize($bundle->bundle_kind);
    }

    public static function label(string $kind): string
    {
        return self::normalize($kind) === self::MANGA ? 'paquete de tomos' : 'paquete de productos';
    }

    /** Mensaje de error si `$component` no cabe en un paquete de ese tipo; null si cabe. */
    public static function componentError(string $kind, Product $component): ?string
    {
        $isTomo = $component->product_type === Product::TYPE_MANGA;
        if (self::normalize($kind) === self::MANGA && ! $isTomo) {
            return "«{$component->name}» no es un tomo: un paquete de tomos lleva solo tomos.";
        }
        if (self::normalize($kind) === self::PRODUCT && $isTomo) {
            return "«{$component->name}» es un tomo: va en un paquete de tomos, no en uno de productos.";
        }

        return null;
    }
}
