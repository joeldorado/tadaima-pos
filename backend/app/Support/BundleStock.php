<?php

declare(strict_types=1);

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * Paquetes virtuales (2026-12-09): un paquete no tiene stock propio. Se vende de
 * sus piezas, así que lo que hay de un paquete en una tienda es
 * `min_i floor(exhibición_i / qty_i)`, con Exhibición = la suma de los almacenes
 * `type='store'` activos de la tienda (lo mismo que cuenta el cobro,
 * `CheckoutService::reserveStock`). Una pieza en negativo cuenta como 0.
 *
 * Todo va por lote: una consulta para las composiciones y otra para el stock
 * (regla 12 de AGENTS.md: cada consulta es un viaje a Supabase).
 */
final class BundleStock
{
    /**
     * Composición de varios paquetes en UNA consulta.
     *
     * @param  list<int> $bundleIds
     * @return array<int, list<array{product_id:int, quantity:int, name:string, sku:string}>>  bundle_id => piezas
     */
    public static function componentsFor(array $bundleIds): array
    {
        $bundleIds = array_values(array_unique(array_map('intval', $bundleIds)));
        if ($bundleIds === []) {
            return [];
        }

        $rows = DB::table('product_bundle_items as pbi')
            ->join('products as p', 'p.id', '=', 'pbi.component_product_id')
            ->whereIn('pbi.bundle_product_id', $bundleIds)
            ->orderBy('pbi.bundle_product_id')
            ->orderBy('pbi.position')
            ->orderBy('pbi.id')
            ->get(['pbi.bundle_product_id', 'pbi.component_product_id', 'pbi.quantity', 'p.name', 'p.sku']);

        $out = [];
        foreach ($rows as $row) {
            $out[(int) $row->bundle_product_id][] = [
                'product_id' => (int) $row->component_product_id,
                'quantity' => max(1, (int) $row->quantity),
                'name' => (string) $row->name,
                'sku' => (string) ($row->sku ?? ''),
            ];
        }

        return $out;
    }

    /**
     * Stock de Exhibición de varios productos en una tienda (suma de sus almacenes
     * `type='store'` activos). Una consulta.
     *
     * @param  list<int> $productIds
     * @return array<int, float>  product_id => piezas
     */
    public static function exhibitionStock(int $storeId, array $productIds): array
    {
        $productIds = array_values(array_unique(array_map('intval', $productIds)));
        if ($productIds === []) {
            return [];
        }

        return DB::table('inventory')
            ->join('warehouses', 'warehouses.id', '=', 'inventory.warehouse_id')
            ->where('warehouses.store_id', $storeId)
            ->where('warehouses.type', 'store')
            ->where('warehouses.active', true)
            ->whereIn('inventory.product_id', $productIds)
            ->groupBy('inventory.product_id')
            ->selectRaw('inventory.product_id as product_id, SUM(inventory.quantity) as qty')
            ->pluck('qty', 'product_id')
            ->mapWithKeys(fn ($qty, $pid) => [(int) $pid => (float) $qty])
            ->all();
    }

    /**
     * Cuántos paquetes salen con el stock dado. Sin piezas = 0.
     *
     * @param list<array{product_id:int, quantity:int}> $components
     * @param array<int, float> $stockByProduct
     */
    public static function sellable(array $components, array $stockByProduct): int
    {
        if ($components === []) {
            return 0;
        }
        $max = PHP_INT_MAX;
        foreach ($components as $c) {
            $qty = max(1, (int) $c['quantity']);
            $stock = max(0.0, (float) ($stockByProduct[(int) $c['product_id']] ?? 0));
            $max = min($max, (int) floor($stock / $qty));
        }

        return max(0, $max);
    }

    /**
     * Para el listado de Caja: lo que hay de cada paquete en la tienda y sus piezas
     * con su stock de Exhibición. Dos consultas, solo si hay paquetes.
     *
     * @param  list<int> $bundleIds
     * @return array<int, array{sellable:int, components:list<array{product_id:int, name:string, quantity:int, stock:float}>}>
     */
    public static function forStore(int $storeId, array $bundleIds): array
    {
        $components = self::componentsFor($bundleIds);
        if ($components === []) {
            return array_fill_keys(array_values(array_unique(array_map('intval', $bundleIds))), ['sellable' => 0, 'components' => []]);
        }

        $pieceIds = [];
        foreach ($components as $list) {
            foreach ($list as $c) {
                $pieceIds[] = $c['product_id'];
            }
        }
        $stock = self::exhibitionStock($storeId, $pieceIds);

        $out = [];
        foreach ($bundleIds as $bundleId) {
            $list = $components[(int) $bundleId] ?? [];
            $out[(int) $bundleId] = [
                'sellable' => self::sellable($list, $stock),
                'components' => array_map(fn (array $c) => [
                    'product_id' => $c['product_id'],
                    'name' => $c['name'],
                    'quantity' => $c['quantity'],
                    'stock' => max(0.0, (float) ($stock[$c['product_id']] ?? 0)),
                ], $list),
            ];
        }

        return $out;
    }
}
