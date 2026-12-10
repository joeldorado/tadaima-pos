<?php

declare(strict_types=1);

namespace App\Support;

use App\Models\SaleItem;

/**
 * Paquetes virtuales (2026-12-09): qué piezas regresan al inventario cuando se
 * cancela, devuelve o borra (corte) una línea de paquete.
 *
 * - Venta nueva: lo que guardó `sale_item_bundle_components` al cobrar (pieza,
 *   piezas por paquete y almacén), aunque la composición haya cambiado después.
 * - Venta de antes del cambio (sin ese registro): el paquete tenía stock propio,
 *   pero ese stock ya no existe; regresan las piezas de la composición ACTUAL a
 *   Exhibición.
 * - Línea que no es paquete: null (se regresa el producto mismo, como siempre).
 *
 * Solo consulta si la línea es (o fue) un paquete: una línea normal no cuesta
 * ningún viaje a la base.
 */
final class BundleSalePieces
{
    /**
     * @return list<array{product_id:int, quantity:float, warehouse_id:?int, name:string}>|null
     */
    public static function forLine(SaleItem $item, float $bundleQty): ?array
    {
        $product = $item->product;
        $mayBeBundle = $item->product_id === null || ($product !== null && $product->isBundle());
        if (! $mayBeBundle) {
            return null;
        }

        $snapshot = $item->relationLoaded('bundleComponents')
            ? $item->bundleComponents
            : $item->bundleComponents()->get();

        if ($snapshot->isNotEmpty()) {
            return $snapshot
                ->filter(fn ($c) => $c->product_id !== null)
                ->map(fn ($c) => [
                    'product_id' => (int) $c->product_id,
                    'quantity' => $bundleQty * (int) $c->qty_per_bundle,
                    'warehouse_id' => $c->warehouse_id !== null ? (int) $c->warehouse_id : null,
                    'name' => (string) ($c->product_name ?? "#{$c->product_id}"),
                ])
                ->values()
                ->all();
        }

        if ($product === null || ! $product->isBundle()) {
            return null; // producto borrado sin registro de piezas: nada que regresar
        }

        $components = BundleStock::componentsFor([(int) $product->id])[(int) $product->id] ?? [];

        return array_map(fn (array $c) => [
            'product_id' => $c['product_id'],
            'quantity' => $bundleQty * $c['quantity'],
            'warehouse_id' => null,
            'name' => $c['name'],
        ], $components);
    }
}
